import * as core from '@self-review/core';
import type { DiffFile, ReviewGuide, ReviewState } from '@self-review/types';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { GuideSession } from './guide';
import type { LocalGuideSource } from './guide';
import { capture, CommentModel, linesOf, Note, pathOf, verify } from './model';
import { load, loadGuide, resolveSource } from './source';

type Loaded = Awaited<ReturnType<typeof loadGuide>>;
// A load that a newer one superseded fails as an AbortError, whatever core threw while stopping.
function settle<T>(loading: Promise<T>, signal: AbortSignal) {
  return loading.then(
    (result) => {
      signal.throwIfAborted();
      return result;
    },
    (e: unknown) => {
      signal.throwIfAborted();
      throw e;
    },
  );
}

/** True when both paths name one existing file, also through links. */
async function sameFile(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map((path) => fs.stat(path).catch(() => undefined)));
  return !!x && !!y && x.dev === y.dev && x.ino === y.ino;
}

function metadata(notes: Note[]) {
  return notes.map(({ anchor, stale, outcome }) => ({ anchor, stale, outcome }));
}
export class DraftStore {
  dir: string;
  xml: string;
  private pending = Promise.resolve();
  private timer?: NodeJS.Timeout;
  constructor(storage: string, root: string) {
    this.dir = join(storage, 'drafts', createHash('sha256').update(root).digest('hex'));
    this.xml = join(this.dir, 'review.xml');
  }
  get exists() {
    return existsSync(this.xml);
  }
  schedule(save: () => void) {
    clearTimeout(this.timer);
    this.timer = setTimeout(save, 1000);
  }
  save(state: ReviewState, notes: Note[], base: string, origins: ReadonlyMap<string, string>) {
    clearTimeout(this.timer);
    // Snapshot mutable line ranges and replies before joining the write queue.
    const snapshot = structuredClone(state);
    const sidecar = JSON.stringify({
      base,
      files: Object.fromEntries(
        state.files.map((f) => [f.path, metadata(notes.filter((n) => n.filePath === f.path))]),
      ),
    });
    const write = async () => {
      await fs.mkdir(this.dir, { recursive: true });
      await core.publishReview(snapshot, this.xml, {
        outputOrigin: 'explicit',
        attachmentOrigins: origins,
      });
      await fs.writeFile(this.xml + '.json.tmp', sidecar);
      await fs.rename(this.xml + '.json.tmp', this.xml + '.json');
      // Core gives new assets unique names. Reclaim superseded draft copies only
      // after the new XML is committed. Never clean the user's output directory.
      const assets = join(this.dir, core.ASSET_DIR_NAME);
      if (existsSync(assets)) {
        const persisted = core.parseReviewXml(this.xml);
        const referenced = new Set(
          [...persisted.comments, ...persisted.reviewLevelComments]
            .flatMap((n) => [n, ...(n.replies ?? [])])
            .flatMap((item) => item.attachments ?? [])
            .map((a) => join(this.dir, a.fileName)),
        );
        for (const name of await fs.readdir(assets)) {
          const path = join(assets, name);
          if (!referenced.has(path)) await fs.unlink(path);
        }
      }
    };
    return (this.pending = this.pending.catch(() => {}).then(write));
  }
  async restore(notes: Note[]) {
    if (!existsSync(this.xml + '.json')) return;
    const data = JSON.parse(await fs.readFile(this.xml + '.json', 'utf8'));
    for (const n of notes) {
      const meta = data.files[n.filePath]?.shift?.();
      if (meta) {
        n.anchor = meta.anchor;
        n.stale = meta.stale;
        n.outcome = meta.outcome;
      }
    }
    return data.base as string;
  }
  async clear() {
    clearTimeout(this.timer);
    await this.pending.catch(() => {});
    await fs.rm(this.dir, { recursive: true, force: true });
  }
}
export class Review {
  session = core.createReviewSession();
  model: CommentModel;
  draft: DraftStore;
  base?: string;
  right?: string;
  extra = new Set<string>();
  /** The guide of a guided review. It fixes the comparison until the review ends. */
  guide?: GuideSession;
  /** True once a load found the working tree changed since the guide was written. */
  drift = false;
  loaded: core.LoadedConfig;
  private abort?: AbortController;
  private timer?: NodeJS.Timeout;
  busy = false;
  constructor(
    public root: string,
    storage: string,
    public render: () => void,
    public error: (e: unknown) => void,
    public dirty: (path: string) => string | undefined = () => undefined,
    public warn: (message: string) => void = error,
  ) {
    this.loaded = core.loadConfigWithProvenance({ cwd: root });
    this.model = new CommentModel(() => this.changed());
    this.draft = new DraftStore(storage, root);
  }
  get files() {
    return this.session.diffData?.files ?? [];
  }
  get label() {
    return (
      (this.base === 'index' ? 'Index' : this.base?.slice(0, 10)) +
      ' → ' +
      (this.right === undefined ? 'working tree' : this.right.slice(0, 10) || 'Index')
    );
  }
  file(path: string) {
    return this.files.find((f) => pathOf(f) === path || f.oldPath === path);
  }
  changed() {
    this.render();
    if (this.base) this.draft.schedule(() => this.flush().catch(this.error));
  }
  state(finish = false) {
    return this.model.state(
      this.session.diffData!.source,
      this.files,
      this.session.resumeViewedFiles,
      finish,
    );
  }
  async flush() {
    if (!this.base) return;
    // A guide read without feedback leaves nothing to restore.
    if (this.guide && !this.model.notes.length) return this.draft.clear();
    await this.draft.save(this.state(), this.model.notes, this.base, this.session.attachmentOrigins);
  }
  schedule() {
    if (!this.base || this.busy) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(
      () =>
        this.reload().catch((e) => {
          if (e.name !== 'AbortError' && e.code !== 'aborted') this.error(e);
        }),
      500,
    );
  }
  async content(file: DiffFile, side: 'old' | 'new', session = this.session, right = this.right) {
    const path = side === 'old' ? file.oldPath : file.newPath;
    if (!path) return [];
    if (side === 'new' && right === undefined) {
      const text = this.dirty(path);
      if (text !== undefined) return linesOf(text);
    }
    const result = await core.readReviewedContent(session, path, side, { signal: this.abort?.signal });
    return result.ok ? linesOf(result.content.toString()) : [];
  }
  private restart() {
    clearTimeout(this.timer);
    this.abort?.abort();
    return (this.abort = new AbortController()).signal;
  }
  async reload(source = { base: this.base, right: this.right }) {
    const { base, right } = source;
    if (!base) return;
    const signal = this.restart(),
      guide = this.guide;
    // A guide fixes the comparison, so source widening never changes it.
    const result = await settle(
      guide
        ? loadGuide(this.root, guide, signal)
        : load(this.root, base, this.extra, signal, right).then((r) => ({ ...r, base, right })),
      signal,
    );
    await this.commit(result, signal, guide);
  }
  /**
   * Starts a review of the diff a guide pins. Refuses while a review is active in
   * this or any of the `workspace` repositories, or while this one has a saved
   * draft. Changes nothing when loading fails.
   */
  async startGuide(
    path: string,
    guide: ReviewGuide,
    source: LocalGuideSource,
    workspace: readonly Review[] = [],
  ) {
    const idle = () => {
      const active = [this, ...workspace].find((r) => r.base);
      if (active)
        throw Error(
          `A review is in progress in ${basename(active.root)}. Finish or discard it (Self Review: Finish Review or Discard Review), then open the guide again.`,
        );
    };
    idle();
    if (this.draft.exists)
      throw Error(
        `A saved review for ${basename(this.root)} is waiting. Restore it with Self Review: Start Review, then finish or discard it before opening a guide.`,
      );
    const signal = this.restart(),
      request = { path, guide, source };
    const result = await settle(loadGuide(this.root, request, signal), signal).catch((e: unknown) => {
      if (signal.aborted) throw Error('Opening the guide was cancelled because another review started.');
      throw e;
    });
    // A review can start in another repository while the guide loads.
    idle();
    await this.commit(result, signal, new GuideSession({ ...request, files: result.files }));
  }
  private async commit(result: Loaded, signal: AbortSignal, guide?: GuideSession) {
    const { base, right } = result;
    const drift = result.diagnostics.includes(core.GUIDE_WORKING_TREE_CHANGED);
    const diagnostics = result.diagnostics.filter((d) => d !== core.GUIDE_WORKING_TREE_CHANGED);
    if (diagnostics.length) {
      const reason = diagnostics.join('\n');
      if (this.busy || !result.files.length) throw Error(reason);
      this.error(reason);
    }
    const next = { ...this.session, config: result.loaded.config };
    core.commitDiffData(next, { files: result.files, source: result.source }, result.identity);
    const texts = new Map<string, string[]>();
    for (const n of this.model.notes) {
      const file = result.files.find((f) => pathOf(f) === n.filePath || f.oldPath === n.filePath);
      if (!file || !n.lineRange) continue;
      const key = n.lineRange.side + n.filePath;
      if (!texts.has(key)) texts.set(key, await this.content(file, n.lineRange.side, next, right));
      signal.throwIfAborted();
    }
    this.session = next;
    this.loaded = result.loaded;
    this.base = base;
    this.right = right;
    if (guide && guide !== this.guide) {
      this.guide = guide;
      guide.onDidChange(() => this.render());
    } else guide?.rebuild(result.files);
    if (drift && !this.drift)
      this.warn(
        core.GUIDE_WORKING_TREE_CHANGED +
          ' The review shows the current changes, so some guide notes may not match them.',
      );
    this.drift ||= drift;
    for (const n of this.model.notes) {
      if (!n.filePath) continue;
      const file = this.file(n.filePath);
      n.stale = !file;
      if (!file) continue;
      const lines = n.lineRange && texts.get(n.lineRange.side + n.filePath);
      n.filePath = pathOf(file);
      if (n.lineRange && lines) {
        n.anchor ??= capture(lines, n.lineRange);
        verify(n, lines);
      }
    }
    this.changed();
  }
  async start(path?: string, base = 'HEAD', right?: string) {
    if (this.base) throw Error('Finish or discard the current review first.');
    if (path) {
      const parsed = core.loadResumeDocument(this.session, path);
      if (parsed.source.type !== 'git' || parsed.remoteUrl) throw Error('Choose a local Git review.');
      this.model.notes = this.session.resumeComments;
      for (const n of this.model.notes) if (n.filePath) this.extra.add(n.filePath);
      const args = parsed.gitDiffArgs.trim();
      const refs = args.split(/\s+/);
      if (refs.length > 2) throw Error('Choose a review with a single Git comparison.');
      if (refs[0] === '--cached' || refs[0] === '--staged') {
        base = refs[1] ?? 'HEAD';
        right = '';
      } else {
        base = refs[0] || 'index';
        right = refs[1];
      }
      if (path === this.draft.xml) base = (await this.draft.restore(this.model.notes)) ?? base;
      if (this.session.resumeImportDiagnostics.length)
        this.error(this.session.resumeImportDiagnostics.join('\n'));
    }
    await this.reload(await resolveSource(this.root, base, right));
  }
  async publish() {
    const target = core.resolveOutputTarget(null, this.loaded, this.root);
    // The output setting can change during a guided review. Never write over the guide.
    if (this.guide && (await sameFile(target.path, this.guide.path)))
      throw Error(
        `Refusing to write the review to ${target.path}: it is the guide file. Set another output-file in the Self Review configuration, then finish again.`,
      );
    const options = core.publishOptionsFor(target, this.session.attachmentOrigins);
    const issue = core.inspectOutputPath(target.path, options);
    if (issue) throw issue;
    const result = await core.publishReview(
      core.validateReviewState(this.state(true)),
      target.path,
      options,
    );
    await this.end();
    return result.outputPath;
  }
  async deactivate() {
    this.abort?.abort();
    clearTimeout(this.timer);
    await this.flush();
  }
  async end() {
    this.abort?.abort();
    clearTimeout(this.timer);
    this.base = undefined;
    this.right = undefined;
    this.model.notes = [];
    this.extra.clear();
    this.session = core.createReviewSession();
    const guide = this.guide;
    this.guide = undefined;
    this.drift = false;
    guide?.end();
    this.render();
    await this.draft.clear();
  }
}

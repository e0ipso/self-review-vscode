import * as core from '@self-review/core';
import type { DiffFile, ReviewState } from '@self-review/types';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { capture, CommentModel, linesOf, Note, pathOf, verify } from './model';
import { load, resolveSource } from './source';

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
    if (this.base)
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
  async reload(source = { base: this.base, right: this.right }) {
    const { base, right } = source;
    if (!base) return;
    clearTimeout(this.timer);
    this.abort?.abort();
    const controller = (this.abort = new AbortController()),
      { signal } = controller;
    const result = await load(this.root, base, this.extra, signal, right);
    signal.throwIfAborted();
    if (result.diagnostics.length) {
      const reason = result.diagnostics.join('\n');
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
    this.render();
    await this.draft.clear();
  }
}

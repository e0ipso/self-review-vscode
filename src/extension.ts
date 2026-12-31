import * as v from 'vscode';
import * as core from '@self-review/core';
import { randomUUID } from 'node:crypto';
import { join, relative, sep, basename, dirname } from 'node:path';
import { Review } from './review';
import { readGuide } from './guide';
import { Images } from './images';
import { UI, Display, GuideOverviews } from './ui';
import { GuideNotes, setCheck } from './guide-ui';
import type { GuideComment } from './guide-ui';
import {
  APPLIED,
  capture,
  fence,
  linesOf,
  mapLine,
  pathOf,
  replaceAnchor,
  shift,
  verify,
} from './model';
import { gitRef, gitlensRef, load, pin, sourceFor, resolveSource } from './source';
import type { Side } from './source';
import {
  copyApplyPrompt,
  copySavedReviewPrompt,
  openConfig,
  pickXml,
  projectConfig,
  userConfig,
} from './commands';

type Change = { uri: v.Uri; status: number };
type Repository = {
  rootUri: v.Uri;
  state: {
    indexChanges: Change[];
    workingTreeChanges: Change[];
    untrackedChanges: Change[];
    mergeChanges: Change[];
    onDidChange: v.Event<void>;
  };
};
const reviews: Review[] = [];
const report = (e: unknown) => {
  void v.window.showErrorMessage('Self Review: ' + (e instanceof Error ? e.message : String(e)));
};
const relativePath = (r: Review, uri: v.Uri) => {
  const lens = gitlensRef(uri);
  return relative(r.root, lens ? v.Uri.file(lens.path).fsPath : (gitRef(uri.query)?.path ?? uri.fsPath))
    .split(sep)
    .join('/');
};
const owns = (r: Review, u: v.Uri) => {
  const path = relativePath(r, u);
  return path !== '..' && !path.startsWith('../') && !path.startsWith('/');
};
// Undefined means the diff side is not supported.
function side(u: v.Uri): Side | undefined {
  if (u.scheme === 'git') return gitRef(u.query);
  if (u.scheme === 'gitlens') return gitlensRef(u);
  if (u.scheme === 'file') return { path: u.fsPath, worktree: true };
  if (u.scheme === 'self-review-empty') return { path: u.fsPath, empty: true };
}

export async function activate(context: v.ExtensionContext) {
  if (!context.storageUri) return;
  const storage = context.storageUri.fsPath;
  const api = (await v.extensions.getExtension('vscode.git')!.activate()).getAPI(1) as {
    repositories: Repository[];
    onDidOpenRepository: v.Event<Repository>;
  };
  const controller = v.comments.createCommentController('selfReview', 'Self Review');
  const images = new Images(join(storage, 'attachments'));
  const overviews = new GuideOverviews(reviews);
  const ui = new UI(reviews, controller, images, overviews);
  // Guide notes live under their own controller, apart from reviewer threads.
  const guideNotes = new GuideNotes(ui.onDidOpenStop);
  const register = (...items: v.Disposable[]) => context.subscriptions.push(...items);
  register(
    ui,
    controller,
    guideNotes,
    images.register(),
    overviews,
    v.workspace.registerTextDocumentContentProvider('self-review-guide', overviews),
    v.workspace.registerTextDocumentContentProvider('self-review-empty', {
      provideTextDocumentContent: () => '',
    }),
    v.workspace.registerTextDocumentContentProvider('self-review-review', {
      provideTextDocumentContent: (uri) => {
        const n = reviews.flatMap((r) => r.model.notes).find((n) => n.id === uri.query);
        return n?.filePath ? 'Stale comment · ' + n.filePath : 'Review comment';
      },
    }),
  );
  const repo = (r: Review) => api.repositories.find((x) => x.rootUri.fsPath === r.root);
  const find = (uri?: v.Uri) =>
    uri
      ? reviews.filter((r) => owns(r, uri)).sort((a, b) => b.root.length - a.root.length)[0]
      : undefined;
  const choose = async (uri?: v.Uri, active = false) => {
    const list = reviews.filter((r) => !active || r.base);
    if (!list.length)
      throw Error(active ? 'Start a review first.' : 'Open a local Git repository first.');
    const match = find(uri ?? v.window.activeTextEditor?.document.uri);
    if (match && list.includes(match)) return match;
    if (list.length === 1) return list[0];
    return (
      await v.window.showQuickPick(
        list.map((r) => ({ label: basename(r.root), description: r.root, r })),
        { title: 'Choose repository' },
      )
    )?.r;
  };
  async function start(r: Review, base = 'HEAD', path?: string, activation = false, right?: string) {
    if (r.base) return true;
    if (r.draft.exists) {
      const action = await v.window.showWarningMessage(
        'Restore the saved review for ' + basename(r.root) + '?',
        { modal: !activation },
        'Restore',
        'Discard draft',
      );
      if (!action || r.base) return false;
      if (action === 'Restore') path = r.draft.xml;
      else {
        await r.draft.clear();
        if (activation) return false;
      }
    }
    try {
      await r.start(path, base, right);
      if (path) {
        await images.hydrate(r);
        ui.render();
      }
      return true;
    } catch (e) {
      if (!r.base) {
        r.session = core.createReviewSession();
        r.model.notes = [];
        r.extra.clear();
      }
      throw e;
    }
  }
  function watch(path: string, changed: () => void) {
    const watcher = v.workspace.createFileSystemWatcher(
      new v.RelativePattern(dirname(path), basename(path)),
    );
    register(
      watcher,
      watcher.onDidChange(changed),
      watcher.onDidCreate(changed),
      watcher.onDidDelete(changed),
    );
  }
  function connect(repository: Repository) {
    const root = repository.rootUri.fsPath;
    if (
      reviews.some((r) => r.root === root) ||
      !v.workspace.workspaceFolders?.some((f) => f.uri.fsPath === root)
    )
      return;
    const r = new Review(
      root,
      storage,
      () => ui.render(),
      report,
      (path) =>
        v.workspace.textDocuments
          .find((d) => d.uri.scheme === 'file' && d.uri.fsPath === join(root, path) && d.isDirty)
          ?.getText(),
      (message) => void v.window.showWarningMessage('Self Review: ' + message),
    );
    reviews.push(r);
    const config = () => {
      try {
        r.loaded = core.loadConfigWithProvenance({ cwd: root });
        r.schedule();
      } catch (e) {
        report(e);
      }
    };
    watch(projectConfig(root), config);
    watch(userConfig, config);
    register(repository.state.onDidChange(() => r.schedule()));
    if (r.draft.exists) void start(r, 'HEAD', undefined, true).catch(report);
  }
  register(
    api.onDidOpenRepository(connect),
    v.window.tabGroups.onDidChangeTabs(() => ui.syncActiveTab()),
    v.window.tabGroups.onDidChangeTabGroups(() => ui.syncActiveTab()),
    v.window.onDidChangeVisibleTextEditors(() => ui.render(true)),
  );
  api.repositories.forEach(connect);
  async function resolve(r: Review, uri: v.Uri) {
    const path = relativePath(r, uri),
      state = repo(r)?.state,
      own = side(uri);
    const matches = (c: Change) => relativePath(r, c.uri) === path;
    // An empty side has no lines to comment on.
    if (!own || 'empty' in own || state?.mergeChanges.some(matches)) return;
    const untracked =
      state?.untrackedChanges?.some(matches) ||
      state?.workingTreeChanges.some((c) => matches(c) && c.status === 7);
    const active = v.window.tabGroups.activeTabGroup.activeTab;
    const pair = [active, ...v.window.tabGroups.all.flatMap((g) => g.tabs)]
      .flatMap((t) => {
        const input = t?.input;
        // Older VS Code typings omit multi-diff tabs. Only trust native text pairs.
        if (input && typeof input === 'object' && 'textDiffs' in input && Array.isArray(input.textDiffs))
          return input.textDiffs;
        return [input];
      })
      .find(
        (i): i is v.TabInputTextDiff =>
          i instanceof v.TabInputTextDiff &&
          [i.original, i.modified].some((u) => u.toString() === uri.toString()),
      );
    const left = pair && side(pair.original),
      right = pair && side(pair.modified);
    const blank = (u: v.Uri, s?: Side) => u.scheme === 'gitlens' && !!s && 'empty' in s;
    // GitLens has no ref for the missing side of an added or deleted file, and
    // VS Code drops multi-diff entries without that side. Accept the shown side
    // only when it is a side of the active review.
    if (pair ? blank(pair.original, left) || blank(pair.modified, right) : uri.scheme === 'gitlens') {
      if (r.base && r.file(path)) {
        const at = 'ref' in own ? own.ref && (await pin(r.root, own.ref)) : undefined;
        const old = pair ? uri.toString() === pair.original.toString() : at !== r.right;
        if (at === (old ? r.base : r.right))
          return { path, base: r.base, right: r.right, old, untracked: false, lens: true };
      }
    } else if (left && 'empty' in left) {
      if (r.base && r.file(path))
        return { path, base: r.base, right: r.right, old: false, untracked: false };
    } else if (pair && ['git', 'gitlens'].includes(pair.original.scheme)) {
      // An empty right side stands for the review's right side.
      if (!left || !('ref' in left) || !right || !owns(r, pair.original) || !owns(r, pair.modified))
        return;
      const target = 'ref' in right ? right.ref : 'empty' in right ? r.right : undefined;
      const base = sourceFor(left.ref, target, !!state?.indexChanges.some(matches));
      if (base)
        return {
          path,
          ...(await resolveSource(r.root, base, target)),
          old: uri.toString() === pair.original.toString(),
          untracked: false,
          lens: [pair.original, pair.modified].some((u) => u.scheme === 'gitlens'),
        };
    }
    if (uri.scheme === 'file' && r.right === undefined && r.base && (r.file(path) || untracked))
      return { path, base: r.base, old: false, untracked, right: undefined };
  }
  // VS Code requests both sides of many files concurrently in a multi-diff.
  const previews = new Map<string, ReturnType<typeof load>>();
  function preview(r: Review, base: string, right?: string) {
    const key = JSON.stringify([r.root, base, right]);
    let pending = previews.get(key);
    if (!pending) {
      pending = load(r.root, base, new Set(), undefined, right).finally(() => previews.delete(key));
      previews.set(key, pending);
    }
    return pending;
  }
  async function commentingRanges(doc: v.TextDocument, token?: v.CancellationToken) {
    if (!['git', 'gitlens', 'file'].includes(doc.uri.scheme)) return;
    const r = find(doc.uri);
    if (!r) return;
    const s = await resolve(r, doc.uri);
    if (!s) return;
    if (s.untracked)
      return { ranges: [new v.Range(0, 0, doc.lineCount - 1, 0)], enableFileComments: true };
    const files =
      r.base === s.base && s.right === r.right ? r.files : (await preview(r, s.base, s.right)).files;
    if (token?.isCancellationRequested) return;
    const f = files.find((f) => f.oldPath === s.path || f.newPath === s.path);
    if (!f) return;
    const ranges = f.hunks.flatMap((h) => {
      const start = s.old ? h.oldStart : h.newStart,
        count = s.old ? h.oldLines : h.newLines;
      return count && start ? [doc.validateRange(new v.Range(start - 1, 0, start + count - 2, 0))] : [];
    });
    return { ranges, enableFileComments: true };
  }
  controller.commentingRangeProvider = { provideCommentingRanges: commentingRanges };
  const category = async (r: Review) =>
    (
      await v.window.showQuickPick(
        r.loaded.config.categories.map((c) => ({ label: c.name, description: c.description })),
        { title: 'Comment category' },
      )
    )?.label;
  async function submit({ thread, text }: v.CommentReply) {
    const existing = thread.comments[0] as Display | undefined;
    const r = existing?.review ?? find(thread.uri);
    if (!r || r.busy) throw new v.CancellationError();
    const data = images.extract(text, r, thread);
    if (existing) {
      (existing.note.replies ??= []).push({ ...data, id: randomUUID() });
      images.pending.delete(thread);
      r.changed();
      return;
    }
    const s = await resolve(r, thread.uri);
    if (!s) throw Error('Open a supported Git diff to comment.');
    const cat = await category(r);
    if (!cat) throw new v.CancellationError();
    if (!r.base && !(await start(r, s.base, undefined, false, s.right))) throw new v.CancellationError();
    const different = r.base !== s.base || r.right !== s.right;
    if (different && r.guide)
      throw Error(
        `This guided review compares ${r.label}. Comment in the guide's diffs, or finish or discard the guided review first.`,
      );
    if (different && r.model.notes.length)
      throw Error(
        s.lens
          ? 'Finish or discard the current review before commenting on another comparison. GitLens compares each file at the commit that last changed it, so compare revisions from the Git graph to review several files together.'
          : 'Finish or discard the current review before commenting on another comparison.',
      );
    // A guide's diff already holds the untracked files it covers.
    if (s.untracked && !r.guide) r.extra.add(s.path);
    if (different || s.untracked || !r.file(s.path)) await r.reload(s);
    const f = r.file(s.path);
    if (!f) throw Error('This file is outside the review. Check your ignore rules and limits.');
    const range = thread.range;
    const lineRange = range
      ? {
          side: s.old ? ('old' as const) : ('new' as const),
          start: range.start.line + 1,
          end: range.end.line + 1,
        }
      : null;
    const lines = linesOf((await v.workspace.openTextDocument(thread.uri)).getText());
    const anchor = lineRange ? capture(lines, lineRange) : undefined;
    const target = f && lineRange ? await r.content(f, lineRange.side) : undefined;
    const note = r.model.add(data.body, cat, f ? pathOf(f) : s.path, lineRange, anchor);
    note.attachments = data.attachments;
    note.stale = !f;
    if (target && lineRange) {
      lineRange.start = mapLine(lines, target, lineRange.start);
      verify(note, target);
    }
    if (['git', 'gitlens'].includes(thread.uri.scheme))
      ui.origins.set(note, { uri: thread.uri, range: thread.range });
    images.pending.delete(thread);
    thread.dispose();
    r.changed();
  }
  function command<T extends unknown[]>(name: string, run: (...args: T) => unknown) {
    register(
      v.commands.registerCommand('selfReview.' + name, async (...args: T) => {
        try {
          return await run(...args);
        } catch (e) {
          report(e);
        }
      }),
    );
  }
  // VS Code clears a comment input after any successful form action. Cancel the
  // action when keeping the text, including after choosing an attachment.
  for (const action of ['submit', 'attach']) {
    register(
      v.commands.registerCommand('selfReview.' + action, async (reply: v.CommentReply) => {
        try {
          if (action === 'submit') return await submit(reply);
          await images.pick(reply);
        } catch (e) {
          if (!(e instanceof v.CancellationError)) report(e);
        }
        throw new v.CancellationError();
      }),
    );
  }
  command(
    'start',
    async (arg?: {
      rootUri?: v.Uri;
      resourceUri?: v.Uri;
      sourceControl?: { rootUri?: v.Uri };
      id?: string;
      resourceGroup?: { id: string };
    }) => {
      const r = await choose(arg?.rootUri ?? arg?.resourceUri ?? arg?.sourceControl?.rootUri);
      if (
        r &&
        (await start(r, (arg?.id ?? arg?.resourceGroup?.id) === 'workingTree' ? 'index' : 'HEAD'))
      )
        await v.commands.executeCommand('selfReview.files.focus');
    },
  );
  command('copyApplyPrompt', (uri?: v.Uri) =>
    copySavedReviewPrompt(
      api.repositories.map((x) => x.rootUri.fsPath),
      uri,
    ),
  );
  command('resume', async () => {
    const r = await choose();
    if (!r) return;
    if (r.base) throw Error('Finish or discard the current review first.');
    const path = await pickXml();
    if (path && (await start(r, 'HEAD', path.fsPath)))
      await v.commands.executeCommand('selfReview.files.focus');
  });
  command('open', (r: Review, t: Parameters<UI['open']>[1]) => ui.open(r, t));
  command('openStop', (r: Review, stop: Parameters<UI['openStop']>[1], note?: string) =>
    ui.openStop(r, stop, note),
  );
  command('guideCheck', (c: GuideComment) => setCheck(c, true));
  command('guideUncheck', (c: GuideComment) => setCheck(c, false));
  for (const [name, direction] of [
    ['guideNext', 1],
    ['guidePrevious', -1],
  ] as const)
    command(name, async () => {
      const guided = reviews.filter((r) => r.base && r.guide);
      const r = guided.length === 1 ? guided[0] : await choose(undefined, true);
      if (!r) return;
      if (!r.guide) throw Error('Open a review guide first.');
      const stop = r.guide.step(direction);
      if (stop) await ui.openStop(r, stop);
      else
        void v.window.showInformationMessage(
          'Self Review: This is the ' + (direction > 0 ? 'last' : 'first') + ' stop of the guide.',
        );
    });
  command('addLineComment', async () => {
    const editor = v.window.activeTextEditor;
    if (!editor) throw Error('Select a changed line in a Git diff.');
    const { document, selection } = editor;
    const start = selection.start.line;
    const end = selection.end.line - Number(selection.end.character === 0 && selection.end.line > start);
    const allowed = await commentingRanges(document);
    if (!allowed?.ranges.some((range) => range.start.line <= start && end <= range.end.line))
      throw Error('Select lines within a single change in a Git diff.');
    if (editor !== v.window.activeTextEditor) return;
    const range = new v.Range(start, 0, end, document.lineAt(end).text.length);
    const thread = controller.createCommentThread(document.uri, range, []);
    thread.label = 'Self Review';
    thread.collapsibleState = v.CommentThreadCollapsibleState.Expanded;
    return thread;
  });
  command('addReviewComment', async () => {
    const editor = v.window.activeTextEditor,
      r = await choose(undefined, true);
    if (!r || r.busy) return;
    const sel = editor?.selection;
    const value =
      editor && sel && !sel.isEmpty && owns(r, editor.document.uri)
        ? relativePath(r, editor.document.uri) +
          ':' +
          (sel.start.line + 1) +
          '-' +
          (sel.end.line + 1) +
          '\n' +
          fence(editor.document.getText(sel)) +
          '\n'
        : '';
    const body = await v.window.showInputBox({
      title: 'Review comment',
      value,
      valueSelection: [value.length, value.length],
    });
    if (!body?.trim()) return;
    const cat = await category(r);
    if (cat) await ui.open(r, r.model.add(body, cat));
  });
  command('edit', ({ item }: Display) => {
    ui.editing.add(item);
    ui.render();
  });
  command('cancelEdit', ({ item }: Display) => {
    ui.editing.delete(item);
    ui.render();
  });
  command('saveEdit', ({ review, item, body }: Display) => {
    if (review.busy) return;
    const edited = images.extract(typeof body === 'string' ? body : body.value, review);
    item.body = edited.body;
    if (edited.attachments.length)
      item.attachments = [...(item.attachments ?? []), ...edited.attachments];
    ui.editing.delete(item);
    review.changed();
  });
  command('delete', async ({ review: r, item, note }: Display) => {
    if (
      !(await v.window.showWarningMessage(
        item === note ? 'Delete this comment and its replies?' : 'Delete this reply?',
        { modal: true },
        'Delete',
      )) ||
      r.busy
    )
      return;
    if (item === note) r.model.notes = r.model.notes.filter((n) => n !== note);
    else note.replies = note.replies?.filter((x) => x !== item);
    r.changed();
  });
  command('apply', async ({ review: r, note: n }: Display) => {
    if (r.right !== undefined || !n.suggestion || n.stale || r.busy || n.lineRange?.side !== 'new')
      return;
    if (n.outcome === APPLIED) return;
    if (r.dirty(n.filePath) !== undefined)
      throw Error('Save ' + n.filePath + ' before applying this suggestion.');
    const result = await core.applySuggestionForSessionAsync(r.session, {
      filePath: n.filePath,
      lineRange: n.lineRange,
      suggestion: n.suggestion,
    });
    if (result.status === 'applied') replaceAnchor(n, n.suggestion.proposedCode);
    n.outcome = result.status === 'applied' ? APPLIED : result.detail;
    r.changed();
    r.schedule();
  });
  command('discard', async () => {
    const r = await choose(undefined, true);
    if (
      r &&
      !r.busy &&
      (await v.window.showWarningMessage(
        'Discard review for ' + basename(r.root) + '?',
        { modal: true },
        'Discard',
      ))
    )
      await r.end();
  });
  command('finish', async () => {
    const r = await choose(undefined, true);
    if (!r || r.busy) return;
    r.busy = true;
    try {
      const dirty = () =>
        v.workspace.textDocuments.filter(
          (d) =>
            r.right === undefined &&
            d.isDirty &&
            d.uri.scheme === 'file' &&
            r.file(relativePath(r, d.uri)),
        );
      if (dirty().length) {
        if (
          !(await v.window.showWarningMessage(
            'Save reviewed files before finishing?',
            { modal: true },
            'Save and Finish',
          ))
        )
          return;
        for (const d of dirty()) if (!(await d.save())) throw Error('Could not save ' + d.fileName);
      }
      await r.reload();
      const stale = r.model.notes.filter((n) => n.stale);
      if (
        stale.length &&
        !(await v.window.showWarningMessage(
          'Convert stale comments to file or review comments?',
          { modal: true, detail: stale.map((n) => n.filePath + ' · ' + n.body.slice(0, 80)).join('\n') },
          'Convert and Finish',
        ))
      )
        return;
      if (dirty().length) throw Error('Files changed during Finish. Save them and try again.');
      await copyApplyPrompt(await r.publish(), [r.root], true);
    } finally {
      r.busy = false;
    }
  });
  command('openWorkingFile', async (uri?: v.Uri) => {
    const ref = gitRef((uri ?? v.window.activeTextEditor?.document.uri)?.query ?? '');
    if (ref && find(v.Uri.file(ref.path))) await v.window.showTextDocument(v.Uri.file(ref.path));
  });
  command('openUserConfig', () => openConfig(userConfig));
  command('openProjectConfig', async () => {
    const r = await choose();
    if (r) await openConfig(projectConfig(r.root));
  });
  command('config', async () => {
    const option = await v.window.showQuickPick(['Project', 'User'], {
      title: 'Open Self Review configuration',
    });
    if (option) await v.commands.executeCommand('selfReview.open' + option + 'Config');
  });
  command('openGuide', async (uri?: v.Uri) => {
    const file = uri ?? (await pickXml());
    if (!file) return;
    if (file.scheme !== 'file') throw Error('Select a local guide file.');
    const r = await choose(file);
    if (!r) return;
    const output = core.resolveOutputTarget(null, r.loaded, r.root).path;
    const { guide, source } = await readGuide(file.fsPath, output);
    await r.startGuide(file.fsPath, guide, source, reviews);
    await v.commands.executeCommand('selfReview.files.focus');
    const first = r.guide?.stops[0];
    if (first) await ui.openStop(r, first);
  });
  register(
    v.workspace.onDidSaveTextDocument((d) => {
      const r = find(d.uri);
      if (r?.file(relativePath(r, d.uri))) r.schedule();
    }),
    v.workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
      const r = find(document.uri);
      if (!r?.base || r.right !== undefined || document.uri.scheme !== 'file' || !contentChanges.length)
        return;
      const notes = r.model.notes.filter(
        (n) => n.filePath === relativePath(r, document.uri) && n.lineRange?.side === 'new',
      );
      for (const n of notes)
        for (const c of contentChanges)
          shift(n.lineRange!, c.range.start.line + 1, c.range.end.line + 1, linesOf(c.text).length - 1);
      if (notes.length) r.changed();
    }),
    v.workspace.onDidChangeConfiguration((e) => {
      if (
        e.affectsConfiguration('diffEditor.renderSideBySide') &&
        !v.workspace.getConfiguration('diffEditor').get('renderSideBySide') &&
        !context.globalState.get('inlineNotice')
      ) {
        void context.globalState.update('inlineNotice', true);
        void v.window.showInformationMessage(
          'Switch to a side-by-side diff to comment on deleted lines.',
        );
      }
    }),
  );
  return { reviews, ui, submit, controller, images, guideNotes };
}
export async function deactivate() {
  await Promise.all(reviews.map((r) => r.deactivate()));
}

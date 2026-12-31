import * as v from 'vscode';
import { join, basename } from 'node:path';
import type { DiffFile, Reply } from '@self-review/types';
import { APPLIED, fence, Note, pathOf } from './model';
import type { GuideChapterNote } from '@self-review/core';
import { inertMarkdown } from './guide';
import type { GuideSession, GuideStop } from './guide';
import type { Images } from './images';
import type { Review } from './review';
export const uriFor = (root: string, path: string, ref?: string) => {
  const uri = v.Uri.file(join(root, path));
  return ref === undefined
    ? uri
    : uri.with({ scheme: 'git', query: JSON.stringify({ path: uri.fsPath, ref }) });
};
export function sides(review: Review, f: DiffFile) {
  const empty = v.Uri.from({ scheme: 'self-review-empty', path: join(review.root, pathOf(f)) });
  return [
    f.changeType === 'added'
      ? empty
      : uriFor(review.root, f.oldPath, review.base === 'index' ? '' : review.base),
    f.changeType === 'deleted' ? empty : uriFor(review.root, f.newPath, review.right),
  ];
}
function location(review: Review, n: Note) {
  const f = review.file(n.filePath);
  if (!f)
    return v.Uri.from({ scheme: 'self-review-review', path: join(review.root, 'Review'), query: n.id });
  return sides(review, f)[n.lineRange?.side === 'old' || f.changeType === 'deleted' ? 0 : 1];
}
export type Display = v.Comment & { review: Review; note: Note; item: Reply };
type Node = v.TreeItem & { children?: Node[]; check?: { guide: GuideSession; id: string } };
/** The read-only Markdown document that shows a guide overview. */
export const overviewUri = (r: Review) =>
  v.Uri.from({ scheme: 'self-review-guide', path: join(r.root, 'Guide overview.md') });
/** Serves guide overviews for the Markdown preview, made inert so that they load nothing. */
export class GuideOverviews implements v.TextDocumentContentProvider {
  private changed = new v.EventEmitter<v.Uri>();
  onDidChange = this.changed.event;
  constructor(private reviews: Review[]) {}
  provideTextDocumentContent(uri: v.Uri) {
    const r = this.reviews.find((r) => r.guide && overviewUri(r).toString() === uri.toString());
    return inertMarkdown(r?.guide?.guide.overview ?? '');
  }
  /** Tells VS Code to read the overview again, for example after another guide opens. */
  refresh(r: Review) {
    this.changed.fire(overviewUri(r));
  }
  dispose() {
    this.changed.dispose();
  }
}
/** A stop of a guided review, opened from the tree or by next and previous. */
export interface StopOpened {
  review: Review;
  stop: GuideStop;
  /** The guide note to show instead of the slice's first owned hunk. */
  note?: string;
}
function node(label: string, icon: string, children?: Node[]): Node {
  const item: Node = new v.TreeItem(
    label,
    children?.length ? v.TreeItemCollapsibleState.Expanded : v.TreeItemCollapsibleState.None,
  );
  item.iconPath = new v.ThemeIcon(icon);
  item.children = children;
  return item;
}
export class UI implements v.TreeDataProvider<Node> {
  origins = new WeakMap<Note, { uri: v.Uri; range: v.Range | undefined }>();
  editing = new WeakSet<Reply>();
  event = new v.EventEmitter<void>();
  onDidChangeTreeData = this.event.event;
  private stopOpened = new v.EventEmitter<StopOpened>();
  /** Fires after a guide stop opens: the overview preview, or a slice's diff once it is visible. */
  onDidOpenStop = this.stopOpened.event;
  threads = new Map<string, v.CommentThread>();
  statuses = new Map<Review, v.StatusBarItem>();
  readonly tree: v.TreeView<Node>;
  constructor(
    public reviews: Review[],
    public controller: v.CommentController,
    public images: Images,
    private overviews?: GuideOverviews,
  ) {
    this.tree = v.window.createTreeView('selfReview.files', {
      treeDataProvider: this,
      manageCheckboxStateManually: true,
    });
    this.tree.onDidChangeCheckboxState(({ items }) => {
      for (const [item, state] of items)
        if (
          item.check &&
          item.check.guide.isChecked(item.check.id) !== (state === v.TreeItemCheckboxState.Checked)
        )
          item.check.guide.toggle(item.check.id);
    });
  }
  getTreeItem(n: Node) {
    return n;
  }
  getChildren(parent?: Node) {
    if (parent) return parent.children;
    const active = this.reviews.filter((r) => r.base);
    return active.flatMap((r) => {
      const comment = (n: Note) => {
        const item = node(n.body.split('\n')[0], n.stale ? 'warning' : 'comment');
        item.description = [
          n.category,
          n.lineRange?.start && 'L' + n.lineRange.start,
          n.stale && n.filePath,
        ]
          .filter(Boolean)
          .join(' · ');
        item.tooltip = n.body;
        item.command = { command: 'selfReview.open', title: 'Open', arguments: [r, n] };
        return item;
      };
      const notes = r.model.notes,
        roots = notes.filter((n) => !n.filePath),
        stale = notes.filter((n) => n.stale);
      const files = r.files.map((f) => {
        const path = pathOf(f);
        const item = node(
          path,
          'file',
          notes.filter((n) => n.filePath === path && !n.stale).map(comment),
        );
        item.resourceUri = uriFor(r.root, path);
        item.iconPath = v.ThemeIcon.File;
        item.description = f.changeType;
        item.command = { command: 'selfReview.open', title: 'Open diff', arguments: [r, f] };
        return item;
      });
      const guided = r.guide && this.chapters(r, r.guide, comment);
      const nodes = [
        ...(roots.length || guided?.unplaced.length
          ? [
              node('Review comments', 'comment-discussion', [
                ...roots.map(comment),
                ...(guided?.unplaced ?? []),
              ]),
            ]
          : []),
        ...(guided ? guided.nodes : [node('Changes (' + files.length + ')', 'files', files)]),
        ...(stale.length ? [node('Stale comments', 'warning', stale.map(comment))] : []),
      ];
      return active.length === 1 ? nodes : [node(basename(r.root), 'repo', nodes)];
    });
  }
  /** Tree nodes of a guided review: the overview, then each chapter with its slices. */
  private chapters(r: Review, guide: GuideSession, comment: (n: Note) => Node) {
    const open = (stop: GuideStop, note?: string) => ({
      command: 'selfReview.openStop',
      title: 'Open',
      arguments: [r, stop, note],
    });
    const feedback = new Map<number, Node[]>(),
      unplaced: Node[] = [];
    for (const n of r.model.notes) {
      if (!n.filePath || n.stale) continue;
      const stop = guide.stopFor(n.filePath, n.lineRange ?? undefined);
      if (!stop) unplaced.push(comment(n));
      else {
        const at = guide.indexOf(stop);
        feedback.set(at, [...(feedback.get(at) ?? []), comment(n)]);
      }
    }
    const nodes: Node[] = [];
    if (guide.guide.overview !== undefined) {
      const item = node('Overview', 'book');
      item.command = open({ kind: 'overview' });
      nodes.push(item);
    }
    guide.chapters.forEach((chapter, c) => {
      const slices = chapter.slices.map((slice, i) => {
        const stop: GuideStop = { kind: 'slice', chapter: c, slice: i };
        // A note the editor cannot host, or one with a check, gets its own entry.
        const notes = slice.notes
          .filter((n) => n.check !== undefined || (n.fallbackToTop && !slice.hunkIndexes.length))
          .map((n) => this.guideNote(guide, n, open(stop, n.id)));
        const item = node(pathOf(slice.file), 'file', [
          ...notes,
          ...(feedback.get(guide.indexOf(stop)) ?? []),
        ]);
        item.resourceUri = uriFor(r.root, pathOf(slice.file));
        item.iconPath = v.ThemeIcon.File;
        item.description = slice.description ?? slice.file.changeType;
        item.tooltip = slice.description;
        item.command = open(stop);
        return item;
      });
      const item = node(chapter.name, chapter.implicit ? 'files' : 'book', slices);
      const { done, total } = guide.progress(c);
      item.description = [total ? done + '/' + total : '', chapter.rationale]
        .filter(Boolean)
        .join(' · ');
      item.tooltip = chapter.rationale;
      nodes.push(item);
    });
    return { nodes, unplaced };
  }
  /** A guide note in the tree. Its text is untrusted, so it stays plain. */
  private guideNote(guide: GuideSession, n: GuideChapterNote, command: v.Command) {
    const item = node(n.check ?? n.text, 'note');
    if (n.check !== undefined) {
      // The checkbox stands in for the icon.
      item.iconPath = undefined;
      item.checkboxState = guide.isChecked(n.id)
        ? v.TreeItemCheckboxState.Checked
        : v.TreeItemCheckboxState.Unchecked;
      item.check = { guide, id: n.id };
    }
    item.description = n.fallbackToTop
      ? 'Line ' + n.line + ' (' + n.side + ') not shown'
      : 'L' + n.line + (n.side === 'old' ? ' (old)' : '');
    item.tooltip = n.check === undefined ? n.text : n.text + '\n\nCheck: ' + n.check;
    item.command = command;
    return item;
  }
  display(review: Review, n: Note, item: Reply): Display {
    const root = n === item;
    const body = new v.MarkdownString();
    // Escape inline images from untrusted input. Only storage URLs are supplied below.
    body.appendMarkdown(item.body.replace(/!\[/g, '\\!['));
    for (const a of item.attachments ?? []) {
      const url = this.images.urls.get(a.id);
      if (url) body.appendMarkdown('\n\n![Image](' + url + ')');
    }
    if (root && n.suggestion) {
      const diff = (s: string, p: string) =>
        s
          .split('\n')
          .map((l) => p + l)
          .join('\n');
      body.appendMarkdown(
        '\n\n' +
          fence(
            diff(n.suggestion.originalCode, '-') + '\n' + diff(n.suggestion.proposedCode, '+'),
            'diff',
          ),
      );
      if (n.outcome) body.appendText('\n\n' + n.outcome);
    }
    return {
      review,
      note: n,
      item,
      body: this.editing.has(item) ? item.body : body,
      mode: this.editing.has(item) ? v.CommentMode.Editing : v.CommentMode.Preview,
      author: { name: item.author || 'You' },
      label: root ? [n.category, n.severity, n.confidence].filter(Boolean).join(' · ') : undefined,
      contextValue:
        root &&
        !n.stale &&
        n.outcome !== APPLIED &&
        review.right === undefined &&
        n.suggestion &&
        n.lineRange?.side === 'new' &&
        review.session.reviewedPaths.has(n.filePath)
          ? 'selfReviewApply'
          : 'selfReview',
    };
  }
  // VS Code shares a thread between the working side of a diff and its source editor.
  private sourceTab?: v.Tab;
  private diffStates = new WeakMap<v.CommentThread, v.CommentThreadCollapsibleState>();
  syncActiveTab() {
    const tab = v.window.tabGroups.activeTabGroup.activeTab;
    const input = tab?.input;
    const source = input instanceof v.TabInputText && input.uri.scheme === 'file';
    const uri = source ? input.uri : input instanceof v.TabInputTextDiff ? input.modified : undefined;
    const entering = source && this.sourceTab !== tab;
    this.sourceTab = source ? tab : undefined;
    if (!uri) return;
    for (const thread of this.threads.values()) {
      if (thread.uri.toString() !== uri.toString()) continue;
      const saved = this.diffStates.get(thread);
      if (source) {
        if (!entering && saved !== undefined) continue;
        this.diffStates.set(thread, saved ?? thread.collapsibleState);
        if (thread.collapsibleState !== v.CommentThreadCollapsibleState.Collapsed)
          thread.collapsibleState = v.CommentThreadCollapsibleState.Collapsed;
      } else if (saved !== undefined) {
        this.diffStates.delete(thread);
        if (thread.collapsibleState !== saved) thread.collapsibleState = saved;
      }
    }
  }
  render(visibilityOnly = false) {
    const alive = new Set<string>();
    let count = 0;
    for (const r of this.reviews) {
      let status = this.statuses.get(r);
      if (!r.base) {
        status?.hide();
        continue;
      }
      if (!status) {
        status = v.window.createStatusBarItem(v.StatusBarAlignment.Left, 50);
        this.statuses.set(r, status);
        status.command = 'selfReview.files.focus';
      }
      count += r.model.notes.length;
      status.text = '$(git-compare) ' + r.label + '  $(comment) ' + r.model.notes.length;
      status.tooltip = r.root;
      status.show();
      for (const n of r.model.notes) {
        const origin = this.origins.get(n);
        const canonical = location(r, n);
        const shown = (u: v.Uri) =>
          v.window.visibleTextEditors.some((e) => e.document.uri.toString() === u.toString());
        // Keep a thread in the diff where it was written while that diff is visible.
        // A built-in diff yields to the canonical one; a GitLens diff does not,
        // because the review tree only opens built-in diffs.
        const original =
          origin &&
          !n.stale &&
          shown(origin.uri) &&
          (origin.uri.scheme === 'gitlens' || !shown(canonical));
        const uri = original ? origin.uri : canonical,
          key = uri.toString() + '#' + n.id;
        alive.add(key);
        const range = original
          ? origin.range
          : n.lineRange && r.file(n.filePath)
            ? new v.Range(n.lineRange.start - 1, 0, n.lineRange.end - 1, 0)
            : undefined;
        let thread = this.threads.get(key);
        // Visibility can move a thread between revisions. Avoid resending unchanged comments
        // while VS Code is still creating their native reply editors.
        if (thread && visibilityOnly) continue;
        if (!thread) {
          // 1.97 accepts file threads at runtime, but declares the factory range as required.
          thread = this.controller.createCommentThread(uri, range!, []);
          this.threads.set(key, thread);
          thread.collapsibleState = v.CommentThreadCollapsibleState.Expanded;
        }
        thread.range = range;
        thread.label = n.stale ? 'Stale' : undefined;
        const previous = thread.comments as Display[];
        thread.comments = [n, ...(n.replies ?? [])].map((item) => {
          const old = previous.find((c) => c.item === item);
          const display = this.display(r, n, item);
          return old ? Object.assign(old, display) : display;
        });
      }
    }
    for (const [key, t] of this.threads)
      if (!alive.has(key)) {
        t.dispose();
        this.threads.delete(key);
      }
    if (count !== (this.tree.badge?.value ?? 0)) {
      this.tree.badge = count
        ? { value: count, tooltip: count === 1 ? '1 review comment' : count + ' review comments' }
        : undefined;
    }
    this.syncActiveTab();
    this.event.fire();
    void v.commands.executeCommand(
      'setContext',
      'selfReview.active',
      this.reviews.some((r) => r.base),
    );
    void v.commands.executeCommand(
      'setContext',
      'selfReview.guided',
      this.reviews.some((r) => r.base && r.guide),
    );
  }
  async open(r: Review, target: Note | DiffFile) {
    const n = 'body' in target ? target : undefined;
    const file = 'body' in target ? r.file(target.filePath) : target;
    if (file) {
      const [left, right] = sides(r, file);
      await v.commands.executeCommand(
        'vscode.diff',
        left,
        right,
        basename(pathOf(file)) + ' (' + r.label + ')',
        { preview: true, renderSideBySide: true },
      );
    } else if (n) await v.window.showTextDocument(location(r, n));
    if (n) {
      const uri = location(r, n),
        thread = this.threads.get(uri.toString() + '#' + n.id);
      // Re-expanding during VS Code’s reply editor initialization can create a second Reply button.
      if (thread && thread.collapsibleState !== v.CommentThreadCollapsibleState.Expanded)
        thread.collapsibleState = v.CommentThreadCollapsibleState.Expanded;
      const editor = v.window.visibleTextEditors.find(
        (e) => e.document.uri.toString() === uri.toString(),
      );
      if (thread?.range) editor?.revealRange(thread.range, v.TextEditorRevealType.InCenter);
    }
  }
  /**
   * Opens one stop of a guided review and makes it current. The overview opens
   * in the Markdown preview; a slice opens the side-by-side diff of its file.
   * `onDidOpenStop` then fires so slice focus can follow, at `note` when given.
   */
  async openStop(r: Review, stop: GuideStop, note?: string) {
    if (!r.guide?.visit(stop)) return;
    if (stop.kind === 'overview') {
      this.overviews?.refresh(r);
      await v.commands.executeCommand('markdown.showPreview', overviewUri(r));
    } else await this.open(r, r.guide.slice(stop)!.file);
    this.stopOpened.fire({ review: r, stop, note });
  }
  dispose() {
    this.tree.dispose();
    this.event.dispose();
    this.stopOpened.dispose();
    for (const s of this.statuses.values()) s.dispose();
  }
}

import * as v from 'vscode';
import type { GuideChapterNote } from '@self-review/core';
import { layoutSlice } from './guide';
import type { GuideLine, GuideSession, SliceLayout } from './guide';
import type { Review } from './review';
import { sides } from './ui';
import type { StopOpened } from './ui';

/** A guide note shown as a comment. The check actions find the note through it. */
export type GuideComment = v.Comment & { session: GuideSession; id: string };

/** Marks a checkable note done or not done. The tree checkbox and the note action share the session state. */
export function setCheck({ session, id }: GuideComment, done: boolean) {
  if (session.isCheckable(id) && session.isChecked(id) !== done) session.toggle(id);
}

function comment(session: GuideSession, note: GuideChapterNote): GuideComment {
  const checked = session.isChecked(note.id);
  return {
    session,
    id: note.id,
    // Guide text is untrusted. VS Code renders a string body as plain text: no Markdown, HTML or links.
    body:
      note.check === undefined ? note.text : note.text + '\n\n' + (checked ? '☑ ' : '☐ ') + note.check,
    mode: v.CommentMode.Preview,
    author: { name: 'Guide note' },
    label: note.fallbackToTop ? `Line ${note.line} (${note.side}) not shown` : undefined,
    contextValue: note.check === undefined ? undefined : checked ? 'guideChecked' : 'guideCheck',
  };
}

/** The open slice. `uris` are its left (old) and right (new) diff sides. */
interface OpenSlice {
  review: Review;
  session: GuideSession;
  /** The slice's `GuideSession.keyOf` name, which a refresh keeps. */
  key: string;
  uris: v.Uri[];
  layout: SliceLayout;
  decoration: v.TextEditorDecorationType;
  /** Where the cursor goes once an editor shows that side. */
  focus?: GuideLine;
  /** True while the slice's diff is the active tab of a group, so its threads and decorations show. */
  shown: boolean;
  stopListening: () => void;
}

const sideOf = (index: number) => (index ? 'new' : 'old');
/** A zero-based editor range for 1-based lines. */
const lines = (start: number, end = start) => new v.Range(start - 1, 0, end - 1, 0);

/**
 * Shows the open guide slice in its full-file diff: decorations on the hunks
 * it owns, its first owned hunk (or a chosen note) in view, and its notes as
 * read-only threads under a controller of their own. One slice is open at a
 * time. Its threads and decorations show only while its diff is the active tab
 * of a group, because VS Code shows threads in every editor of their URI. They
 * go when another stop opens, its diff closes or the guide ends. Reviewer
 * threads belong to the `selfReview` controller, which this class never touches.
 */
export class GuideNotes implements v.Disposable {
  /** No commenting range provider: nobody can start a thread here. */
  readonly controller = v.comments.createCommentController('selfReviewGuide', 'Review guide');
  /** Threads of the open slice, by URI and zero-based line. */
  readonly threads = new Map<string, v.CommentThread>();
  private open?: OpenSlice;
  private warned = new WeakSet<GuideSession>();
  private subscriptions: v.Disposable[];

  constructor(opened: v.Event<StopOpened>) {
    this.subscriptions = [
      opened((e) => this.show(e)),
      v.window.onDidChangeVisibleTextEditors(() => this.paint()),
      v.window.tabGroups.onDidChangeTabs(() => this.sync()),
      v.window.tabGroups.onDidChangeTabGroups(() => this.sync()),
    ];
  }

  /** Replaces the open slice with `stop`. Any other stop, such as the overview, only clears it. */
  show({ review, stop, note }: StopOpened) {
    this.clear();
    const session = review.guide,
      slice = session?.slice(stop),
      key = session?.keyOf(stop);
    if (!session || !slice || key === undefined) return;
    const layout = layoutSlice(slice);
    const target = layout.notes.find((g) => g.notes.some((n) => n.id === note)) ?? layout.first;
    this.open = {
      review,
      session,
      key,
      uris: sides(review, slice.file),
      layout,
      decoration: v.window.createTextEditorDecorationType({
        isWholeLine: true,
        borderStyle: 'solid',
        borderWidth: '0 0 0 2px',
        borderColor: new v.ThemeColor('editorInfo.foreground'),
        overviewRulerColor: new v.ThemeColor('editorOverviewRuler.infoForeground'),
        overviewRulerLane: v.OverviewRulerLane.Left,
      }),
      focus: target && { side: target.side, line: target.line },
      shown: false,
      stopListening: session.onDidChange(() => this.refresh()),
    };
    this.toggle(this.tabs(this.open).some((tab) => tab.isActive));
    // VS Code hides the left side of an inline diff, and its threads with it.
    if (
      layout.notes.some((g) => g.side === 'old') &&
      !this.warned.has(session) &&
      v.workspace.getConfiguration('diffEditor').get('renderSideBySide') === false
    ) {
      this.warned.add(session);
      void v.window.showInformationMessage(
        'Self Review: Guide notes on removed lines show only when the diff is side by side (setting diffEditor.renderSideBySide).',
      );
    }
  }

  /** Removes the open slice's threads and decorations. */
  clear() {
    const open = this.open;
    this.open = undefined;
    open?.stopListening();
    open?.decoration.dispose();
    for (const thread of this.threads.values()) thread.dispose();
    this.threads.clear();
  }

  dispose() {
    this.clear();
    for (const s of this.subscriptions) s.dispose();
    this.controller.dispose();
  }

  /** Follows check changes and refreshed diffs. Clears the slice when it or the guide is gone. */
  private refresh() {
    const open = this.open;
    if (!open) return;
    const stop = open.review.guide === open.session ? open.session.find(open.key) : undefined;
    const slice = stop && open.session.slice(stop);
    const same = (uris: v.Uri[]) => uris.every((u, i) => u.toString() === open.uris[i].toString());
    if (!slice || !same(sides(open.review, slice.file))) return this.clear();
    open.layout = layoutSlice(slice);
    this.render();
    this.paint();
  }

  /** Follows the slice's diff tabs: hidden while none is in front, cleared once none is open. */
  private sync() {
    if (!this.open) return;
    const tabs = this.tabs(this.open);
    if (tabs.length) this.toggle(tabs.some((tab) => tab.isActive));
    else this.clear();
  }

  /** Shows or hides the open slice's threads and decorations, keeping the slice. */
  private toggle(show: boolean) {
    const open = this.open!;
    if (show !== open.shown) {
      open.shown = show;
      this.render();
      if (!show)
        for (const editor of v.window.visibleTextEditors)
          if (open.uris.some((u) => u.toString() === editor.document.uri.toString()))
            editor.setDecorations(open.decoration, []);
    }
    this.paint();
  }

  /** Creates, updates and disposes threads so that each note line of the shown slice has one. */
  private render() {
    const { session, layout, uris, shown } = this.open!;
    const alive = new Set<string>();
    for (const group of shown ? layout.notes : []) {
      const uri = uris[group.side === 'old' ? 0 : 1],
        range = lines(group.line);
      const key = uri.toString() + '#' + range.start.line;
      alive.add(key);
      let thread = this.threads.get(key);
      if (!thread) {
        thread = this.controller.createCommentThread(uri, range, []);
        thread.canReply = false;
        thread.label = 'Review guide';
        thread.collapsibleState = v.CommentThreadCollapsibleState.Expanded;
        this.threads.set(key, thread);
      }
      thread.comments = group.notes.map((n) => comment(session, n));
    }
    for (const [key, thread] of this.threads)
      if (!alive.has(key)) {
        thread.dispose();
        this.threads.delete(key);
      }
  }

  /** Decorates visible editors of the shown slice and moves to the pending focus. */
  private paint() {
    const open = this.open;
    if (!open?.shown) return;
    let focused = false;
    for (const editor of v.window.visibleTextEditors) {
      const index = open.uris.findIndex((u) => u.toString() === editor.document.uri.toString());
      if (index < 0) continue;
      const side = sideOf(index);
      editor.setDecorations(
        open.decoration,
        open.layout.ranges.filter((r) => r.side === side).map((r) => lines(r.start, r.end)),
      );
      if (open.focus?.side !== side) continue;
      const at = open.focus.line - 1;
      editor.selection = new v.Selection(at, 0, at, 0);
      editor.revealRange(lines(open.focus.line), v.TextEditorRevealType.InCenterIfOutsideViewport);
      focused = true;
    }
    if (focused) open.focus = undefined;
  }

  /** The tabs that show the slice's diff. */
  private tabs({ uris: [left, right] }: OpenSlice) {
    return v.window.tabGroups.all.flatMap((group) =>
      group.tabs.filter(
        ({ input }) =>
          input instanceof v.TabInputTextDiff &&
          input.original.toString() === left.toString() &&
          input.modified.toString() === right.toString(),
      ),
    );
  }
}

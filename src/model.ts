import { randomUUID } from 'node:crypto';
import { diffArrays } from 'diff';
import type { ReviewComment, LineRange, ReviewState, DiffFile, DiffSource } from '@self-review/types';
import { REVIEW_LEVEL_FILE_PATH } from '@self-review/core';

export type Anchor = { lines: string[]; before: string[]; after: string[]; stale: boolean };
export type Note = ReviewComment & { anchor?: Anchor; stale?: boolean; outcome?: string };
/** Outcome of a suggestion that is in the file. Applying it again could change other code. */
export const APPLIED = 'Applied';
export const pathOf = (f: DiffFile) => f.newPath || f.oldPath;
export const linesOf = (text: string) => text.replace(/\r\n/g, '\n').split('\n');
export function capture(lines: string[], r: LineRange): Anchor {
  return {
    lines: lines.slice(r.start - 1, r.end),
    before: lines.slice(Math.max(0, r.start - 4), r.start - 1),
    after: lines.slice(r.end, r.end + 3),
    stale: false,
  };
}
export function mapLine(from: string[], to: string[], line: number) {
  let old = 1,
    next = 1;
  for (const part of diffArrays(from, to, { timeout: 150 }) ?? []) {
    if (!part.added) {
      if (line < old + part.count) return part.removed ? next : next + line - old;
      old += part.count;
    }
    if (!part.removed) next += part.count;
  }
  return line;
}
export function shift(r: LineRange, start: number, end: number, inserted: number) {
  const delta = inserted - (end - start);
  if (start < r.start) r.start = Math.max(start, r.start + delta);
  if (start <= r.end) r.end = Math.max(r.start, r.end + delta);
}
export function verify(n: Note, lines: string[]) {
  const r = n.lineRange,
    a = n.anchor;
  if (!r || !a) return;
  let best = -1,
    score = -Infinity;
  for (let i = 0; i + a.lines.length <= lines.length && a.lines.length; i++) {
    if (lines[i] !== a.lines[0] || !a.lines.every((s, j) => lines[i + j] === s)) continue;
    const matches =
      a.before.filter((s, j) => lines[i - a.before.length + j] === s).length +
      a.after.filter((s, j) => lines[i + a.lines.length + j] === s).length;
    const rank = matches - Math.abs(i + 1 - r.start) / Math.max(1, lines.length);
    if (rank > score) {
      best = i;
      score = rank;
    }
  }
  n.stale = a.stale = best < 0;
  r.start = best < 0 ? Math.max(1, Math.min(lines.length, r.start)) : best + 1;
  r.end = best < 0 ? r.start : r.start + a.lines.length - 1;
}
/** Moves the anchor to the code an applied suggestion wrote, or to a neighbor line after a deletion. */
export function replaceAnchor(n: Note, proposedCode: string) {
  const r = n.lineRange;
  if (!r || !n.anchor) return;
  let { lines, before, after } = n.anchor;
  if (proposedCode) {
    // Core treats one final line break as the end of the proposal, not as an empty line.
    lines = linesOf(proposedCode.replace(/\r?\n$/, ''));
  } else if (before.length) {
    lines = before.slice(-1);
    before = before.slice(0, -1);
    r.start = Math.max(1, r.start - 1);
  } else {
    lines = [after[0] ?? ''];
    after = after.slice(1);
  }
  n.anchor = { lines, before, after, stale: false };
  r.end = r.start + lines.length - 1;
}
export function fence(text: string, language = '') {
  let size = 3;
  for (const m of text.matchAll(/`+/g)) size = Math.max(size, m[0].length + 1);
  const ticks = '`'.repeat(size);
  return ticks + language + '\n' + text + '\n' + ticks;
}
export function exportNote(n: Note, present: boolean, finish: boolean): ReviewComment {
  const { anchor, stale, outcome, ...comment } = n;
  void outcome;
  if (!finish || !stale) return comment;
  return {
    ...comment,
    filePath: present ? n.filePath : REVIEW_LEVEL_FILE_PATH,
    lineRange: null,
    suggestion: null,
    body: [!present ? n.filePath : '', anchor ? fence(anchor.lines.join('\n')) : '', n.body]
      .filter(Boolean)
      .join('\n\n'),
  };
}
export class CommentModel {
  notes: Note[] = [];
  constructor(public changed: () => void) {}
  add(
    body: string,
    category: string,
    filePath = '',
    lineRange: LineRange | null = null,
    anchor?: Anchor,
  ) {
    const note: Note = {
      id: randomUUID(),
      filePath,
      lineRange,
      body,
      category,
      suggestion: null,
      anchor,
    };
    this.notes.push(note);
    this.changed();
    return note;
  }
  state(source: DiffSource, files: DiffFile[], viewed: string[], finish: boolean): ReviewState {
    const paths = new Map(files.map((f) => [pathOf(f), f.changeType]));
    const comments = this.notes.map((n) => exportNote(n, paths.has(n.filePath), finish));
    for (const c of comments)
      if (c.filePath && !paths.has(c.filePath)) paths.set(c.filePath, 'modified');
    return {
      timestamp: new Date().toISOString(),
      source,
      reviewLevelComments: comments.filter((c) => !c.filePath),
      files: [...paths].map(([path, changeType]) => ({
        path,
        changeType,
        viewed: viewed.includes(path),
        comments: comments.filter((c) => c.filePath === path),
      })),
    };
  }
}

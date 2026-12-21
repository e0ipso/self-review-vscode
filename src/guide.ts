import {
  classifyGuideSource,
  GuideModeError,
  loadGuideDocument,
  partitionGuideChapters,
  reconcileGuide,
} from '@self-review/core';
import type { GuideChapter, GuideChapterNote, GuideChapterSlice, GuideSource } from '@self-review/core';
import type { DiffFile, DiffHunk, DiffLine, GuideSide, ReviewGuide } from '@self-review/types';
import { pathOf } from './model';

/** A guide source this extension can load: a pinned commit pair, or staged or working-tree changes. */
export type LocalGuideSource = Extract<GuideSource, { kind: 'local-committed' | 'local-uncommitted' }>;

/**
 * Reads and validates a v2 guide within core's size budget, without running git.
 * Refuses a guide that pins a remote snapshot or that is also the review output file.
 */
export async function readGuide(path: string, outputPath: string) {
  let guide: ReviewGuide;
  try {
    guide = await loadGuideDocument(path, { outputPath });
  } catch (e) {
    if (e instanceof GuideModeError && e.code === 'guide-is-output')
      throw Error(
        `Refusing guide ${path}: it is also the review output file. Set another output-file in the Self Review configuration.`,
      );
    throw e;
  }
  const source = classifyGuideSource(guide, path);
  if (source.kind === 'remote')
    throw Error(
      `Refusing guide ${path}: it pins a PR/MR snapshot. Self Review for VS Code opens guides for local changes only.`,
    );
  return { guide, source };
}

/** A line that opens a fence: up to three spaces, then three or more backticks or tildes. */
const FENCE = /^( {0,3})(`{3,}|~{3,})/;
/** Outside code: a backslash escape, a backtick run, an image, raw HTML, math or a `:::` container. */
const INLINE = /\\[!-/:-@[-`{-~]|`+|!\[|[<$]|:{3,}/g;

/** The longest run of `char` in `lines`. */
function longestRun(lines: string[], char: string) {
  let longest = 0;
  for (const line of lines)
    for (const [run] of line.matchAll(char === '`' ? /`+/g : /~+/g))
      longest = Math.max(longest, run.length);
  return longest;
}

/**
 * Escapes images, raw HTML, math, containers and unpaired backticks in one line
 * outside fenced code. Inline code that pairs within the line stays as written,
 * unless it holds a `|`: a table splits its cells there, even inside backticks.
 */
function inertLine(line: string) {
  // Backtick runs by length. Pairing only moves forward, so each list is read once.
  const runs = new Map<number, { starts: number[]; next: number }>();
  for (const { 0: run, index } of line.matchAll(/`+/g)) {
    const entry = runs.get(run.length) ?? { starts: [], next: 0 };
    entry.starts.push(index);
    runs.set(run.length, entry);
  }
  /** The start of the first run of exactly `length` backticks at or after `from`, or -1. */
  const closing = (length: number, from: number) => {
    const entry = runs.get(length);
    if (!entry) return -1;
    while (entry.starts[entry.next] < from) entry.next++;
    return entry.starts[entry.next] ?? -1;
  };
  const tokens = new RegExp(INLINE);
  let out = '',
    last = 0;
  for (let match; (match = tokens.exec(line)); last = tokens.lastIndex) {
    let [token] = match;
    if (token[0] === '`') {
      const end = closing(token.length, match.index + token.length);
      const code = end < 0 ? '|' : line.slice(match.index, end + token.length);
      if (code.includes('|')) token = '\\`'.repeat(token.length);
      else tokens.lastIndex = match.index + (token = code).length;
    } else if (token[0] !== '\\') token = '\\' + token;
    out += line.slice(last, match.index) + token;
  }
  return out + line.slice(last);
}

/**
 * Makes untrusted Markdown load nothing in the Markdown preview, whose default
 * security still loads HTTPS images. Outside code it escapes images (`![`), raw
 * HTML (`<`), math (`$`) and `:::` containers. Fenced and inline code keep their
 * text. A fence loses its info string, so that no preview plugin, such as the
 * built-in Mermaid support, renders it: diagrams stay readable as source.
 *
 * The preview must find code exactly where this function leaves it. So each fenced
 * block is written again at column 0, after a blank line, with a fence that none of
 * its lines can close, and backticks that do not pair are escaped. Front matter,
 * math blocks and containers, which could end inside such a block, cannot start.
 */
export function inertMarkdown(text: string) {
  const lines = text.split(/\r\n|\r|\n/);
  const out: string[] = [];
  for (let i = 0; i < lines.length;) {
    const open = FENCE.exec(lines[i++]);
    if (!open) {
      out.push(inertLine(lines[i - 1]));
      continue;
    }
    const [, indent, fence] = open;
    const closer = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}[ \t]*$`);
    // The opening fence's indentation comes off each line, as the preview does.
    const strip = new RegExp(`^ {0,${indent.length}}`);
    const body: string[] = [];
    while (i < lines.length && !closer.test(lines[i])) body.push(lines[i++].replace(strip, ''));
    i++;
    const mark = fence[0].repeat(Math.max(fence.length, longestRun(body, fence[0]) + 1));
    if (out.length && out[out.length - 1].trim()) out.push('');
    out.push(mark, ...body, mark);
  }
  if (out[0].startsWith('---')) out[0] = '\\' + out[0];
  return out.join('\n');
}

/** One step of the reading order. Slice stops index into `GuideSession.chapters`. */
export type GuideStop = { kind: 'overview' } | { kind: 'slice'; chapter: number; slice: number };

export interface GuideProgress {
  done: number;
  total: number;
}

export interface GuideSessionInit {
  /** Absolute path of the guide file. */
  path: string;
  /** Parsed and validated by core. Its text is untrusted; it is stored, never interpreted. */
  guide: ReviewGuide;
  source: LocalGuideSource;
  /** The loaded diff. */
  files: DiffFile[];
}

function sameStop(a: GuideStop, b: GuideStop) {
  return a.kind === 'overview'
    ? b.kind === 'overview'
    : b.kind === 'slice' && a.chapter === b.chapter && a.slice === b.slice;
}

/** True when `hunk` shows 1-based `line` on `side`. */
function shows(hunk: DiffHunk, side: 'old' | 'new', line: number) {
  const [start, count] =
    side === 'old' ? [hunk.oldStart, hunk.oldLines] : [hunk.newStart, hunk.newLines];
  return start <= line && line < start + count;
}

function checkable(notes: readonly GuideChapterNote[]) {
  return notes.filter((note) => note.check !== undefined).map((note) => note.id);
}

/**
 * Core's chapters, with groups numbered by their place in the guide. reconcileGuide
 * drops groups without a file in the diff, and core numbers chapters and note IDs
 * (`${groupIndex}:…`) by the groups left. Without this, a refresh that drops an earlier
 * group would give the notes after it new IDs and lose their checks.
 */
function guideChapters(guide: ReviewGuide, files: DiffFile[]): GuideChapter[] {
  const paths = files.map(pathOf);
  const kept = guide.groups.flatMap((group, i) =>
    reconcileGuide({ groups: [group] }, paths).some((g) => !g.implicit) ? [i] : [],
  );
  const place = (index?: number) => (index === undefined ? undefined : kept[index]);
  return partitionGuideChapters(files, reconcileGuide(guide, paths)).map((chapter) => ({
    ...chapter,
    groupIndex: chapter.implicit ? chapter.groupIndex : place(chapter.groupIndex),
    slices: chapter.slices.map((slice) => ({
      ...slice,
      notes: slice.notes.map((note) => ({
        ...note,
        id: note.id.replace(/^\d+/, (index) => String(place(Number(index)))),
      })),
    })),
  }));
}

/** Names each slice of `chapter` by its guide group, path, description and repeat. */
function sliceKeys(chapter: GuideChapter) {
  const seen = new Map<string, number>();
  return chapter.slices.map((slice) => {
    const name = JSON.stringify([
      chapter.implicit ? null : chapter.groupIndex,
      pathOf(slice.file),
      slice.description,
    ]);
    const repeat = seen.get(name) ?? 0;
    seen.set(name, repeat + 1);
    return name + '#' + repeat;
  });
}

/** A 1-based line on one side of a diff. The old side is the left editor, the new side the right. */
export interface GuideLine {
  side: GuideSide;
  line: number;
}
/** Guide notes that one editor line hosts, in guide order. */
export interface GuideNoteGroup extends GuideLine {
  notes: GuideChapterNote[];
}
/** Where a slice shows in the full-file diff. Lines are 1-based. */
export interface SliceLayout {
  /** The lines each owned hunk shows on each side, inclusive, in diff order. */
  ranges: { side: GuideSide; start: number; end: number }[];
  /** Where the slice opens: its first owned hunk, on the new side unless the file was deleted. */
  first?: GuideLine;
  /** Notes by the line that hosts them. A slice without hunks hosts none; the tree lists them. */
  notes: GuideNoteGroup[];
}

const numberOn = (row: DiffLine, side: GuideSide) =>
  side === 'old' ? row.oldLineNumber : row.newLineNumber;
const other = (side: GuideSide): GuideSide => (side === 'old' ? 'new' : 'old');

/**
 * Maps a slice to editor lines. Core anchors a note to a diff row that shows
 * its line on its side, so that line is the editor line. A note core could not
 * anchor goes to the first line of the first owned hunk, on its side if that
 * line exists there.
 */
export function layoutSlice({ file, parts, notes }: GuideChapterSlice): SliceLayout {
  const rows = parts.map(({ hunkIndex, start, end }) => file.hunks[hunkIndex].lines.slice(start, end));
  const ranges = rows.flatMap((part) =>
    (['old', 'new'] as const).flatMap((side) => {
      const lines = part.flatMap((row) => numberOn(row, side) ?? []);
      return lines.length ? [{ side, start: lines[0], end: lines[lines.length - 1] }] : [];
    }),
  );
  const head = rows[0] ?? [];
  const top = head[0];
  if (!top) return { ranges, notes: [] };
  const firstOn = (side: GuideSide) => head.map((row) => numberOn(row, side)).find((n) => n !== null);
  // The right editor shows in both diff layouts; it scrolls the left one with it.
  // A hunk that only deletes lines opens at the new line before the deletion.
  const first: GuideLine =
    file.changeType === 'deleted'
      ? { side: 'old', line: firstOn('old') ?? 1 }
      : { side: 'new', line: firstOn('new') ?? Math.max(file.hunks[parts[0].hunkIndex].newStart, 1) };
  const groups = new Map<string, GuideNoteGroup>();
  for (const note of notes) {
    const side = !note.fallbackToTop || numberOn(top, note.side) !== null ? note.side : other(note.side);
    const line = note.fallbackToTop ? numberOn(top, side)! : note.line;
    const key = side + ':' + line;
    const group = groups.get(key) ?? { side, line, notes: [] };
    group.notes.push(note);
    groups.set(key, group);
  }
  return { ranges, first, notes: [...groups.values()] };
}

/**
 * The transient state of one guided review: chapters from core's shared
 * partition, the reading order, and check state. Nothing here is persisted.
 */
export class GuideSession {
  readonly path: string;
  readonly guide: ReviewGuide;
  readonly source: LocalGuideSource;
  chapters: readonly GuideChapter[] = [];
  stops: readonly GuideStop[] = [];
  /** The stop the reviewer opened last. Next and previous step from it. */
  current?: GuideStop;
  /** A name for each stop that survives rebuilds; see `keyOf`. */
  private keys: string[] = [];
  private checkableIds = new Set<string>();
  private checked = new Set<string>();
  private listeners = new Set<() => void>();

  constructor(init: GuideSessionInit) {
    this.path = init.path;
    this.guide = init.guide;
    this.source = init.source;
    this.partition(init.files);
  }

  /**
   * Recomputes chapters for a reloaded diff. Keeps the checks whose notes, and the
   * current stop whose slice, still exist.
   */
  rebuild(files: DiffFile[]) {
    const current = this.current && this.keyOf(this.current);
    this.partition(files);
    for (const id of this.checked) if (!this.checkableIds.has(id)) this.checked.delete(id);
    this.current = current === undefined ? undefined : this.find(current);
    this.fire();
  }

  /** Clears all state and listeners. */
  end() {
    this.chapters = [];
    this.stops = [];
    this.keys = [];
    this.current = undefined;
    this.checkableIds.clear();
    this.checked.clear();
    this.fire();
    this.listeners.clear();
  }

  /** Registers a listener for check and chapter changes. Returns a function that removes it. */
  onDidChange(listener: () => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  slice(stop: GuideStop): GuideChapterSlice | undefined {
    return stop.kind === 'slice' ? this.chapters[stop.chapter]?.slices[stop.slice] : undefined;
  }

  /** Position of `stop` in the reading order, or -1. */
  indexOf(stop: GuideStop) {
    return this.stops.findIndex((s) => sameStop(s, stop));
  }

  /**
   * Names `stop` so that it can be found after a rebuild moves it: the overview, or
   * a slice by its guide group (or the implicit chapter), path, description and repeat.
   * Undefined for a stop outside the reading order.
   */
  keyOf(stop: GuideStop): string | undefined {
    return this.keys[this.indexOf(stop)];
  }

  /** The stop that `key` names in the current reading order, if its slice still exists. */
  find(key: string): GuideStop | undefined {
    const index = this.keys.indexOf(key);
    return index < 0 ? undefined : this.stops[index];
  }

  next(stop: GuideStop): GuideStop | undefined {
    const index = this.indexOf(stop);
    return index < 0 ? undefined : this.stops[index + 1];
  }

  previous(stop: GuideStop): GuideStop | undefined {
    const index = this.indexOf(stop);
    return index < 1 ? undefined : this.stops[index - 1];
  }

  /** Makes `stop` the current stop. Returns false and changes nothing for a stop outside the reading order. */
  visit(stop: GuideStop) {
    const index = this.indexOf(stop);
    if (index < 0) return false;
    this.current = this.stops[index];
    return true;
  }

  /** The stop after (1) or before (-1) the current one, or the first stop when none is current. */
  step(direction: 1 | -1): GuideStop | undefined {
    return this.current
      ? direction > 0
        ? this.next(this.current)
        : this.previous(this.current)
      : this.stops[0];
  }

  /**
   * The slice stop that holds feedback on `path`: the first slice showing `line`
   * on its side, else the first slice of the file. Undefined when no slice shows the file.
   */
  stopFor(path: string, line?: { side: 'old' | 'new'; start: number }): GuideStop | undefined {
    const stops = this.stops.filter((stop): stop is Extract<GuideStop, { kind: 'slice' }> => {
      const file = this.slice(stop)?.file;
      return !!file && pathOf(file) === path;
    });
    const owner =
      line &&
      stops.find((stop) => {
        const slice = this.slice(stop)!;
        return slice.hunkIndexes.some((i) => shows(slice.file.hunks[i], line.side, line.start));
      });
    return owner ?? stops[0];
  }

  isCheckable(id: string) {
    return this.checkableIds.has(id);
  }

  isChecked(id: string) {
    return this.checked.has(id);
  }

  /** Flips a check. Returns false and changes nothing when the note has no `<check>`. */
  toggle(id: string) {
    if (!this.checkableIds.has(id)) return false;
    if (!this.checked.delete(id)) this.checked.add(id);
    this.fire();
    return true;
  }

  /** Progress of one slice stop, one chapter (by index), or the whole guide (no scope or the overview). */
  progress(scope?: GuideStop | number): GuideProgress {
    const ids =
      typeof scope === 'number'
        ? (this.chapters[scope]?.slices ?? []).flatMap((s) => checkable(s.notes))
        : scope?.kind === 'slice'
          ? checkable(this.slice(scope)?.notes ?? [])
          : [...this.checkableIds];
    return { done: ids.filter((id) => this.checked.has(id)).length, total: ids.length };
  }

  private partition(files: DiffFile[]) {
    this.chapters = guideChapters(this.guide, files);
    const overview = this.guide.overview === undefined ? [] : [{ kind: 'overview' as const }];
    this.stops = [
      ...overview,
      ...this.chapters.flatMap((chapter, c) =>
        chapter.slices.map((_, i) => ({ kind: 'slice' as const, chapter: c, slice: i })),
      ),
    ];
    this.keys = [...overview.map(() => 'overview'), ...this.chapters.flatMap(sliceKeys)];
    this.checkableIds = new Set(
      this.chapters.flatMap((c) => c.slices.flatMap((s) => checkable(s.notes))),
    );
  }

  private fire() {
    for (const listener of [...this.listeners]) listener();
  }
}

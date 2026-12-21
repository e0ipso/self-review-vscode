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
  private checkableIds = new Set<string>();
  private checked = new Set<string>();
  private listeners = new Set<() => void>();

  constructor(init: GuideSessionInit) {
    this.path = init.path;
    this.guide = init.guide;
    this.source = init.source;
    this.partition(init.files);
  }

  /** Recomputes chapters for a reloaded diff. Keeps checks whose notes still exist. */
  rebuild(files: DiffFile[]) {
    this.partition(files);
    for (const id of this.checked) if (!this.checkableIds.has(id)) this.checked.delete(id);
    if (this.current && this.indexOf(this.current) < 0) this.current = undefined;
    this.fire();
  }

  /** Clears all state and listeners. */
  end() {
    this.chapters = [];
    this.stops = [];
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
    const groups = reconcileGuide(this.guide, files.map(pathOf));
    this.chapters = partitionGuideChapters(files, groups);
    const slices = this.chapters.flatMap((chapter, c) =>
      chapter.slices.map((s, i) => ({ kind: 'slice' as const, chapter: c, slice: i, notes: s.notes })),
    );
    this.stops = [
      ...(this.guide.overview === undefined ? [] : [{ kind: 'overview' as const }]),
      ...slices.map(({ kind, chapter, slice }) => ({ kind, chapter, slice })),
    ];
    this.checkableIds = new Set(slices.flatMap((s) => checkable(s.notes)));
  }

  private fire() {
    for (const listener of [...this.listeners]) listener();
  }
}

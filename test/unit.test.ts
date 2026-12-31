import { it, expect, afterEach, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import * as core from '@self-review/core';
import { capture, exportNote, linesOf, mapLine, Note, replaceAnchor, shift, verify } from '../src/model';
import { gitRef, gitlensRef, sourceFor, resolveSource, load } from '../src/source';
import { Review } from '../src/review';
import { GuideSession, inertMarkdown, layoutSlice, readGuide } from '../src/guide';
import type { GuideStop } from '../src/guide';
import type { DiffFile, ReviewGuide } from '@self-review/types';

const dirs: string[] = [];
function temp() {
  const dir = mkdtempSync(join(tmpdir(), 'review-'));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function fixture() {
  const root = temp(),
    storage = temp();
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
  const write = (text: string, file = 'price.ts') => writeFileSync(join(root, file), text);
  git('init', '-q');
  write('one\ntwo\n');
  git('add', '.');
  git('commit', '-qm', 'Initial');
  const first = git('rev-parse', 'HEAD');
  write('one\nthree\n');
  git('commit', '-qam', 'Update');
  write('one\nfour\n');
  const review = (warn?: (message: string) => void) =>
    new Review(
      root,
      storage,
      () => {},
      (e) => {
        throw e;
      },
      undefined,
      warn,
    );
  return { root, git, write, first, review };
}
it('recognizes supported native diff pairs and ignores malformed queries', () => {
  expect(gitRef('bad')).toBeUndefined();
  expect(gitRef('{"path":"p","ref":"--output=x"}')).toBeUndefined();
  expect(sourceFor('~', undefined, true)).toBe('index');
  expect(sourceFor('~', undefined, false)).toBe('HEAD');
  expect(sourceFor('HEAD', '', true)).toBe('HEAD');
  expect(sourceFor('deadbee', 'HEAD', false)).toBe('deadbee');
});
it('parses GitLens URIs defensively and pins branch refs', async () => {
  const hex = (x: unknown) => Buffer.from(JSON.stringify(x), 'utf8').toString('hex');
  const uri = (x: unknown, path = '/repo/a.ts', scheme = 'gitlens') => ({
    scheme,
    authority: typeof x === 'string' ? x : hex(x),
    path,
  });
  const at = (ref: unknown, extra = {}) => gitlensRef(uri({ ref, repoPath: '/repo', ...extra }));
  const sha = 'a'.repeat(40),
    zero = '0'.repeat(40);
  expect(at(sha)).toEqual({ path: '/repo/a.ts', ref: sha });
  expect(at(sha, { uncPath: '//server/share' })).toEqual({
    path: '//server/share/repo/a.ts',
    ref: sha,
  });
  expect(at(zero + '-')).toEqual({ path: '/repo/a.ts', empty: true });
  expect(at(zero + ':')).toEqual({ path: '/repo/a.ts', ref: '' });
  expect(at(zero)).toEqual({ path: '/repo/a.ts', worktree: true });
  for (const bad of [
    uri('zz'),
    uri('abc'),
    uri(Buffer.from('{bad', 'utf8').toString('hex')),
    // Malformed UTF-8 must not decode to a different ref.
    uri(
      Buffer.concat([
        Buffer.from('{"ref":"ma'),
        Buffer.from([0x80]),
        Buffer.from('in","repoPath":"/repo"}'),
      ]).toString('hex'),
    ),
    uri({ ref: sha, repoPath: '/repo' }, '/repo/a.ts', 'git'),
  ])
    expect(gitlensRef(bad)).toBeUndefined();
  for (const ref of [1, null, '-x', 'a..b', 'a b', 'HEAD@{1}', 'a:b']) expect(at(ref)).toBeUndefined();
  expect(at(sha, { submoduleSha: sha })).toBeUndefined();
  expect(at(sha, { uncPath: 1 })).toBeUndefined();
  const { root, git } = fixture();
  git('checkout', '-qB', 'main');
  const branch = at('main');
  expect(branch).toEqual({ path: '/repo/a.ts', ref: 'main' });
  const base = branch && 'ref' in branch ? branch.ref : '';
  expect(await resolveSource(root, base)).toEqual({ base: git('rev-parse', 'HEAD') });
});
it('pins both revisions through draft restore, export and resume independently of HEAD', async () => {
  const { root, git, first, review } = fixture();
  const second = git('rev-parse', 'HEAD');
  git('tag', 'v0.2.1', first);
  git('branch', 'topic', second);
  git('commit', '-qam', 'Third');
  const r = review();
  await r.start(undefined, 'v0.2.1', 'topic');
  r.model.add('Check', 'task', 'price.ts', { side: 'new', start: 2, end: 2 });
  await r.flush();
  git('branch', '-f', 'topic', 'HEAD');
  const draft = review();
  await draft.start(r.draft.xml);
  expect(draft.right).toBe(second);
  const output = await draft.publish();
  expect(core.parseReviewXml(output).gitDiffArgs).toBe(first + ' ' + second);
  const resumed = review();
  await resumed.start(output);
  expect((await resumed.content(resumed.files[0], 'new'))[1]).toBe('three');
  expect(resumed.model.notes[0].stale).toBe(false);
  await resumed.end();
  await r.end();
  await expect(resolveSource(root, '--output=x', second)).rejects.toThrow();
});
it('loads the index, ignored paths, added files and the old side through core', async () => {
  const { root, git, write } = fixture();
  git('add', 'price.ts');
  write('new\n', 'feature.ts');
  write('ignore: ["hidden.ts"]', '.self-review.yaml');
  write('hidden', 'hidden.ts');
  expect((await load(root, 'index', new Set())).files).toHaveLength(0);
  const result = await load(root, 'HEAD', new Set(['feature.ts', 'hidden.ts']));
  expect(result.files.map((f) => f.newPath)).toEqual(['price.ts', 'feature.ts']);
  expect(result.files[1].isUntracked).toBe(true);
});
function anchored(): Note {
  const lineRange = { start: 2, end: 2, side: 'new' as const };
  return {
    lineRange,
    id: 'a',
    category: 'task',
    body: 'Change',
    filePath: 'a',
    suggestion: null,
    anchor: capture(['one', 'two', 'three'], lineRange),
  };
}
it('tracks edits above and inside a range, then recovers moved text', () => {
  const n = anchored(),
    r = n.lineRange!;
  shift(r, 1, 1, 2);
  expect(r.start).toBe(4);
  shift(r, 4, 4, 1);
  expect(r.end).toBe(5);
  shift(r, 1, 3, 0);
  expect(r.start).toBe(2);
  verify(n, ['one', 'three', 'two']);
  expect(r.start).toBe(3);
  expect(n.stale).toBe(false);
  expect(mapLine(['two'], ['one', 'two'], 1)).toBe(2);
});
it('quotes missing indexed lines and preserves the draft on conversion', () => {
  const n = anchored();
  verify(n, ['one', 'three']);
  expect(n.stale).toBe(true);
  expect(exportNote(n, true, true)).toMatchObject({ lineRange: null, filePath: 'a' });
  expect(exportNote(n, false, true)).toMatchObject({
    filePath: '',
    body: 'a\n\n```\ntwo\n```\n\nChange',
  });
  expect(n.body).toBe('Change');
});
it('round trips stale flags, replies, review notes and assets through storage', async () => {
  const { review, root, write } = fixture(),
    r = review();
  await r.start();
  const n = r.model.add(
    'Change',
    'bug',
    'price.ts',
    { side: 'new', start: 2, end: 2 },
    capture(['one', 'four'], { side: 'new', start: 2, end: 2 }),
  );
  n.replies = [{ id: 'reply', body: 'Agreed' }];
  r.model.add('Summary', 'task').attachments = [
    { fileName: 'a.png', mediaType: 'image/png', id: 'image', data: Uint8Array.from([1, 2, 3]).buffer },
  ];
  write('one\nthree\n');
  await r.reload();
  await r.flush();
  expect(existsSync(join(root, 'review.xml'))).toBe(false);
  const b = review();
  await b.start(r.draft.xml);
  expect(b.model.notes.find((n) => n.filePath)?.stale).toBe(true);
  const output = await b.publish();
  const parsed = core.parseReviewXml(output);
  expect(parsed.reviewLevelComments).toHaveLength(2);
  const image = parsed.reviewLevelComments.find((n) => n.attachments?.length)!.attachments![0];
  expect([...readFileSync(join(root, image.fileName))]).toEqual([1, 2, 3]);
  expect(parsed.reviewLevelComments.some((n) => n.replies?.[0].body === 'Agreed')).toBe(true);
  expect(b.draft.exists).toBe(false);
});
it('applies a matching suggestion through the reviewed session', async () => {
  const { root, review } = fixture(),
    r = review();
  await r.start();
  const result = await core.applySuggestionForSessionAsync(r.session, {
    filePath: 'price.ts',
    lineRange: { side: 'new', start: 2, end: 2 },
    suggestion: { originalCode: 'four', proposedCode: 'five' },
  });
  expect(result.status).toBe('applied');
  expect(readFileSync(join(root, 'price.ts'), 'utf8')).toContain('five');
  await r.end();
});
it.each([
  ['a replacement', 'five', 2, 2, 'one\nfive\nlast\n'],
  ['more lines than it replaces', 'five\nsix\n', 2, 3, 'one\nfive\nsix\nlast\n'],
  ['a deletion', '', 1, 1, 'one\nlast\n'],
])('keeps an applied comment anchored to %s', async (_, proposedCode, start, end, expected) => {
  const { root, write, review } = fixture(),
    r = review();
  write('one\nfour\nlast\n');
  await r.start();
  const n = r.model.add('Change', 'bug', 'price.ts', { side: 'new', start: 2, end: 2 });
  n.suggestion = { originalCode: 'four', proposedCode };
  await r.reload();
  const result = await core.applySuggestionForSessionAsync(r.session, {
    filePath: n.filePath,
    lineRange: n.lineRange,
    suggestion: n.suggestion,
  });
  expect(result.status).toBe('applied');
  replaceAnchor(n, proposedCode);
  await r.reload();
  expect(readFileSync(join(root, 'price.ts'), 'utf8')).toBe(expected);
  expect(n.stale).toBe(false);
  expect(n.lineRange).toEqual({ side: 'new', start, end });
  write('changed\n');
  await r.reload();
  expect(n.stale).toBe(true);
  await r.end();
});
it.each([
  ['the first line', 'one\ntwo', 'two'],
  ['the only line', 'one\n', ''],
  ['CRLF text', 'one\r\ntwo\r\n', 'three\r\ntwo\r\n', 'three\r\n'],
])('reanchors after replacing %s', (_, from, to, proposed = '') => {
  const n = anchored();
  n.lineRange = { side: 'new', start: 1, end: 1 };
  n.anchor = capture(linesOf(from), n.lineRange);
  replaceAnchor(n, proposed);
  verify(n, linesOf(to));
  expect(n.stale).toBe(false);
  expect(n.lineRange).toEqual({ side: 'new', start: 1, end: 1 });
});

it('retains the active review and draft after a failed Finish', async () => {
  const { root, review } = fixture();
  const r = review();
  await r.start();
  r.model.add('Keep this comment', 'task');
  await r.flush();
  const { mkdirSync } = await import('node:fs');
  mkdirSync(join(root, 'review.xml'));
  await expect(r.publish()).rejects.toThrow();
  expect(r.base).toBe('HEAD');
  expect(r.draft.exists).toBe(true);
  expect(r.model.notes[0].body).toBe('Keep this comment');
  await r.end();
  expect(r.draft.exists).toBe(false);
});
it('loads the staged snapshot separately from the working tree', async () => {
  const { root, git, write, review } = fixture();
  git('add', 'price.ts');
  write('one\nfive\n');
  const staged = await load(root, 'HEAD', new Set(), undefined, '');
  expect(staged.files[0].hunks[0].lines.some((l) => l.content === 'four')).toBe(true);
  const r = review();
  await r.start(undefined, 'HEAD', '');
  expect((await r.content(r.files[0], 'new'))[1]).toBe('four');
  expect(r.state().source).toMatchObject({ gitDiffArgs: '--cached' });
  await r.end();
  await r.start(undefined, 'index');
  expect((await r.content(r.files[0], 'old'))[1]).toBe('four');
  expect((await r.content(r.files[0], 'new'))[1]).toBe('five');
  await r.end();
});
it('restores an imported suggestion, severity and confidence without authoring new ones', async () => {
  const { root, review } = fixture();
  const a = review();
  await a.start();
  const n = a.model.add('Replace the number', 'bug', 'price.ts', { side: 'new', start: 2, end: 2 });
  n.suggestion = { originalCode: 'four', proposedCode: 'five' };
  n.severity = 'minor';
  n.confidence = 'high';
  const xml = await a.publish();
  const b = review();
  await b.start(xml);
  expect(b.model.notes[0]).toMatchObject({
    severity: 'minor',
    confidence: 'high',
    suggestion: n.suggestion,
    stale: false,
  });
  expect(b.root).toBe(root);
  await b.end();
});

it('reports a saved review even when the clipboard is unavailable', async () => {
  const showWarningMessage = vi.fn();
  vi.doMock('vscode', () => ({
    window: { showWarningMessage },
    env: { clipboard: { writeText: vi.fn().mockRejectedValue(Error('Unavailable')) } },
  }));
  try {
    const { copyApplyPrompt } = await import('../src/commands');
    await copyApplyPrompt('/tmp/review.xml', [], true);
    expect(showWarningMessage).toHaveBeenCalledWith(
      'Could not copy the apply prompt to the clipboard. Review saved to /tmp/review.xml.',
    );
  } finally {
    vi.doUnmock('vscode');
  }
});

it('makes apply prompt paths relative to the deepest repository that contains them', async () => {
  vi.resetModules();
  vi.doMock('vscode', () => ({}));
  try {
    const { promptPath } = await import('../src/commands');
    expect(promptPath('/repo/out/review.xml', ['/repo'])).toBe('out/review.xml');
    expect(promptPath('/repo/sub/review.xml', ['/repo', '/repo/sub'])).toBe('review.xml');
    expect(promptPath('/other/review.xml', ['/repo'])).toBe('/other/review.xml');
    expect(promptPath('/repo2/review.xml', ['/repo'])).toBe('/repo2/review.xml');
    expect(promptPath('/repo/..review.xml', ['/repo'])).toBe('..review.xml');
    expect(promptPath('/repo', ['/repo'])).toBe('/repo');
  } finally {
    vi.doUnmock('vscode');
  }
});

function guideFile(path: string, ...lines: number[]): DiffFile {
  return {
    oldPath: path,
    newPath: path,
    changeType: 'modified',
    isBinary: false,
    hunks: lines.map((line) => ({
      header: `@@ -${line},0 +${line},1 @@`,
      oldStart: line,
      oldLines: 0,
      newStart: line,
      newLines: 1,
      lines: [{ type: 'addition', oldLineNumber: null, newLineNumber: line, content: `l${line}` }],
    })),
  };
}
const committed = { kind: 'local-committed', baseSha: 'a'.repeat(40), headSha: 'b'.repeat(40) } as const;

it('orders guide stops and keeps checks by note occurrence across rebuilds', () => {
  const note = (text: string, check?: string) => ({ line: 10, side: 'new' as const, text, check });
  const guide: ReviewGuide = {
    overview: '# Why',
    groups: [
      {
        name: 'Core',
        rationale: 'Start here',
        slices: [
          {
            path: 'a.ts',
            description: 'First change',
            newLines: { start: 1, end: 20 },
            notes: [note('One', 'Is one right?'), note('Two', 'Is two right?'), note('Plain')],
          },
        ],
      },
      { name: 'Later', rationale: 'Then', slices: [{ path: 'a.ts', description: 'Rest', notes: [] }] },
    ],
  };
  const init = { path: '/repo/review.guide.xml', guide, source: committed };
  const session = new GuideSession({
    ...init,
    files: [guideFile('a.ts', 10, 50), guideFile('b.ts', 3)],
  });
  const changes = vi.fn();
  session.onDidChange(changes);

  // Overview first, a.ts in two chapters, unclaimed b.ts last.
  expect(session.stops).toEqual([
    { kind: 'overview' },
    { kind: 'slice', chapter: 0, slice: 0 },
    { kind: 'slice', chapter: 1, slice: 0 },
    { kind: 'slice', chapter: 2, slice: 0 },
  ]);
  expect(session.chapters.map((c) => [c.name, c.implicit])).toEqual([
    ['Core', false],
    ['Later', false],
    ['Everything else', true],
  ]);
  const [overview, first, repeat, rest] = session.stops;
  expect(session.slice(first)?.hunkIndexes).toEqual([0]);
  expect(session.slice(repeat)?.hunkIndexes).toEqual([1]);
  expect(session.slice(rest)?.file.newPath).toBe('b.ts');
  expect(session.indexOf({ kind: 'slice', chapter: 1, slice: 0 })).toBe(2);
  expect(session.next(first)).toEqual(repeat);
  expect(session.previous(repeat)).toEqual(first);
  expect(session.previous(overview)).toBeUndefined();
  expect(session.next(rest)).toBeUndefined();

  // Two checkable notes on one line are independent; a note without <check> is not checkable.
  const [one, two, plain] = session.slice(first)!.notes;
  expect([one.id, two.id, plain.id]).toEqual(['0:a.ts:new:10', '0:a.ts:new:10#1', '0:a.ts:new:10#2']);
  expect(session.toggle(one.id)).toBe(true);
  expect(session.isChecked(one.id)).toBe(true);
  expect(session.isChecked(two.id)).toBe(false);
  expect(session.toggle(plain.id)).toBe(false);
  expect(changes).toHaveBeenCalledTimes(1);
  expect(session.progress(first)).toEqual({ done: 1, total: 2 });
  expect(session.progress(0)).toEqual({ done: 1, total: 2 });
  expect(session.progress(rest)).toEqual({ done: 0, total: 0 });
  expect(session.progress()).toEqual({ done: 1, total: 2 });

  // A refresh keeps surviving checks and drops checks whose notes are gone.
  session.toggle(two.id);
  session.rebuild([guideFile('a.ts', 10)]);
  expect(session.stops).toEqual([{ kind: 'overview' }, { kind: 'slice', chapter: 0, slice: 0 }]);
  expect(session.isChecked(one.id)).toBe(true);
  expect(session.isChecked(two.id)).toBe(true);
  session.rebuild([guideFile('c.ts', 1)]);
  expect(session.isChecked(one.id)).toBe(false);
  expect(session.chapters.map((c) => c.name)).toEqual(['Everything else']);

  // Without an overview the first stop is the first slice.
  const plainGuide = new GuideSession({
    ...init,
    guide: { groups: guide.groups },
    files: [guideFile('a.ts', 10)],
  });
  expect(plainGuide.stops[0]).toEqual({ kind: 'slice', chapter: 0, slice: 0 });

  session.rebuild([guideFile('a.ts', 10)]);
  session.toggle(one.id);
  session.end();
  expect(session.stops).toEqual([]);
  expect(session.isChecked(one.id)).toBe(false);
});

it('tracks the current guide stop and steps through the reading order', () => {
  const guide: ReviewGuide = {
    overview: 'Read me first',
    groups: [
      {
        name: 'Core',
        rationale: 'Start here',
        slices: [{ path: 'a.ts', description: 'Top', newLines: { start: 1, end: 20 }, notes: [] }],
      },
      { name: 'Later', rationale: 'Then', slices: [{ path: 'a.ts', description: 'Rest', notes: [] }] },
    ],
  };
  const session = new GuideSession({
    path: '/repo/review.guide.xml',
    guide,
    source: committed,
    files: [guideFile('a.ts', 10, 50)],
  });
  const [overview, first, second] = session.stops;

  // Without a current stop, both directions start at the first stop.
  expect(session.current).toBeUndefined();
  expect(session.step(1)).toEqual(overview);
  expect(session.step(-1)).toEqual(overview);

  expect(session.visit(first)).toBe(true);
  expect(session.current).toEqual(first);
  expect(session.step(1)).toEqual(second);
  expect(session.step(-1)).toEqual(overview);
  session.visit(second);
  expect(session.step(1)).toBeUndefined();

  // A stop outside the reading order is refused.
  expect(session.visit({ kind: 'slice', chapter: 9, slice: 0 })).toBe(false);
  expect(session.current).toEqual(second);

  // A refresh keeps a current stop that still exists and drops one that does not.
  session.rebuild([guideFile('a.ts', 10, 50)]);
  expect(session.current).toEqual(second);
  session.rebuild([guideFile('a.ts', 10)]);
  expect(session.current).toBeUndefined();

  // Feedback goes to the slice that shows its line, else the file's first slice.
  session.rebuild([guideFile('a.ts', 10, 50), guideFile('b.ts', 3)]);
  expect(session.stopFor('a.ts', { side: 'new', start: 50 })).toEqual(second);
  expect(session.stopFor('a.ts', { side: 'new', start: 10 })).toEqual(first);
  expect(session.stopFor('a.ts', { side: 'new', start: 30 })).toEqual(first);
  expect(session.stopFor('a.ts')).toEqual(first);
  expect(session.stopFor('b.ts')).toEqual({ kind: 'slice', chapter: 2, slice: 0 });
  expect(session.stopFor('c.ts')).toBeUndefined();

  session.end();
  expect(session.current).toBeUndefined();
});

it('keeps the current stop and checks on their slices when a refresh drops an earlier chapter', () => {
  const group = (name: string, ...slices: ReviewGuide['groups'][number]['slices']) => ({
    name,
    rationale: 'Why ' + name,
    slices,
  });
  const slice = (
    path: string,
    description: string,
    line: number,
    newLines?: { start: number; end: number },
  ) => ({
    path,
    description,
    newLines,
    notes: [{ line, side: 'new' as const, text: description, check: description + '?' }],
  });
  const guide: ReviewGuide = {
    groups: [
      group('A', slice('a.ts', 'A', 3)),
      group('B', slice('b.ts', 'Top', 3, { start: 1, end: 10 }), slice('b.ts', 'Bottom', 50)),
      group('C', slice('c.ts', 'C', 3)),
    ],
  };
  const a = guideFile('a.ts', 3),
    b = guideFile('b.ts', 3, 50),
    c = guideFile('c.ts', 3);
  const session = new GuideSession({ path: '/repo/g.xml', guide, source: committed, files: [a, b, c] });
  const described = (stop?: GuideStop) => (stop ? session.slice(stop)?.description : undefined);
  const bottom = { kind: 'slice', chapter: 1, slice: 1 } as const;
  expect(described(bottom)).toBe('Bottom');
  session.visit(bottom);
  const ids = session.stops.map((stop) => session.slice(stop)!.notes[0].id);
  for (const id of ids) session.toggle(id);

  // Reverting a.ts drops chapter A. The reader stays on B's bottom slice, and its checks stay done.
  session.rebuild([b, c]);
  expect(session.chapters.map((chapter) => chapter.name)).toEqual(['B', 'C']);
  expect(session.current).toEqual({ kind: 'slice', chapter: 0, slice: 1 });
  expect(described(session.current)).toBe('Bottom');
  expect(described(session.step(1))).toBe('C');
  expect(session.stops.map((stop) => session.slice(stop)!.notes[0].id)).toEqual(ids.slice(1));
  expect(ids.slice(1).every((id) => session.isChecked(id))).toBe(true);
  expect(session.progress()).toEqual({ done: 3, total: 3 });

  // Reverting the top hunk drops the top slice; the reader stays on the bottom one.
  session.rebuild([guideFile('b.ts', 50), c]);
  expect(described(session.current)).toBe('Bottom');
  // A current slice whose own hunk goes is dropped, not moved to another slice.
  session.visit({ kind: 'slice', chapter: 1, slice: 0 });
  expect(described(session.current)).toBe('C');
  session.rebuild([guideFile('b.ts', 50)]);
  expect(session.current).toBeUndefined();
});

type Row = [type: 'context' | 'addition' | 'deletion', old: number | null, new: number | null];
/** A diff file whose hunks list their rows; hunk coordinates come from the rows. */
function rowsFile(path: string, changeType: DiffFile['changeType'], ...hunks: Row[][]): DiffFile {
  return {
    oldPath: changeType === 'added' ? '' : path,
    newPath: changeType === 'deleted' ? '' : path,
    changeType,
    isBinary: false,
    hunks: hunks.map((rows) => {
      const olds = rows.flatMap(([, o]) => (o === null ? [] : [o]));
      const news = rows.flatMap(([, , n]) => (n === null ? [] : [n]));
      return {
        header: '@@',
        oldStart: olds[0] ?? 0,
        oldLines: olds.length,
        newStart: news[0] ?? 0,
        newLines: news.length,
        lines: rows.map(([type, oldLineNumber, newLineNumber]) => ({
          type,
          oldLineNumber,
          newLineNumber,
          content: '',
        })),
      };
    }),
  };
}

it('maps owned hunks and guide notes to editor lines on the side they belong to', () => {
  const note = (line: number, text: string, side: 'old' | 'new' = 'new', check?: string) => ({
    line,
    side,
    text,
    check,
  });
  const price = rowsFile(
    'price.ts',
    'modified',
    [
      ['context', 1, 1],
      ['deletion', 2, null],
      ['addition', null, 2],
      ['context', 3, 3],
    ],
    [
      ['context', 20, 20],
      ['context', 21, 21],
      ['addition', null, 22],
      ['context', 22, 23],
    ],
  );
  const gone = rowsFile('gone.ts', 'deleted', [
    ['deletion', 1, null],
    ['deletion', 2, null],
  ]);
  const added = rowsFile('added.ts', 'added', [
    ['addition', null, 1],
    ['addition', null, 2],
  ]);
  const binary: DiffFile = { ...guideFile('logo.png'), isBinary: true };
  const guide: ReviewGuide = {
    groups: [
      {
        name: 'Casing',
        rationale: 'Why',
        slices: [
          {
            path: 'price.ts',
            description: 'Casing',
            newLines: { start: 1, end: 5 },
            notes: [
              note(2, 'Uppercase', 'new', 'Intended?'),
              note(2, 'Same line'),
              note(2, 'Removed lowercase', 'old'),
              note(99, 'Stale line'),
            ],
          },
          { path: 'gone.ts', description: 'Deletes it', notes: [note(5, 'Why delete?')] },
          {
            path: 'added.ts',
            description: 'Adds it',
            notes: [note(1, 'Old side of a new file', 'old')],
          },
          { path: 'logo.png', description: 'The logo', notes: [note(1, 'No line hosts me')] },
        ],
      },
      {
        name: 'Tail',
        rationale: 'Why',
        slices: [{ path: 'price.ts', description: 'The tail', notes: [note(22, 'Added line')] }],
      },
    ],
  };
  const session = new GuideSession({
    path: '/repo/g.xml',
    guide,
    source: committed,
    files: [price, gone, added, binary],
  });
  const layout = (chapter: number, slice: number) =>
    layoutSlice(session.slice({ kind: 'slice', chapter, slice })!);
  const texts = (l: ReturnType<typeof layout>) =>
    l.notes.map((g) => [g.side, g.line, g.notes.map((n) => n.text)]);

  // Both sides of the first hunk; the slice opens at its first new line.
  const top = layout(0, 0);
  expect(top.ranges).toEqual([
    { side: 'old', start: 1, end: 3 },
    { side: 'new', start: 1, end: 3 },
  ]);
  expect(top.first).toEqual({ side: 'new', line: 1 });
  // Notes at one anchor share it; old-side notes stay on the old side; a stale
  // note goes to the first line of the first owned hunk.
  expect(texts(top)).toEqual([
    ['new', 2, ['Uppercase', 'Same line']],
    ['old', 2, ['Removed lowercase']],
    ['new', 1, ['Stale line']],
  ]);
  expect(top.notes[2].notes[0].fallbackToTop).toBe(true);

  // The same file in another chapter: only the hunk that chapter owns.
  const tail = layout(1, 0);
  expect(tail.ranges).toEqual([
    { side: 'old', start: 20, end: 22 },
    { side: 'new', start: 20, end: 23 },
  ]);
  expect(tail.first).toEqual({ side: 'new', line: 20 });
  expect(texts(tail)).toEqual([['new', 22, ['Added line']]]);

  // A deleted file opens on the old side and hosts a fallback note there.
  const deleted = layout(0, 1);
  expect(deleted.ranges).toEqual([{ side: 'old', start: 1, end: 2 }]);
  expect(deleted.first).toEqual({ side: 'old', line: 1 });
  expect(texts(deleted)).toEqual([['old', 1, ['Why delete?']]]);

  // An added file has no old side, so an old-side note falls back to the new side.
  const addedLayout = layout(0, 2);
  expect(addedLayout.ranges).toEqual([{ side: 'new', start: 1, end: 2 }]);
  expect(texts(addedLayout)).toEqual([['new', 1, ['Old side of a new file']]]);

  // No line can host a note of a slice without hunks; the tree shows it instead.
  const image = layout(0, 3);
  expect(image).toEqual({ ranges: [], first: undefined, notes: [] });

  // A hunk that only deletes lines (git: @@ -5,2 +4,0 @@) opens at the new line before them.
  const cut = rowsFile('cut.ts', 'modified', [
    ['deletion', 5, null],
    ['deletion', 6, null],
  ]);
  cut.hunks[0].newStart = 4;
  const only = new GuideSession({
    path: '/repo/g.xml',
    guide: {
      groups: [
        { name: 'Cut', rationale: 'Why', slices: [{ path: 'cut.ts', description: 'Cuts', notes: [] }] },
      ],
    },
    source: committed,
    files: [cut],
  });
  const cutLayout = layoutSlice(only.slice({ kind: 'slice', chapter: 0, slice: 0 })!);
  expect(cutLayout.ranges).toEqual([{ side: 'old', start: 5, end: 6 }]);
  expect(cutLayout.first).toEqual({ side: 'new', line: 4 });
});

/** Just enough of the vscode module to build the review tree. */
function treeVscode() {
  class TreeItem {
    constructor(
      public label: string,
      public collapsibleState: number,
    ) {}
  }
  class ThemeIcon {
    static File = new ThemeIcon('file');
    constructor(public id: string) {}
  }
  class EventEmitter {
    event = () => ({ dispose() {} });
    fire() {}
    dispose() {}
  }
  const uri = (fields: Record<string, string>) => ({
    ...fields,
    with: (more: object) => ({ ...fields, ...more }),
    toString: () => fields.scheme + ':' + fields.path,
  });
  let onCheck: (e: { items: [unknown, number][] }) => void = () => {};
  const vscode = {
    TreeItem,
    ThemeIcon,
    EventEmitter,
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    TreeItemCheckboxState: { Unchecked: 0, Checked: 1 },
    Uri: { file: (path: string) => uri({ scheme: 'file', path, fsPath: path }), from: uri },
    window: {
      createTreeView: () => ({
        onDidChangeCheckboxState: (listener: typeof onCheck) => (onCheck = listener),
        dispose() {},
      }),
    },
  };
  return { vscode, check: (item: unknown, state: number) => onCheck({ items: [[item, state]] }) };
}
type TreeNode = {
  label: string;
  description?: string;
  tooltip?: string;
  checkboxState?: number;
  command?: { command: string; arguments: unknown[] };
  children?: TreeNode[];
};

it('collapses review threads in their source tab and restores the diff state on return', async () => {
  const { vscode } = treeVscode();
  class TabInputText {
    constructor(public uri: { toString(): string; scheme: string }) {}
  }
  class TabInputTextDiff {
    constructor(
      public original: { toString(): string },
      public modified: { toString(): string; scheme: string },
    ) {}
  }
  const file = { scheme: 'file', toString: () => 'file:///repo/a.ts' };
  const base = { scheme: 'git', toString: () => 'git:/repo/a.ts?HEAD' };
  let active: { input: unknown } | undefined;
  const fake = {
    ...vscode,
    TabInputText,
    TabInputTextDiff,
    CommentThreadCollapsibleState: { Collapsed: 0, Expanded: 1 },
    window: {
      ...vscode.window,
      tabGroups: {
        get activeTabGroup() {
          return { activeTab: active };
        },
      },
    },
  };
  vi.resetModules();
  vi.doMock('vscode', () => fake);
  try {
    const { UI } = await import('../src/ui');
    const ui = new UI([], {} as never, {} as never);
    const { Collapsed, Expanded } = fake.CommentThreadCollapsibleState;
    const thread = { uri: file, collapsibleState: Expanded };
    const other = {
      uri: { scheme: 'file', toString: () => 'file:///repo/b.ts' },
      collapsibleState: Expanded,
    };
    ui.threads.set('a', thread as never);
    ui.threads.set('b', other as never);
    const show = (input: unknown) => {
      active = { input };
      ui.syncActiveTab();
    };
    const diff = new TabInputTextDiff(base, file);

    show(diff);
    expect(thread.collapsibleState).toBe(Expanded);
    show(new TabInputText(file));
    expect(thread.collapsibleState).toBe(Collapsed);
    expect(other.collapsibleState).toBe(Expanded);
    // The reader expands the thread in the source tab; later syncs of that tab keep it.
    thread.collapsibleState = Expanded;
    ui.syncActiveTab();
    expect(thread.collapsibleState).toBe(Expanded);
    // Back in the diff, the thread returns to the state it had there.
    thread.collapsibleState = Collapsed;
    show(diff);
    expect(thread.collapsibleState).toBe(Expanded);
    // A diff collapsed by the reader stays collapsed through a source visit.
    thread.collapsibleState = Collapsed;
    show(new TabInputText(file));
    show(diff);
    expect(thread.collapsibleState).toBe(Collapsed);
  } finally {
    vi.doUnmock('vscode');
  }
});

it('shows guided reviews as an overview, chapters and slices, and leaves other reviews as they were', async () => {
  const { vscode, check } = treeVscode();
  vi.resetModules();
  vi.doMock('vscode', () => vscode);
  try {
    const { UI } = await import('../src/ui');
    const note = (line: number, text: string, check?: string) => ({
      line,
      side: 'new' as const,
      text,
      check,
    });
    const guide: ReviewGuide = {
      overview: '# Why',
      groups: [
        {
          name: 'Core',
          rationale: 'Start here',
          slices: [
            {
              path: 'a.ts',
              description: 'First change',
              newLines: { start: 1, end: 20 },
              notes: [note(10, 'Shown', 'Is it right?'), note(10, 'Plain')],
            },
            { path: 'bin.png', description: 'The icon', notes: [note(4, 'No line hosts me')] },
          ],
        },
        { name: 'Later', rationale: 'Then', slices: [{ path: 'a.ts', description: 'Rest', notes: [] }] },
      ],
    };
    const binary: DiffFile = { ...guideFile('bin.png'), isBinary: true };
    const files = [guideFile('a.ts', 10, 50), binary, guideFile('c.ts', 3)];
    const session = new GuideSession({ path: '/repo/g.xml', guide, source: committed, files });
    const feedback = {
      id: 'f1',
      body: 'Look here',
      category: 'bug',
      filePath: 'a.ts',
      lineRange: { side: 'new', start: 50, end: 50 },
    } as Note;
    const stub = (guided: boolean) =>
      ({
        root: '/repo',
        base: 'HEAD',
        files,
        guide: guided ? session : undefined,
        model: { notes: [feedback] },
        file: (path: string) => files.find((f) => f.newPath === path),
      }) as unknown as Review;
    const reviews = [stub(true)];
    const ui = new UI(reviews, {} as never, {} as never);
    const tree = ui.getChildren() as unknown as TreeNode[];
    expect(tree.map((n) => [n.label, n.description])).toEqual([
      ['Overview', undefined],
      ['Core', '0/1 · Start here'],
      ['Later', 'Then'],
      ['Everything else', ''],
    ]);
    expect(tree[0].command?.arguments[1]).toEqual({ kind: 'overview' });
    const [core, later, rest] = tree.slice(1);
    expect(core.tooltip).toBe('Start here');
    expect(core.children!.map((n) => [n.label, n.description])).toEqual([
      ['a.ts', 'First change'],
      ['bin.png', 'The icon'],
    ]);
    // A note with a check gets a checkbox; a note no line can host gets a fallback entry.
    const [checkItem] = core.children![0].children!;
    expect([checkItem.label, checkItem.description, checkItem.checkboxState]).toEqual([
      'Is it right?',
      'L10',
      0,
    ]);
    expect(core.children![1].children!.map((n) => [n.label, n.description])).toEqual([
      ['No line hosts me', 'Line 4 (new) not shown'],
    ]);
    // Feedback sits under the slice that shows its line; the repeated path opens its own stop.
    expect(later.children![0].children!.map((n) => n.label)).toEqual(['Look here']);
    expect(later.children![0].command?.arguments[1]).toEqual({ kind: 'slice', chapter: 1, slice: 0 });
    expect(rest.children!.map((n) => n.label)).toEqual(['c.ts']);

    check(checkItem, 1);
    expect(session.isChecked(session.chapters[0].slices[0].notes[0].id)).toBe(true);
    expect((ui.getChildren() as unknown as TreeNode[])[1].description).toBe('1/1 · Start here');

    reviews[0] = stub(false);
    expect((ui.getChildren() as unknown as TreeNode[]).map((n) => n.label)).toEqual(['Changes (3)']);
  } finally {
    vi.doUnmock('vscode');
  }
});

type FakeUri = {
  scheme: string;
  path: string;
  fsPath: string;
  query: string;
  toString(): string;
  with(c: object): FakeUri;
};
type Line = { line: number };
type FakeRange = { start: Line; end: Line };
type FakeComment = {
  body: string;
  mode: number;
  author: { name: string };
  label?: string;
  contextValue?: string;
};
type FakeThread = {
  uri: FakeUri;
  range: FakeRange;
  comments: readonly FakeComment[];
  canReply?: boolean;
  collapsibleState?: number;
  label?: string;
  disposed: boolean;
};
type FakeDecoration = { disposed: boolean };
/** Just enough of the vscode module to show guide notes in fake editors and tabs. */
function guideVscode() {
  const emitter = <T>() => {
    const listeners = new Set<(e: T) => void>();
    return {
      event: (listener: (e: T) => void) => {
        listeners.add(listener);
        return { dispose: () => void listeners.delete(listener) };
      },
      fire: (e: T) => listeners.forEach((listener) => listener(e)),
    };
  };
  class Range {
    start: Line;
    end: Line;
    constructor(startLine: number, _sc: number, endLine: number) {
      this.start = { line: startLine };
      this.end = { line: endLine };
    }
  }
  class Selection extends Range {}
  class ThemeColor {
    constructor(public id: string) {}
  }
  class TabInputTextDiff {
    constructor(
      public original: FakeUri,
      public modified: FakeUri,
    ) {}
  }
  const uri = (fields: { scheme: string; path: string; query?: string }): FakeUri => {
    const value = { query: '', ...fields, fsPath: fields.path };
    return {
      ...value,
      toString: () => value.scheme + ':' + value.path + '?' + value.query,
      with: (change: object) => uri({ ...value, ...change }),
    };
  };
  const threads: FakeThread[] = [];
  const controller = (id: string) => ({
    id,
    createCommentThread: (at: FakeUri, range: FakeRange, comments: FakeComment[]) => {
      const thread = {
        uri: at,
        range,
        comments,
        disposed: false,
        dispose: () => void (thread.disposed = true),
      };
      threads.push(thread);
      return thread;
    },
    dispose() {},
  });
  const decorations: FakeDecoration[] = [];
  const editor = (at: FakeUri) => {
    const fake = {
      document: { uri: at },
      selection: undefined as FakeRange | undefined,
      painted: new Map<FakeDecoration, FakeRange[]>(),
      revealed: [] as number[],
      setDecorations: (type: FakeDecoration, ranges: FakeRange[]) => void fake.painted.set(type, ranges),
      revealRange: (range: FakeRange) => void fake.revealed.push(range.start.line),
    };
    return fake;
  };
  const state = {
    editors: [] as ReturnType<typeof editor>[],
    tabs: [] as { input: unknown; isActive?: boolean }[],
    sideBySide: true,
    messages: [] as string[],
  };
  const visible = emitter<void>(),
    tabs = emitter<void>();
  const vscode = {
    Range,
    Selection,
    ThemeColor,
    TabInputTextDiff,
    CommentMode: { Editing: 0, Preview: 1 },
    CommentThreadCollapsibleState: { Collapsed: 0, Expanded: 1 },
    TextEditorRevealType: { Default: 0, InCenter: 1, InCenterIfOutsideViewport: 2, AtTop: 3 },
    OverviewRulerLane: { Left: 1 },
    Uri: { file: (path: string) => uri({ scheme: 'file', path }), from: uri },
    comments: { createCommentController: controller },
    window: {
      get visibleTextEditors() {
        return state.editors;
      },
      onDidChangeVisibleTextEditors: visible.event,
      tabGroups: {
        get all() {
          return [{ tabs: state.tabs }];
        },
        onDidChangeTabs: tabs.event,
        onDidChangeTabGroups: emitter<void>().event,
      },
      createTextEditorDecorationType: () => {
        const type = { disposed: false, dispose: () => void (type.disposed = true) };
        decorations.push(type);
        return type;
      },
      showInformationMessage: (message: string) => {
        state.messages.push(message);
        return Promise.resolve(undefined);
      },
    },
    workspace: { getConfiguration: () => ({ get: () => state.sideBySide }) },
  };
  return {
    vscode,
    state,
    threads,
    decorations,
    editor,
    controller,
    emitter,
    TabInputTextDiff,
    visibleChanged: () => visible.fire(),
    tabsChanged: () => tabs.fire(),
  };
}

it('shows the open slice as read-only guide threads and decorations, and clears them when it closes', async () => {
  const fake = guideVscode();
  vi.resetModules();
  vi.doMock('vscode', () => fake.vscode);
  try {
    const { GuideNotes, setCheck } = await import('../src/guide-ui');
    const { sides } = await import('../src/ui');
    const note = (line: number, text: string, side: 'old' | 'new' = 'new', check?: string) => ({
      line,
      side,
      text,
      check,
    });
    const price = rowsFile(
      'price.ts',
      'modified',
      [
        ['context', 1, 1],
        ['deletion', 2, null],
        ['addition', null, 2],
        ['context', 3, 3],
      ],
      [
        ['context', 20, 20],
        ['context', 21, 21],
        ['addition', null, 22],
        ['context', 22, 23],
      ],
    );
    const guide: ReviewGuide = {
      groups: [
        {
          name: 'Casing',
          rationale: 'Why',
          slices: [
            {
              path: 'price.ts',
              description: 'Casing',
              newLines: { start: 1, end: 5 },
              notes: [
                note(2, 'Uppercase', 'new', 'Intended?'),
                note(2, '<img src=x> [run](command:workbench.action.quit)'),
                note(2, 'Removed lowercase', 'old'),
                note(99, 'Stale line'),
              ],
            },
          ],
        },
        {
          name: 'Tail',
          rationale: 'Why',
          slices: [{ path: 'price.ts', description: 'The tail', notes: [note(22, 'Added line')] }],
        },
      ],
    };
    const session = new GuideSession({ path: '/repo/g.xml', guide, source: committed, files: [price] });
    const review = { root: '/repo', base: 'a'.repeat(40), right: 'b'.repeat(40), guide: session };
    // The editors and the tab show the URIs the slice opens.
    const [leftUri, rightUri] = sides(review as unknown as Review, price) as unknown as FakeUri[];
    const [left, right] = [String(leftUri), String(rightUri)];
    const leftEditor = fake.editor(leftUri),
      rightEditor = fake.editor(rightUri);
    fake.state.editors.push(leftEditor, rightEditor);
    const tab = { input: new fake.TabInputTextDiff(leftUri, rightUri), isActive: true };
    fake.state.tabs.push(tab);
    const reviewer = fake
      .controller('selfReview')
      .createCommentThread(rightUri, new fake.vscode.Range(1, 0, 1), []);

    const stops = fake.emitter<StopOpenedLike>();
    const notes = new GuideNotes(stops.event as never);
    const top = { kind: 'slice', chapter: 0, slice: 0 } as const,
      tail = { kind: 'slice', chapter: 1, slice: 0 } as const;
    const open = (stop: GuideStop, focus?: string) => stops.fire({ review, stop, note: focus });
    const shown = () => [...notes.threads.values()] as unknown as FakeThread[];
    const place = () =>
      shown().map((t) => [
        String(t.uri) === left ? 'left' : String(t.uri) === right ? 'right' : String(t.uri),
        t.range.start.line,
        t.comments.map((c) => c.body),
      ]);
    const painted = (editor: ReturnType<typeof fake.editor>) =>
      editor.painted.get(fake.decorations.at(-1)!)?.map((r) => [r.start.line, r.end.line]);

    open(top);
    // Notes sit on their side at the zero-based editor line; bodies stay plain strings.
    expect(place()).toEqual([
      ['right', 1, ['Uppercase\n\n☐ Intended?', '<img src=x> [run](command:workbench.action.quit)']],
      ['left', 1, ['Removed lowercase']],
      ['right', 0, ['Stale line']],
    ]);
    for (const t of shown()) {
      expect([t.canReply, t.collapsibleState, t.label]).toEqual([false, 1, 'Review guide']);
      for (const c of t.comments) expect([typeof c.body, c.mode]).toEqual(['string', 1]);
    }
    const [checkable, plain] = shown()[0].comments;
    expect([checkable.contextValue, plain.contextValue]).toEqual(['guideCheck', undefined]);
    expect(shown()[2].comments[0].label).toBe('Line 99 (new) not shown');
    // Owned ranges are decorated on both sides; the slice opens at its first owned line.
    expect(painted(leftEditor)).toEqual([[0, 2]]);
    expect(painted(rightEditor)).toEqual([[0, 2]]);
    expect(rightEditor.revealed).toEqual([0]);
    expect(rightEditor.selection?.start.line).toBe(0);
    expect(fake.state.messages).toEqual([]);

    // The check action toggles the session and updates the same threads.
    const first = shown();
    const id = session.slice(top)!.notes[0].id;
    setCheck(checkable as never, true);
    setCheck(shown()[0].comments[0] as never, true);
    expect(session.isChecked(id)).toBe(true);
    expect(shown().every((t, i) => t === first[i] && !t.disposed)).toBe(true);
    expect(shown()[0].comments[0].contextValue).toBe('guideChecked');
    expect(shown()[0].comments[0].body).toBe('Uppercase\n\n☑ Intended?');
    session.toggle(id);
    expect(shown()[0].comments[0].contextValue).toBe('guideCheck');

    // Another slice of the same file replaces threads, decorations and focus.
    const firstDecoration = fake.decorations.at(-1)!;
    open(tail);
    expect(first.every((t) => t.disposed)).toBe(true);
    expect(firstDecoration.disposed).toBe(true);
    expect(place()).toEqual([['right', 21, ['Added line']]]);
    expect(painted(leftEditor)).toEqual([[19, 21]]);
    expect(painted(rightEditor)).toEqual([[19, 22]]);
    expect(rightEditor.revealed.at(-1)).toBe(19);

    // A note picked in the tree opens its slice at the note, here on the left.
    open(top, session.slice(top)!.notes[2].id);
    expect(leftEditor.revealed.at(-1)).toBe(1);

    // Inline diffs hide the left side: one notice for slices with old-side notes.
    fake.state.sideBySide = false;
    open(tail);
    open(top);
    open(top);
    expect(fake.state.messages).toHaveLength(1);
    expect(fake.state.messages[0]).toMatch(/side by side/);

    // Editors that appear later get the decorations and the pending focus.
    fake.state.editors.length = 0;
    open(tail);
    expect(rightEditor.revealed.at(-1)).toBe(0);
    fake.state.editors.push(leftEditor, rightEditor);
    fake.visibleChanged();
    expect(painted(rightEditor)).toEqual([[19, 22]]);
    expect(rightEditor.revealed.at(-1)).toBe(19);
    // The focus moves once; later editor changes leave the cursor alone.
    const reveals = rightEditor.revealed.length;
    fake.visibleChanged();
    expect(rightEditor.revealed).toHaveLength(reveals);

    // Leaving the slice: the overview, closing its diff, or ending the session.
    const cleared = () => {
      expect(notes.threads.size).toBe(0);
      expect(fake.threads.filter((t) => t !== reviewer).every((t) => t.disposed)).toBe(true);
      expect(fake.decorations.every((d) => d.disposed)).toBe(true);
    };
    open({ kind: 'overview' });
    cleared();
    open(top);
    fake.state.tabs.length = 0;
    fake.tabsChanged();
    cleared();
    fake.state.tabs.push(tab);
    open(top);
    session.rebuild([price]);
    expect(notes.threads.size).toBe(3);
    review.guide = undefined as never;
    session.end();
    cleared();
    expect(reviewer.disposed).toBe(false);
    notes.dispose();
  } finally {
    vi.doUnmock('vscode');
  }
});
type StopOpenedLike = { review: unknown; stop: GuideStop; note?: string };

it('shows guide notes only while the slice diff is the active tab and follows the slice through a refresh', async () => {
  const fake = guideVscode();
  vi.resetModules();
  vi.doMock('vscode', () => fake.vscode);
  try {
    const { GuideNotes } = await import('../src/guide-ui');
    const { sides, uriFor } = await import('../src/ui');
    const group = (name: string, newLines?: { start: number; end: number }, line = 0) => ({
      name,
      rationale: 'Why',
      slices: [
        {
          path: line ? 'a.ts' : 'other.ts',
          description: name,
          newLines,
          notes: line ? [{ line, side: 'new' as const, text: name + ' note' }] : [],
        },
      ],
    });
    const guide: ReviewGuide = {
      groups: [group('Other'), group('Top', { start: 1, end: 10 }, 3), group('Bottom', undefined, 50)],
    };
    const a = guideFile('a.ts', 3, 50);
    const session = new GuideSession({
      path: '/repo/g.xml',
      guide,
      source: committed,
      files: [guideFile('other.ts', 1), a],
    });
    // A working-tree guide: the right side is the file on disk.
    const review = { root: '/repo', base: 'a'.repeat(40), right: undefined, guide: session };
    const [leftUri, rightUri] = sides(review as unknown as Review, a) as unknown as FakeUri[];
    const guideTab = { input: new fake.TabInputTextDiff(leftUri, rightUri), isActive: true };
    // Source Control's diff of the same file: another base, the same file on the right.
    const scmLeft = uriFor('/repo', 'a.ts', '~') as unknown as FakeUri;
    const scmTab = { input: new fake.TabInputTextDiff(scmLeft, rightUri), isActive: false };
    fake.state.tabs.push(guideTab, scmTab);
    const guideRight = fake.editor(rightUri);
    fake.state.editors.push(fake.editor(leftUri), guideRight);
    const stops = fake.emitter<StopOpenedLike>();
    const notes = new GuideNotes(stops.event as never);
    const texts = () =>
      ([...notes.threads.values()] as unknown as FakeThread[]).flatMap((t) =>
        t.comments.map((c) => c.body),
      );
    const front = (tab: typeof guideTab, ...editors: ReturnType<typeof fake.editor>[]) => {
      for (const t of fake.state.tabs) t.isActive = t === tab;
      fake.state.editors.splice(0, fake.state.editors.length, ...editors);
      fake.tabsChanged();
      fake.visibleChanged();
    };

    stops.fire({ review, stop: { kind: 'slice', chapter: 1, slice: 0 } });
    const decoration = fake.decorations.at(-1)!;
    expect(texts()).toEqual(['Top note']);
    expect(guideRight.painted.get(decoration)).toHaveLength(1);

    // The Source Control diff comes to the front: the guide notes and markers go.
    const shown = [...notes.threads.values()] as unknown as FakeThread[];
    const scmRight = fake.editor(rightUri);
    front(scmTab, fake.editor(scmLeft), scmRight);
    expect(notes.threads.size).toBe(0);
    expect(shown.every((t) => t.disposed)).toBe(true);
    expect(scmRight.painted.get(decoration) ?? []).toEqual([]);
    expect(decoration.disposed).toBe(false);

    // Back on the guide diff, the same slice shows again.
    front(guideTab, fake.editor(leftUri), guideRight);
    expect(texts()).toEqual(['Top note']);
    expect(guideRight.painted.get(decoration)).toHaveLength(1);

    // A refresh that drops an earlier chapter keeps the open slice, not the one now at its index.
    session.rebuild([a]);
    expect(session.chapters.map((c) => c.name)).toEqual(['Top', 'Bottom']);
    expect(texts()).toEqual(['Top note']);

    // Closing the guide diff ends the slice.
    fake.state.tabs.splice(0, 1);
    fake.tabsChanged();
    expect(notes.threads.size).toBe(0);
    expect(decoration.disposed).toBe(true);
    notes.dispose();
  } finally {
    vi.doUnmock('vscode');
  }
});

it('scopes comment menus to their controller so guide notes offer only the check actions', () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const menus = manifest.contributes.menus as Record<string, { command: string; when: string }[]>;
  const entries = Object.entries(menus)
    .filter(([menu]) => menu.startsWith('comments/'))
    .flatMap(([menu, items]) => items.map((item) => ({ menu, ...item })));
  for (const entry of entries)
    expect(entry.when).toMatch(/^commentController == selfReview(Guide)?( |$)/);
  expect(
    entries
      .filter((entry) => /^commentController == selfReviewGuide( |$)/.test(entry.when))
      .map((entry) => [entry.menu, entry.command]),
  ).toEqual([
    ['comments/comment/title', 'selfReview.guideCheck'],
    ['comments/comment/title', 'selfReview.guideUncheck'],
  ]);
});

function guideXml(provenance: string) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<guide xmlns="urn:self-review-guide:v2" ${provenance}>
  <overview>Why the price changes.</overview>
  <group name="Pricing">
    <rationale>Start with the price.</rationale>
    <slice path="price.ts"><description>Changes the second line.</description></slice>
  </group>
</guide>`;
}
/** The uncommitted-guide fingerprint, computed as the self-review-guide skill does. */
function fingerprint(root: string, args: string[]) {
  const diff = execFileSync(
    'git',
    [
      ...['-c', 'core.quotePath=true', 'diff', '--no-color', '--no-ext-diff', '--no-textconv'],
      ...['--binary', '--full-index', '--no-renames', '--diff-algorithm=myers', '-U3'],
      ...['--src-prefix=a/', '--dst-prefix=b/', ...args],
    ],
    { cwd: root },
  );
  return createHash('sha256').update(diff).digest('hex');
}
async function openGuide(r: Review, path: string) {
  const { guide, source } = await readGuide(path, join(r.root, 'review.xml'));
  await r.startGuide(path, guide, source);
}

it('refuses invalid, unpinned, v1, remote and output guides before loading them', async () => {
  const dir = temp(),
    sha = 'a'.repeat(40);
  const refused = async (name: string, xml: string, output = join(dir, 'review.xml')) => {
    writeFileSync(join(dir, name), xml);
    return readGuide(join(dir, name), output).then(
      () => '',
      (e: Error) => e.message,
    );
  };
  expect(await refused('bad.xml', '<guide xmlns="urn:self-review-guide:v2"><group')).toMatch(
    /^Invalid guide .*bad\.xml/,
  );
  expect(
    await refused(
      'v1.xml',
      `<guide xmlns="urn:self-review-guide:v1" base-sha="${sha}" head-sha="${sha}"></guide>`,
    ),
  ).toMatch(/^Invalid guide .*v1\.xml.*v2 schema/);
  expect(await refused('loose.xml', guideXml(''))).toMatch(/does not pin its diff/);
  expect(
    await refused(
      'remote.xml',
      guideXml(
        `remote-url="https://github.com/o/r/pull/1" remote-base-sha="${sha}" remote-head-sha="${sha}"`,
      ),
    ),
  ).toMatch(/PR\/MR.*local changes only/);
  const pinned = guideXml(`base-sha="${sha}" head-sha="${'b'.repeat(40)}"`);
  expect(await refused('out.xml', pinned, join(dir, 'out.xml'))).toMatch(/output file/);
  expect((await readGuide(join(dir, 'out.xml'), join(dir, 'review.xml'))).source).toEqual({
    kind: 'local-committed',
    baseSha: sha,
    headSha: 'b'.repeat(40),
    repository: undefined,
  });
});

it('reviews a pinned commit pair on both sides after HEAD moves and keeps it on refresh', async () => {
  const { git, write, first, review } = fixture();
  const second = git('rev-parse', 'HEAD');
  git('commit', '-qam', 'Third');
  write('one\nsix\n');
  const path = join(temp(), 'guide.xml');
  writeFileSync(path, guideXml(`base-sha="${first}" head-sha="${second}"`));
  const r = review();
  await openGuide(r, path);
  expect([r.base, r.right]).toEqual([first, second]);
  expect((await r.content(r.files[0], 'old'))[1]).toBe('two');
  expect((await r.content(r.files[0], 'new'))[1]).toBe('three');
  expect(r.guide?.stops).toEqual([{ kind: 'overview' }, { kind: 'slice', chapter: 0, slice: 0 }]);
  // Ordinary widening never changes a guided comparison.
  await r.reload({ base: 'HEAD', right: undefined });
  expect([r.base, r.right]).toEqual([first, second]);
  expect(r.state().source).toMatchObject({ gitDiffArgs: first + ' ' + second });
  const session = r.guide!;
  await r.end();
  expect(r.guide).toBeUndefined();
  expect(session.stops).toEqual([]);
});

it('reviews a staged guide against the index and warns about a stale fingerprint', async () => {
  const { git, write, review } = fixture();
  const head = git('rev-parse', 'HEAD');
  git('add', 'price.ts');
  write('one\nfive\n');
  const path = join(temp(), 'guide.xml');
  writeFileSync(
    path,
    guideXml(`git-diff-args="--staged" base-sha="${head}" diff-fingerprint="${'c'.repeat(64)}"`),
  );
  const warn = vi.fn();
  const r = review(warn);
  await openGuide(r, path);
  expect([r.base, r.right]).toEqual([head, '']);
  expect((await r.content(r.files[0], 'new'))[1]).toBe('four');
  expect(r.state().source).toMatchObject({ gitDiffArgs: '--staged ' + head });
  expect(warn).toHaveBeenCalledOnce();
  expect(warn.mock.calls[0][0]).toContain(core.GUIDE_WORKING_TREE_CHANGED);
  await r.end();
});

it('reviews a working-tree guide from its base, then warns once when the tree drifts', async () => {
  const { root, write, first, review } = fixture();
  // The guide sits untracked in the repository and stays out of the fingerprint.
  const path = join(root, 'review.guide.xml');
  writeFileSync(path, guideXml(`base-sha="${first}" diff-fingerprint="${fingerprint(root, [first])}"`));
  const warn = vi.fn();
  const r = review(warn);
  await openGuide(r, path);
  expect(warn).not.toHaveBeenCalled();
  expect([r.base, r.right]).toEqual([first, undefined]);
  expect((await r.content(r.file('price.ts')!, 'old'))[1]).toBe('two');
  expect((await r.content(r.file('price.ts')!, 'new'))[1]).toBe('four');
  write('new\n', 'extra.ts');
  await r.reload();
  expect(warn).toHaveBeenCalledOnce();
  expect(r.drift).toBe(true);
  // The refresh rebuilt the chapters with the new untracked file.
  expect(r.guide!.chapters.at(-1)!.slices.map((s) => s.file.newPath)).toContain('extra.ts');
  await r.reload();
  expect(warn).toHaveBeenCalledOnce();
  expect(readFileSync(path, 'utf8')).toContain('urn:self-review-guide:v2');
  // A superseded refresh is ignored, not reported.
  const superseded = r.reload();
  const latest = r.reload();
  await expect(superseded).rejects.toMatchObject({ name: 'AbortError' });
  await latest;
  expect(r.base).toBe(first);
  await r.end();
});

it('keeps an active review or saved draft and leaves no draft for a guide without feedback', async () => {
  const { root, git, review } = fixture();
  const head = git('rev-parse', 'HEAD');
  const path = join(temp(), 'guide.xml');
  writeFileSync(path, guideXml(`base-sha="${head}" diff-fingerprint="${'c'.repeat(64)}"`));
  const r = review(() => {});
  await r.start();
  r.model.add('Keep this comment', 'task');
  await r.flush();
  await expect(openGuide(r, path)).rejects.toThrow(/review is in progress.*Finish.*Discard/);
  expect(r.base).toBe('HEAD');
  expect(r.guide).toBeUndefined();
  expect(r.model.notes.map((n) => n.body)).toEqual(['Keep this comment']);
  // The same repository after a restart, with the draft not yet restored.
  const later = review(() => {});
  await expect(openGuide(later, path)).rejects.toThrow(/saved review/);
  expect(later.base).toBeUndefined();
  expect(r.draft.exists).toBe(true);
  await r.end();

  const guided = review(() => {});
  await openGuide(guided, path);
  await guided.flush();
  expect(guided.draft.exists).toBe(false);
  guided.model.add('Fix', 'task', 'price.ts', { side: 'new', start: 2, end: 2 });
  await guided.flush();
  expect(guided.draft.exists).toBe(true);
  guided.model.notes = [];
  await guided.flush();
  expect(guided.draft.exists).toBe(false);
  await guided.end();
  expect(existsSync(join(root, 'review.xml'))).toBe(false);
});

it('ignores the repository hint of a guide whose commits are not in the workspace repository', async () => {
  const { review } = fixture();
  const other = fixture();
  // Identical fixtures share commit IDs, so give the other repository its own commit.
  other.git('commit', '-qam', 'Only in the other repository');
  const head = other.git('rev-parse', 'HEAD');
  const path = join(temp(), 'guide.xml');
  writeFileSync(
    path,
    guideXml(`repository="${other.root}" base-sha="${other.first}" head-sha="${head}"`),
  );
  const r = review();
  await expect(openGuide(r, path)).rejects.toThrow(/commits not found/);
  expect(r.base).toBeUndefined();
  expect(r.guide).toBeUndefined();
});

it('refuses to open a guide while a review in another repository is active', async () => {
  const a = fixture(),
    b = fixture();
  const head = b.git('rev-parse', 'HEAD');
  const path = join(temp(), 'guide.xml');
  writeFileSync(path, guideXml(`base-sha="${head}" diff-fingerprint="${'c'.repeat(64)}"`));
  const ra = a.review(() => {}),
    rb = b.review(() => {});
  await ra.start();
  ra.model.add('Keep this comment', 'task');
  const { guide, source } = await readGuide(path, join(b.root, 'review.xml'));
  await expect(rb.startGuide(path, guide, source, [ra, rb])).rejects.toThrow(
    new RegExp(`review is in progress in ${basename(a.root)}\\..*Finish.*Discard`),
  );
  expect([rb.base, rb.guide]).toEqual([undefined, undefined]);
  expect(ra.base).toBe('HEAD');
  expect(ra.model.notes.map((n) => n.body)).toEqual(['Keep this comment']);
  await ra.end();
  // A review that starts in the other repository while the guide loads also blocks it.
  const opening = rb.startGuide(path, guide, source, [ra, rb]);
  ra.base = 'HEAD';
  await expect(opening).rejects.toThrow(new RegExp(`review is in progress in ${basename(a.root)}\\.`));
  expect(rb.guide).toBeUndefined();
  ra.base = undefined;
  await rb.startGuide(path, guide, source, [ra, rb]);
  expect(rb.guide).toBeDefined();
  await rb.end();
});

it('refuses to finish into the guide file when the output setting moves onto it', async () => {
  const { root, git, write, first, review } = fixture();
  const second = git('rev-parse', 'HEAD');
  const path = join(root, 'review.guide.xml');
  writeFileSync(path, guideXml(`base-sha="${first}" head-sha="${second}"`));
  const bytes = readFileSync(path);
  const r = review(() => {});
  await openGuide(r, path);
  r.model.add('Keep this', 'task', 'price.ts', { side: 'new', start: 2, end: 2 });
  write('output-file: review.guide.xml\n', '.self-review.yaml');
  // Finish reloads first, which adopts the new configuration.
  await r.reload();
  await expect(r.publish()).rejects.toThrow(/review\.guide\.xml: it is the guide file/);
  // The configuration watcher also adopts it without a reload.
  write('output-file: ./sub/../review.guide.xml\n', '.self-review.yaml');
  r.loaded = core.loadConfigWithProvenance({ cwd: root });
  await expect(r.publish()).rejects.toThrow(/it is the guide file/);
  expect(readFileSync(path)).toEqual(bytes);
  expect(r.guide).toBeDefined();
  expect(r.model.notes.map((n) => n.body)).toEqual(['Keep this']);
  // Another output file still finishes.
  write('output-file: out.xml\n', '.self-review.yaml');
  r.loaded = core.loadConfigWithProvenance({ cwd: root });
  expect(core.parseReviewXml(await r.publish()).comments.map((c) => c.body)).toEqual(['Keep this']);
  expect(readFileSync(path)).toEqual(bytes);
});

it('restores the draft of a staged guide that names both --staged and --cached', async () => {
  const { root, git, write, review } = fixture();
  const head = git('rev-parse', 'HEAD');
  git('add', 'price.ts');
  write('one\nfive\n');
  const path = join(temp(), 'guide.xml');
  writeFileSync(
    path,
    guideXml(
      `git-diff-args="--staged --cached" base-sha="${head}" diff-fingerprint="${fingerprint(root, ['--staged', head])}"`,
    ),
  );
  const warn = vi.fn();
  const r = review(warn);
  await openGuide(r, path);
  expect(warn).not.toHaveBeenCalled();
  expect([r.base, r.right]).toEqual([head, '']);
  expect(r.state().source).toMatchObject({ gitDiffArgs: '--staged ' + head });
  r.model.add('Fix', 'task', 'price.ts', { side: 'new', start: 2, end: 2 });
  await r.flush();
  const restored = review();
  await restored.start(r.draft.xml);
  expect([restored.base, restored.right]).toEqual([head, '']);
  expect(restored.model.notes.map((n) => n.body)).toEqual(['Fix']);
  await restored.end();
  await r.end();
});

it('makes a guide overview inert for the Markdown preview but keeps its code', async () => {
  // Images and raw HTML lose their syntax, so the preview loads nothing.
  expect(
    inertMarkdown('See ![chart](https://e.test/c.png) and ![ref][r].\n\n[r]: https://e.test/r.png'),
  ).toBe('See \\![chart](https://e.test/c.png) and \\![ref][r].\n\n[r]: https://e.test/r.png');
  expect(
    inertMarkdown(
      '<img src="https://e.test/i.png">\n<iframe src="https://e.test"></iframe> <video src=x> <link href=x> <style>a{}</style> <https://e.test>',
    ),
  ).toBe(
    '\\<img src="https://e.test/i.png">\n\\<iframe src="https://e.test">\\</iframe> \\<video src=x> \\<link href=x> \\<style>a{}\\</style> \\<https://e.test>',
  );
  // An escaped backtick does not open inline code; the rest of its run can.
  expect(inertMarkdown('\\`` <b>')).toBe('\\`\\` \\<b>');
  expect(inertMarkdown('\\`` <b> ``<i>`')).toBe('\\`` <b> ``<i>`');
  // Escapes stay escapes; an escaped backslash does not protect what follows it.
  expect(inertMarkdown('\\![a](x) \\<b> \\\\![c](y) \\\\<d> !![e](z)')).toBe(
    '\\![a](x) \\<b> \\\\\\![c](y) \\\\\\<d> !\\![e](z)',
  );
  // Fenced and inline code keep their text. Fences lose their info string, so diagrams stay source.
  const diagram = 'graph TD\n  A["<b>Open</b>"] --> B["![x](y)"]\n  C@{ img: "https://e.test/c.png" }';
  expect(
    inertMarkdown(
      'Before `<b>` and ``a ` ![x](y)``\n```mermaid\n' +
        diagram +
        '\n```\n~~~ math\n<i>\n~~~\r\nAfter <i>',
    ),
  ).toBe('Before `<b>` and ``a ` ![x](y)``\n\n```\n' + diagram + '\n```\n\n~~~\n<i>\n~~~\nAfter \\<i>');

  // Code ends where the preview ends it, so nothing outside code escapes these rules.
  const cases: [string, string][] = [
    // An indented fence closed at column 0 must not leave the next fence unescaped.
    [
      '  ```\ncode <x>\n```\n![y](https://e.test/y.png)\n```',
      '```\ncode <x>\n```\n\\![y](https://e.test/y.png)\n\n```\n```',
    ],
    // Inline code pairs on one line only.
    ['a ` b\n`<img src=https://e.test/i.png>` c', 'a \\` b\n`<img src=https://e.test/i.png>` c'],
    // A table splits cells at pipes, even inside backticks.
    ['| `a | <img src=x>` |', '| \\`a | \\<img src=x>\\` |'],
    // Backticks in the info string: the preview would not see a fence, so the info goes.
    ['```js`\n![x](https://e.test/x.png)\n```', '```\n![x](https://e.test/x.png)\n```'],
    // Front matter cannot end inside a fence.
    [
      '---\n```\n---\n![x](https://e.test/x.png)\n```',
      '\\---\n\n```\n---\n![x](https://e.test/x.png)\n```',
    ],
    // A line that lost its indentation cannot close the fence early.
    ['   ```\n      ```\n<b>\n   ```', '````\n   ```\n<b>\n````'],
    // A math block cannot end inside a fence, and inline math cannot take a backtick from inline code.
    [
      '$$\n```\n$$\n![x](https://e.test/x.png)\n```',
      '\\$\\$\n\n```\n$$\n![x](https://e.test/x.png)\n```',
    ],
    ['$`$<img src=x>` $x$', '\\$`$<img src=x>` \\$x\\$'],
    // A fence starts after a blank line, so no block before it, such as a table, can take its first line.
    [
      '| a |\n| - |\n| c |\n```\n![x](https://e.test/x.png)\n```',
      '| a |\n| - |\n| c |\n\n```\n![x](https://e.test/x.png)\n```',
    ],
    // Mermaid containers do not open, so they neither render nor end inside a fence.
    [
      '::: mermaid\nflowchart TD\n  A@{ img: "https://e.test/a.png" }\n:::',
      '\\::: mermaid\nflowchart TD\n  A@{ img: "https://e.test/a.png" }\n\\:::',
    ],
    [
      '- ::: mermaid\n```\n:::\n![x](https://e.test/x.png)\n```',
      '- \\::: mermaid\n\n```\n:::\n![x](https://e.test/x.png)\n```',
    ],
  ];
  for (const [input, output] of cases) expect(inertMarkdown(input)).toBe(output);

  // The overview document serves the inert text.
  const { vscode } = treeVscode();
  vi.resetModules();
  vi.doMock('vscode', () => vscode);
  try {
    const { GuideOverviews, overviewUri } = await import('../src/ui');
    const review = { root: '/repo', guide: { guide: { overview: '![x](https://e.test/x.png)' } } };
    const overviews = new GuideOverviews([review as unknown as Review]);
    const uri = overviewUri(review as unknown as Review);
    expect(overviews.provideTextDocumentContent(uri)).toBe('\\![x](https://e.test/x.png)');
  } finally {
    vi.doUnmock('vscode');
  }
});

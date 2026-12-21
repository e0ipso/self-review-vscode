import { it, expect, afterEach, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as core from '@self-review/core';
import { capture, exportNote, mapLine, Note, shift, verify } from '../src/model';
import { gitRef, gitlensRef, sourceFor, resolveSource, load } from '../src/source';
import { Review } from '../src/review';
import { GuideSession, readGuide } from '../src/guide';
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

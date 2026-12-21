import { it, expect, afterEach, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as core from '@self-review/core';
import { capture, exportNote, mapLine, Note, shift, verify } from '../src/model';
import { gitRef, gitlensRef, sourceFor, resolveSource, load } from '../src/source';
import { Review } from '../src/review';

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
  const review = () =>
    new Review(
      root,
      storage,
      () => {},
      (e) => {
        throw e;
      },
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

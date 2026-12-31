import * as v from 'vscode';
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { writeFileSync, readFileSync, rmSync } from 'node:fs';

import type { activate } from '../src/extension';
import { overviewUri, sides, uriFor } from '../src/ui';
import type { Display } from '../src/ui';
import { Review } from '../src/review';
import { inertMarkdown, readGuide } from '../src/guide';
import type { GuideStop } from '../src/guide';
import { linesOf, pathOf } from '../src/model';
import * as core from '@self-review/core';
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** Waits until `ready` holds, checking every 25 ms, and fails with `label` after `timeoutMs`. */
async function until(ready: () => unknown, timeoutMs: number, label: string) {
  for (const end = Date.now() + timeoutMs; !(await ready()); await delay(25))
    if (Date.now() > end) assert.fail('Timed out: ' + label);
}
export async function run() {
  const ext = v.extensions.getExtension('e0ipso.self-review-vscode')!;
  const api: NonNullable<Awaited<ReturnType<typeof activate>>> = await ext.activate();
  for (let i = 0; i < 100 && !api.reviews.length; i++) await delay(100);
  const r = api.reviews[0];
  assert.ok(r, 'Git repository discovered');
  const path = join(r.root, 'pricing.ts');
  const doc = await v.workspace.openTextDocument(path);
  const shot = (name: string) => {
    if (process.env.SHOTS) {
      const windows = execFileSync('xwininfo', ['-root', '-tree'], { encoding: 'utf8' });
      const id = windows.match(/(0x[0-9a-f]+).*checkout.*[0-9]{4}x[0-9]{3}/i)?.[1];
      execFileSync('import', ['-window', id ?? 'root', join(process.env.SHOTS, name + '.png')]);
    }
  };
  const submitAt = async (line: number, body: string, action: 'toolbar' | 'gutter' = 'toolbar') => {
    const toolbar = action === 'toolbar';
    const editor = v.window.activeTextEditor!;
    editor.selection = new v.Selection(line, 0, line, 0);
    const existing = new Set(v.workspace.textDocuments);
    await v.commands.executeCommand('workbench.action.focusActiveEditorGroup');
    await delay(200);
    if (!r.base) shot('toolbar');
    const draft = toolbar
      ? await v.commands.executeCommand<v.CommentThread>('selfReview.addLineComment')
      : await v.commands.executeCommand<void>('workbench.action.addComment');
    if (toolbar) {
      assert.equal(draft?.label, 'Self Review');
      assert.equal(draft?.range?.start.line, line);
    }
    const created = () =>
      v.workspace.textDocuments.find((d) => !existing.has(d) && d.uri.scheme === 'comment');
    for (let i = 0; i < 50 && !created(); i++) await delay(100);
    const input = created();
    assert.ok(input, 'Native comment editor opened');
    const edit = new v.WorkspaceEdit();
    edit.insert(input.uri, new v.Position(0, 0), body);
    assert.ok(await v.workspace.applyEdit(edit));
    await delay(400);
    assert.ok(
      v.workspace.textDocuments.some((d) => d.uri.scheme === 'comment' && d.getText() === body),
      'Typed into the native comment editor',
    );
    if (!toolbar) shot('composer');
    // Extension-created threads do not automatically take keyboard focus.
    const submission = draft
      ? v.commands.executeCommand('selfReview.submit', { thread: draft, text: input.getText() })
      : v.commands.executeCommand('editor.action.submitComment');
    await delay(500);
    if (!toolbar) shot('category');
    await v.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
    await submission;
    await delay(500);
  };
  const repository = v.extensions.getExtension('vscode.git')!.exports.getAPI(1).repositories[0];
  await repository.status();
  assert.ok(repository.state.workingTreeChanges.length, 'Git status loaded');
  await v.commands.executeCommand('git.openChange', doc.uri);
  for (
    let i = 0;
    i < 60 && !(v.window.tabGroups.activeTabGroup.activeTab?.input instanceof v.TabInputTextDiff);
    i++
  )
    await delay(100);
  await delay(1200);
  assert.ok(v.window.tabGroups.activeTabGroup.activeTab?.input instanceof v.TabInputTextDiff);
  assert.equal(r.base, undefined);
  const other = v.comments.createCommentController('otherReview', 'Other Review');
  other.commentingRangeProvider = {
    provideCommentingRanges: () => [new v.Range(0, 0, 3, 0)],
  };
  try {
    await submitAt(1, 'Should the discount apply to exactly ten items?');
  } finally {
    other.dispose();
  }
  assert.equal(r.base, 'HEAD');
  assert.equal(r.files.length, 1);
  const note = r.model.notes[0];
  const thread = [...api.ui.threads.values()][0];
  assert.equal(thread.range?.start.line, 1);
  const key = thread.uri.toString() + '#' + note.id;
  const expansions: v.CommentThreadCollapsibleState[] = [];
  api.ui.threads.set(
    key,
    new Proxy(thread, {
      set(target, property, value) {
        if (property === 'collapsibleState') expansions.push(value);
        return Reflect.set(target, property, value);
      },
    }),
  );
  try {
    await api.ui.open(r, note);
    assert.deepEqual(expansions, [], 'Opening an expanded thread must not trigger another expansion');
    thread.collapsibleState = v.CommentThreadCollapsibleState.Collapsed;
    await api.ui.open(r, note);
    assert.deepEqual(expansions, [v.CommentThreadCollapsibleState.Expanded]);
  } finally {
    api.ui.threads.set(key, thread);
  }
  await api.submit({ thread, text: 'Yes, the lower bound is inclusive.' });
  assert.equal(note.replies?.length, 1);
  assert.equal(api.ui.tree.badge?.value, 1);
  r.model.add('Add coverage for the discount threshold.', 'task');
  await v.commands.executeCommand('selfReview.files.focus');
  await v.commands.executeCommand('workbench.action.closePanel');
  await v.commands.executeCommand('notifications.clearAll');
  await delay(1200);
  shot('review');
  // Thread collapse and restore across source and diff tabs is a unit test: in the
  // extension host it depends on when VS Code delivers tab events.
  await api.ui.open(r, r.files[0]);
  await v.commands.executeCommand('workbench.action.focusActiveEditorGroup');
  await submitAt(2, 'Round to cents before returning the total.', 'gutter');
  assert.equal(r.model.notes.length, 3);
  assert.equal(api.ui.tree.badge?.value, 3);

  assert.ok(r.draft.exists, 'Autosaved before Finish');
  const reply = thread.comments[1];
  await v.commands.executeCommand('selfReview.edit', reply);
  assert.equal(thread.comments[1].mode, v.CommentMode.Editing);
  thread.comments[1].body = 'Confirmed by the product team.';
  await v.commands.executeCommand('selfReview.saveEdit', thread.comments[1]);
  assert.equal(note.replies?.[0].body, 'Confirmed by the product team.');
  const oldRange = { start: 2, end: 2, side: 'old' as const };
  const before = await r.content(r.files[0], 'old');
  assert.match(before[1], /return price/);
  r.model.add('Keep the original formula in a test.', 'task', 'pricing.ts', oldRange);
  r.model.add('Consider a currency type.', 'question', 'pricing.ts');
  const edit = new v.WorkspaceEdit();
  edit.insert(doc.uri, new v.Position(0, 0), '// Pricing\n');
  assert.ok(await v.workspace.applyEdit(edit));
  await doc.save();
  assert.equal(note.lineRange?.start, 3);
  await r.reload();
  assert.equal(note.stale, false);
  await r.flush();
  const restored = new Review(
    r.root,
    join(r.draft.dir, '../..'),
    () => {},
    (e) => {
      throw e;
    },
  );
  await restored.start(r.draft.xml);
  assert.equal(restored.model.notes.length, 5);
  assert.equal(restored.model.notes.find((n) => n.filePath)?.anchor?.lines[0], doc.lineAt(2).text);
  await api.ui.open(r, r.model.notes[1]);
  await delay(700);
  shot('discussion');
  await restored.end();
  await v.commands.executeCommand('selfReview.finish');
  assert.equal(api.ui.tree.badge, undefined);
  const output = join(r.root, 'review.xml');
  assert.equal(r.base, undefined);
  const prompt = (path: string) => `/self-review-apply "${path}"`;
  assert.equal(await v.env.clipboard.readText(), prompt('review.xml'));
  const custom = join(r.root, 'review with spaces.xml');
  writeFileSync(custom, readFileSync(output));
  await v.commands.executeCommand('selfReview.copyApplyPrompt', v.Uri.file(custom));
  assert.equal(await v.env.clipboard.readText(), prompt('review with spaces.xml'));
  const parsed = core.parseReviewXml(output);
  assert.equal(parsed.comments[0].lineRange?.start, 3);
  assert.equal(parsed.comments[0].replies?.length, 1);
  assert.equal(parsed.reviewLevelComments.length, 1);
  assert.ok(parsed.comments.some((c) => c.lineRange?.side === 'old' && c.lineRange.start === 2));
  assert.ok(parsed.comments.some((c) => !c.lineRange));
  assert.equal(parsed.comments[0].replies?.[0].body, 'Confirmed by the product team.');
  assert.ok(readFileSync(output, 'utf8').includes('urn:self-review:v3'));
  const schema = join(r.root, 'schema.xsd');
  writeFileSync(schema, readFileSync(join(__dirname, '../test/self-review-v3.xsd')));
  execFileSync('xmllint', ['--noout', '--schema', schema, output]);
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {
      cwd: r.root,
      encoding: 'utf8',
    }).trim();
  // Applying a suggestion keeps its own comment on the replacement line.
  const unapplied = readFileSync(path, 'utf8');
  const originalCode = linesOf(unapplied)[2];
  const proposedCode = originalCode.replace('10', '12');
  assert.notEqual(proposedCode, originalCode);
  await r.start();
  const finding = r.model.add('Raise the threshold.', 'bug', 'pricing.ts', {
    side: 'new',
    start: 3,
    end: 3,
  });
  finding.suggestion = { originalCode, proposedCode };
  await r.reload();
  const applied = () =>
    [...api.ui.threads.values()].find((t) => (t.comments[0] as Display).note === finding)!;
  assert.equal(applied().comments[0].contextValue, 'selfReviewApply');
  const loadedSession = r.session;
  await v.commands.executeCommand('selfReview.apply', applied().comments[0]);
  assert.equal(finding.outcome, 'Applied');
  await until(() => r.session !== loadedSession, 10_000, 'diff refresh after Apply');
  assert.equal(linesOf(readFileSync(path, 'utf8'))[2], proposedCode);
  assert.equal(finding.stale, false);
  assert.deepEqual(finding.lineRange, { side: 'new', start: 3, end: 3 });
  assert.equal(applied().label, undefined);
  assert.equal(applied().comments[0].contextValue, 'selfReview');
  await r.end();
  writeFileSync(path, unapplied);
  writeFileSync(join(r.root, 'other.ts'), 'before\n');
  git('add', 'other.ts');
  git('commit', '-qm', 'Other file');
  const base = git('rev-parse', 'HEAD');
  writeFileSync(join(r.root, 'other.ts'), 'after\n');
  git('commit', '-qam', 'Discount');
  const right = git('rev-parse', 'HEAD');
  git('commit', '--allow-empty', '-qm', 'Later');
  await repository.status();
  await v.commands.executeCommand('workbench.action.closeAllEditors');
  const originalUri = uriFor(r.root, 'pricing.ts', base);
  const modifiedUri = uriFor(r.root, 'pricing.ts', right);
  await v.commands.executeCommand('_workbench.openMultiDiffEditor', {
    title: 'Review commits',
    resources: [
      { originalUri, modifiedUri },
      { originalUri: uriFor(r.root, 'other.ts', base), modifiedUri: uriFor(r.root, 'other.ts', right) },
    ],
  });
  await delay(1500);
  shot('multi-toolbar');
  for (const uri of [originalUri, modifiedUri, uriFor(r.root, 'other.ts', right)]) {
    const ranges = await api.controller.commentingRangeProvider!.provideCommentingRanges(
      await v.workspace.openTextDocument(uri),
      new v.CancellationTokenSource().token,
    );
    assert.ok(
      ranges && (Array.isArray(ranges) ? ranges : ranges.ranges)?.length,
      'Multi-diff ranges for ' + uri,
    );
  }
  if (v.window.activeTextEditor?.document.uri.toString() === modifiedUri.toString()) {
    await submitAt(2, 'Keep this discount');
  } else {
    // Older hosts do not always expose a focused embedded editor to the test.
    const draft = api.controller.createCommentThread(modifiedUri, new v.Range(2, 0, 2, 0), []);
    const submission = api.submit({ thread: draft, text: 'Keep this discount' });
    await delay(500);
    await v.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
    await submission;
  }
  assert.equal(r.base, base);
  assert.equal(r.right, right);
  assert.equal(r.files.length, 2);
  assert.equal(r.model.notes[0].lineRange?.side, 'new');
  await api.ui.open(r, r.model.notes[0]);
  await delay(500);
  const tab = v.window.tabGroups.activeTabGroup.activeTab?.input;
  assert.ok(tab instanceof v.TabInputTextDiff);
  assert.equal(tab.modified.toString(), modifiedUri.toString());
  await r.end();

  // GitLens is not installed in the test host. Serve its revision URIs from Git.
  const empty = '0'.repeat(40) + '-';
  const changes = new v.EventEmitter<v.FileChangeEvent[]>();
  const show = (uri: v.Uri) => {
    const { ref } = JSON.parse(Buffer.from(uri.authority, 'hex').toString('utf8'));
    if (ref === empty) return Buffer.alloc(0);
    try {
      return execFileSync('git', ['show', ref + ':' + relative(r.root, uri.path)], {
        cwd: r.root,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } catch {
      throw v.FileSystemError.FileNotFound(uri);
    }
  };
  const denied = () => {
    throw v.FileSystemError.NoPermissions();
  };
  const gitlens = v.workspace.registerFileSystemProvider(
    'gitlens',
    {
      onDidChangeFile: changes.event,
      watch: () => new v.Disposable(() => {}),
      stat: (uri) => ({ type: v.FileType.File, ctime: 0, mtime: 0, size: show(uri).length }),
      readFile: show,
      readDirectory: denied,
      createDirectory: denied,
      writeFile: denied,
      delete: denied,
      rename: denied,
    },
    { isReadonly: true, isCaseSensitive: true },
  );
  const lens = (path: string, ref: string) =>
    v.Uri.from({
      scheme: 'gitlens',
      authority: Buffer.from(JSON.stringify({ ref, repoPath: r.root }), 'utf8').toString('hex'),
      path: v.Uri.file(join(r.root, path)).path,
      // GitLens adds a display query. Resolution must ignore it.
      query: JSON.stringify({ ref: ref.slice(0, 7) }),
    });
  const ranges = async (uri: v.Uri) => {
    const found = await api.controller.commentingRangeProvider!.provideCommentingRanges(
      await v.workspace.openTextDocument(uri),
      new v.CancellationTokenSource().token,
    );
    return (found && (Array.isArray(found) ? found : found.ranges)) ?? [];
  };
  const comment = async (uri: v.Uri, line: number, text: string) => {
    const draft = api.controller.createCommentThread(uri, new v.Range(line, 0, line, 0), []);
    const submission = api.submit({ thread: draft, text });
    await delay(500);
    await v.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
    await submission.catch((e) => {
      draft.dispose();
      throw e;
    });
    await delay(500);
    return r.model.notes.at(-1)!;
  };
  try {
    // One commit changes, adds and deletes a file.
    writeFileSync(join(r.root, 'other.ts'), 'after\nmore\n');
    writeFileSync(join(r.root, 'added.ts'), 'export const added = true;\n');
    git('add', 'other.ts', 'added.ts');
    git('rm', '-q', 'pricing.ts');
    git('commit', '-qm', 'Add file');
    const parent = git('rev-parse', 'HEAD~1');
    const commit = git('rev-parse', 'HEAD');
    // A branch name on the left side proves the review pins it to a commit.
    git('branch', 'gitlens-base', parent);
    const lensLeft = lens('other.ts', 'gitlens-base');
    const lensRight = lens('other.ts', commit);
    await v.commands.executeCommand('workbench.action.closeAllEditors');
    await v.commands.executeCommand('vscode.diff', lensLeft, lensRight, 'GitLens other.ts');
    // The canonical git: side is also visible. The thread must stay in the GitLens diff.
    await v.window.showTextDocument(uriFor(r.root, 'other.ts', parent), {
      viewColumn: v.ViewColumn.Beside,
      preserveFocus: true,
    });
    await delay(1500);
    for (const uri of [lensLeft, lensRight])
      assert.ok((await ranges(uri)).length, 'GitLens ranges for ' + uri);
    const lensNote = await comment(lensLeft, 0, 'Why change this value?');
    assert.equal(r.base, parent);
    assert.equal(r.right, commit);
    assert.equal(lensNote.filePath, 'other.ts');
    assert.equal(lensNote.lineRange?.side, 'old');
    assert.equal(api.ui.origins.get(lensNote)?.uri.toString(), lensLeft.toString());
    assert.ok(
      [...api.ui.threads.keys()].includes(lensLeft.toString() + '#' + lensNote.id),
      'GitLens thread stays on the GitLens URI',
    );
    await r.end();

    // GitLens opens "Changes in <sha>" with vscode.changes. Added and deleted
    // files have no URI on one side, and VS Code drops them from textDiffs.
    const otherLeft = lens('other.ts', parent);
    const added = lens('added.ts', commit);
    const deleted = lens('pricing.ts', parent);
    await v.commands.executeCommand('workbench.action.closeAllEditors');
    await v.commands.executeCommand('vscode.changes', 'Changes in ' + commit.slice(0, 7), [
      [lensRight, otherLeft, lensRight],
      [added, undefined, added],
      [deleted, deleted, undefined],
    ]);
    await delay(1500);
    for (const uri of [otherLeft, lensRight])
      assert.ok((await ranges(uri)).length, 'GitLens multi-diff ranges for ' + uri);
    assert.deepEqual(await ranges(added), [], 'Added GitLens file needs an active review');
    assert.deepEqual(await ranges(deleted), [], 'Deleted GitLens file needs an active review');
    const multiNote = await comment(lensRight, 1, 'Explain the extra line');
    assert.equal(r.base, parent);
    assert.equal(r.right, commit);
    assert.equal(multiNote.lineRange?.side, 'new');
    assert.equal(api.ui.origins.get(multiNote)?.uri.toString(), lensRight.toString());
    assert.ok(r.file('added.ts'), 'Added file is in the review');
    assert.ok((await ranges(added)).length, 'Added GitLens file ranges after review start');
    assert.ok((await ranges(deleted)).length, 'Deleted GitLens file ranges after review start');

    // A GitLens comparison marks a missing side with an empty ref. The empty
    // side gets no ranges. The other side must show the review's right side.
    git('branch', 'gitlens-head', commit);
    const blank = lens('added.ts', empty);
    const named = lens('added.ts', 'gitlens-head');
    await v.commands.executeCommand('vscode.diff', blank, named, 'GitLens added.ts');
    await delay(1500);
    assert.deepEqual(await ranges(blank), [], 'Empty GitLens side has no ranges');
    assert.ok((await ranges(named)).length, 'Added file at the review commit');
    writeFileSync(join(r.root, 'added.ts'), 'export const added = false;\n');
    git('commit', '-qam', 'Change added file');
    const later = lens('added.ts', git('rev-parse', 'HEAD'));
    await v.commands.executeCommand('vscode.diff', blank, later, 'GitLens added.ts later');
    await delay(1500);
    assert.deepEqual(await ranges(later), [], 'Added file at another commit has no ranges');
    // A deleted file must show the review's base on the left.
    const gone = lens('pricing.ts', empty);
    await v.commands.executeCommand('vscode.diff', deleted, gone, 'GitLens pricing.ts');
    await delay(1500);
    assert.ok((await ranges(deleted)).length, 'Deleted file at the review base');
    const older = lens('pricing.ts', base);
    await v.commands.executeCommand('vscode.diff', older, gone, 'GitLens pricing.ts older');
    await delay(1500);
    assert.deepEqual(await ranges(older), [], 'Deleted file at another commit has no ranges');

    // A GitLens diff of another commit pair fails with the GitLens message.
    const earlier = lens('other.ts', right);
    await v.commands.executeCommand('vscode.diff', lens('other.ts', base), earlier, 'GitLens earlier');
    await delay(1500);
    await assert.rejects(comment(earlier, 0, 'Another comparison'), /GitLens compares/);
    assert.equal(r.model.notes.length, 1);
    console.log('Self Review GitLens scenarios passed');
  } finally {
    await r.end();
    gitlens.dispose();
    changes.dispose();
  }

  // CI runs the packaged extension, whose `vscode` API object differs from this
  // test's, so notifications cannot be observed here. Unit tests cover the
  // messages; these scenarios check the state the extension leaves behind.
  const blob = (sha: string, path: string) =>
    execFileSync('git', ['show', sha + ':' + path], { cwd: r.root, encoding: 'utf8' });
  const activeTab = () => v.window.tabGroups.activeTabGroup.activeTab?.input;
  const inPreview = () => {
    const tab = activeTab();
    return tab instanceof v.TabInputWebview && /markdown\.preview/.test(tab.viewType);
  };
  /** True when the active tab shows `stop`: the overview preview, or the slice's diff. */
  const showing = (stop: GuideStop) => {
    const tab = activeTab(),
      slice = r.guide?.slice(stop);
    if (stop.kind === 'overview') return inPreview();
    if (!slice || !(tab instanceof v.TabInputTextDiff)) return false;
    const [left, right] = sides(r, slice.file);
    return tab.original.toString() === left.toString() && tab.modified.toString() === right.toString();
  };
  /** Runs a guide command, then waits until the active tab shows the current stop. */
  const go = async (command: string, ...args: unknown[]) => {
    await v.commands.executeCommand('selfReview.' + command, ...args);
    await until(() => r.guide?.current && showing(r.guide.current), 10_000, command + ' shows its stop');
  };
  const openGuide = async (path: string, ready: () => unknown, label: string) => {
    await v.commands.executeCommand('workbench.action.closeAllEditors');
    await v.commands.executeCommand('selfReview.openGuide', v.Uri.file(path));
    await until(ready, 10_000, label);
  };
  try {
    // A pinned commit pair: two distant changes in one file, a hunk no slice
    // claims, a file the guide does not list and a deletion.
    const numbered = Array.from({ length: 120 }, (_, i) => 'line ' + (i + 1));
    const writeGuided = () => writeFileSync(join(r.root, 'guided.ts'), numbered.join('\n') + '\n');
    writeGuided();
    writeFileSync(join(r.root, 'gone.ts'), 'export const gone = 1;\n');
    git('add', 'guided.ts', 'gone.ts');
    git('commit', '-qm', 'Guided base');
    const guidedBase = git('rev-parse', 'HEAD');
    numbered[1] = 'LINE 2';
    numbered[59] = 'line 60 changed';
    numbered[99] = 'line 100 changed';
    writeGuided();
    writeFileSync(join(r.root, 'unlisted.ts'), 'export const unlisted = true;\n');
    git('add', 'guided.ts', 'unlisted.ts');
    git('rm', '-q', 'gone.ts');
    git('commit', '-qm', 'Guided head');
    const guidedHead = git('rev-parse', 'HEAD');
    // The checkout moves on after the guide is written, in a commit and on disk.
    numbered[1] = 'Line 2 later';
    writeGuided();
    git('commit', '-qam', 'After the guide');
    numbered[0] = 'line 1 on disk';
    writeGuided();
    await repository.status();
    const guidePath = join(r.root, 'review.guide.xml');
    writeFileSync(
      guidePath,
      `<?xml version="1.0" encoding="UTF-8"?>
<guide xmlns="urn:self-review-guide:v2" base-sha="${guidedBase}" head-sha="${guidedHead}">
  <overview># Why it changed

![chart](https://example.invalid/chart.png) &lt;img src="https://example.invalid/pixel.png"&gt;

\`\`\`mermaid
graph TD
  A["&lt;b&gt;kept&lt;/b&gt;"] --> B
\`\`\`</overview>
  <group name="Casing">
    <rationale>Read the casing first.</rationale>
    <slice path="guided.ts" new-start="1" new-end="10"><description>Uppercases the second line.</description>
      <note line="2"><text>Shouting on purpose.</text><check>Is uppercase intended?</check></note>
      <note line="2"><text>A second note on the same line.</text><check>Is line 2 tested?</check></note>
      <note line="2" side="old"><text>The lowercase line goes.</text></note>
    </slice>
  </group>
  <group name="Tail">
    <rationale>Then the tail.</rationale>
    <slice path="guided.ts" new-start="95" new-end="105"><description>Changes line 100.</description>
      <note line="100"><text>The tail changes too.</text></note>
    </slice>
  </group>
  <group name="Removal">
    <rationale>Last, the removed module.</rationale>
    <slice path="gone.ts"><description>Deletes the old module.</description>
      <note line="1" side="old"><text>Nothing imports it now.</text></note>
    </slice>
  </group>
</guide>`,
    );
    const guideText = [
      'Why it changed',
      'Shouting on purpose.',
      'Is uppercase intended?',
      'A second note on the same line.',
      'Is line 2 tested?',
      'The lowercase line goes.',
      'The tail changes too.',
      'Nothing imports it now.',
    ];
    const guideBytes = readFileSync(guidePath);
    await openGuide(guidePath, inPreview, 'Overview opens in the Markdown preview');
    assert.ok(r.guide, 'Guide session started');
    assert.deepEqual([r.base, r.right], [guidedBase, guidedHead], 'The guide pins its commit pair');
    const overviewTab = activeTab();
    assert.ok(
      overviewTab instanceof v.TabInputWebview && /markdown\.preview/.test(overviewTab.viewType),
      'Overview opens in the Markdown preview',
    );
    assert.deepEqual(r.guide.current, { kind: 'overview' });
    // The overview loads nothing in the preview. The diagram stays readable as source.
    const overview = (await v.workspace.openTextDocument(overviewUri(r))).getText();
    assert.equal(
      overview,
      '# Why it changed\n\n\\![chart](https://example.invalid/chart.png) \\<img src="https://example.invalid/pixel.png">\n\n' +
        '```\ngraph TD\n  A["<b>kept</b>"] --> B\n```',
    );
    const render = (text: string) => v.commands.executeCommand<string>('markdown.api.render', text);
    // Tags and attributes that load a resource, and a diagram Mermaid would render (it loads `img:` shapes).
    const loads = (html: string) =>
      /<(img|iframe|frame|video|audio|source|picture|link|style|script|object|embed|image)\b|<[^>]*\s(src|srcset|poster)\s*=|class="mermaid"/i.test(
        html,
      );
    const html = await render(overview);
    assert.ok(!loads(html), html);
    assert.ok(html.includes('&lt;b&gt;kept&lt;/b&gt;'), html);
    assert.ok(
      loads(await render('![chart](https://example.invalid/chart.png)')),
      'The preview loads images',
    );
    // Code ends where the preview ends it, whatever the guide's Markdown does around it.
    for (const text of [
      '  ```\ncode\n```\n![y](https://example.invalid/y.png)\n```',
      'a ` b\n`<img src=https://example.invalid/i.png>` c',
      '\\`` <img src=https://example.invalid/e.png>',
      '| a | b |\n| - | - |\n| `x | <img src=https://example.invalid/t.png>` | y |',
      '```js`\n![x](https://example.invalid/x.png)\n```',
      '---\n```\n---\n![x](https://example.invalid/x.png)\n```',
      '$$\n```\n$$\n![x](https://example.invalid/x.png)\n```',
      '$`$<img src=https://example.invalid/m.png>`',
      '| a |\n| - |\n| c |\n```\n![x](https://example.invalid/x.png)\n```',
      '```mermaid\nflowchart TD\n  A@{ img: "https://example.invalid/a.png" }\n```',
      '::: mermaid\nflowchart TD\n  A@{ img: "https://example.invalid/a.png" }\n:::',
      '- ::: mermaid\n```\n:::\n![x](https://example.invalid/x.png)\n```',
      '<iframe src="https://example.invalid"></iframe><video src=x><link rel=stylesheet href=x><style>@import "x"</style>',
    ]) {
      const inert = await render(inertMarkdown(text));
      assert.ok(!loads(inert), text + '\n' + inert);
    }

    // Reading order: the overview, the chapters, then Everything else with the
    // unclaimed hunk of guided.ts and the unlisted file.
    const guide = r.guide;
    const order = guide.stops.map((stop) =>
      stop.kind === 'overview'
        ? 'Overview'
        : guide.chapters[stop.chapter].name + ': ' + pathOf(guide.slice(stop)!.file),
    );
    assert.deepEqual(order, [
      'Overview',
      'Casing: guided.ts',
      'Tail: guided.ts',
      'Removal: gone.ts',
      'Everything else: guided.ts',
      'Everything else: unlisted.ts',
    ]);
    const rest = guide.slice(guide.stops[4])!;
    assert.deepEqual(
      rest.hunkIndexes.map((i) => rest.file.hunks[i].newStart),
      [57],
      'Everything else holds the hunk at line 60',
    );
    const labels = (api.ui.getChildren() ?? []).map((n) => String(n.label));
    assert.deepEqual(labels, ['Overview', 'Casing', 'Tail', 'Removal', 'Everything else']);

    await go('guideNext');
    const diffTab = activeTab();
    assert.ok(diffTab instanceof v.TabInputTextDiff, 'Next stop opens a diff');
    assert.deepEqual(r.guide.current, { kind: 'slice', chapter: 0, slice: 0 });
    // Both sides show the pinned blobs, not the moved checkout.
    assert.equal(JSON.parse(diffTab.original.query).ref, guidedBase);
    assert.equal(JSON.parse(diffTab.modified.query).ref, guidedHead);
    assert.equal(
      (await v.workspace.openTextDocument(diffTab.original)).getText(),
      blob(guidedBase, 'guided.ts'),
    );
    assert.equal(
      (await v.workspace.openTextDocument(diffTab.modified)).getText(),
      blob(guidedHead, 'guided.ts'),
    );

    // Guide notes are read-only threads on the side and line they anchor to.
    const notes = api.guideNotes;
    const sideOf = (u: v.Uri) => {
      const tab = activeTab();
      if (!(tab instanceof v.TabInputTextDiff)) return u.toString();
      return u.toString() === tab.original.toString()
        ? 'left'
        : u.toString() === tab.modified.toString()
          ? 'right'
          : u.toString();
    };
    const placed = () =>
      [...notes.threads.values()].map((t) => [
        sideOf(t.uri),
        t.range?.start.line,
        t.comments.map((c) => c.body),
      ]);
    assert.deepEqual(placed(), [
      [
        'right',
        1,
        [
          'Shouting on purpose.\n\n☐ Is uppercase intended?',
          'A second note on the same line.\n\n☐ Is line 2 tested?',
        ],
      ],
      ['left', 1, ['The lowercase line goes.']],
    ]);
    for (const t of notes.threads.values()) {
      assert.equal(t.canReply, false);
      assert.equal(t.collapsibleState, v.CommentThreadCollapsibleState.Expanded);
    }
    const inView = (line: number) =>
      v.window.visibleTextEditors.some(
        (e) =>
          e.document.uri.toString() === diffTab.modified.toString() &&
          e.visibleRanges.some((range) => range.start.line <= line && line <= range.end.line),
      );
    await until(() => inView(0), 10_000, 'The first slice opens at its first owned hunk');
    shot('guide-first');

    // Of two checks at one line, only the toggled one changes. The note action
    // and the tree checkbox share one state.
    const checkStates = () => {
      const casing = (api.ui.getChildren() ?? []).find((n) => n.label === 'Casing');
      return casing?.children?.[0]?.children?.map((n) => [n.label, n.checkboxState]);
    };
    const { Checked, Unchecked } = v.TreeItemCheckboxState;
    assert.deepEqual(checkStates(), [
      ['Is uppercase intended?', Unchecked],
      ['Is line 2 tested?', Unchecked],
    ]);
    const first = [...notes.threads.values()];
    const disposed = new Set<v.CommentThread>();
    const spy = (t: v.CommentThread) => {
      const dispose = t.dispose;
      t.dispose = () => {
        disposed.add(t);
        dispose();
      };
    };
    first.forEach(spy);
    await v.commands.executeCommand('selfReview.guideCheck', first[0].comments[0]);
    assert.deepEqual(checkStates(), [
      ['Is uppercase intended?', Checked],
      ['Is line 2 tested?', Unchecked],
    ]);
    assert.deepEqual(
      first[0].comments.map((c) => c.contextValue),
      ['guideChecked', 'guideCheck'],
    );
    assert.equal(disposed.size, 0, 'A check updates threads in place');
    await v.commands.executeCommand('selfReview.guideUncheck', first[0].comments[0]);
    assert.equal(checkStates()?.[0][1], Unchecked);
    await v.commands.executeCommand('selfReview.guideCheck', first[0].comments[0]);

    // The next slice of the same file moves focus and replaces the guide threads.
    await go('guideNext');
    assert.deepEqual(r.guide.current, { kind: 'slice', chapter: 1, slice: 0 });
    assert.deepEqual(placed(), [['right', 99, ['The tail changes too.']]]);
    assert.ok(
      first.every((t) => disposed.has(t)),
      'Threads of the previous slice are disposed',
    );
    await until(() => inView(96), 10_000, 'The tail slice reveals its hunk');
    shot('guide-tail');

    // Reviewer feedback in a guide diff keeps its own threads while guide threads come and go.
    const tailNote = await comment(diffTab.modified, 99, 'Is the tail tested?');
    assert.deepEqual([tailNote.filePath, tailNote.lineRange?.side], ['guided.ts', 'new']);
    const reviewer = new Map(api.ui.threads);
    assert.equal(reviewer.size, 1);
    await api.submit({ thread: [...reviewer.values()][0], text: 'Yes, in tail.test.ts.' });
    reviewer.forEach(spy);

    // The deleted file shows its base blob on the left and nothing on the right.
    await go('guideNext');
    assert.deepEqual(r.guide.current, { kind: 'slice', chapter: 2, slice: 0 });
    const deletedTab = activeTab();
    assert.ok(deletedTab instanceof v.TabInputTextDiff);
    assert.equal(
      (await v.workspace.openTextDocument(deletedTab.original)).getText(),
      blob(guidedBase, 'gone.ts'),
    );
    assert.equal(deletedTab.modified.scheme, 'self-review-empty');
    assert.deepEqual(placed(), [['left', 0, ['Nothing imports it now.']]]);

    for (const stop of guide.stops.slice(4)) {
      await go('guideNext');
      assert.deepEqual(r.guide.current, stop);
    }
    // Back to the first slice: its check stayed done.
    for (let i = 0; i < 4; i++) await go('guidePrevious');
    assert.deepEqual(r.guide.current, { kind: 'slice', chapter: 0, slice: 0 });
    assert.deepEqual(
      [...notes.threads.values()][0].comments.map((c) => c.contextValue),
      ['guideChecked', 'guideCheck'],
    );
    await go('guidePrevious');
    assert.deepEqual(r.guide.current, { kind: 'overview' });
    assert.equal(notes.threads.size, 0, 'The overview clears guide threads');

    // A slice opened in a fresh diff still shows its own hunk, and closing the diff clears it.
    await v.commands.executeCommand('workbench.action.closeAllEditors');
    await go('openStop', r, { kind: 'slice', chapter: 1, slice: 0 });
    assert.equal(notes.threads.size, 1);
    await until(() => inView(96), 10_000, 'A fresh diff opens at the slice, not at the first change');
    await v.commands.executeCommand('workbench.action.closeAllEditors');
    await until(() => notes.threads.size === 0, 10_000, 'Closing the diff clears guide threads');
    assert.ok(
      [...reviewer].every(([key, t]) => !disposed.has(t) && api.ui.threads.get(key) === t),
      'Guide code leaves reviewer threads alone',
    );
    await go('openStop', r, { kind: 'slice', chapter: 0, slice: 0 });
    assert.equal(notes.threads.size, 2);

    // Finish writes only reviewer feedback and leaves the guide as it was.
    rmSync(output, { force: true });
    await v.commands.executeCommand('selfReview.finish');
    assert.equal(r.guide, undefined, 'Finish ends the guided review');
    assert.equal(notes.threads.size, 0, 'Ending the guide clears its threads');
    const guided = core.parseReviewXml(output);
    assert.deepEqual(
      guided.comments.map((c) => [c.filePath, c.body, c.replies?.map((x) => x.body)]),
      [['guided.ts', 'Is the tail tested?', ['Yes, in tail.test.ts.']]],
    );
    assert.equal(guided.reviewLevelComments.length, 0);
    const xml = readFileSync(output, 'utf8');
    for (const text of guideText) assert.ok(!xml.includes(text), 'Guide text in review.xml: ' + text);
    execFileSync('xmllint', ['--noout', '--schema', schema, output]);
    assert.ok(readFileSync(guidePath).equals(guideBytes), 'The guide file is unchanged');

    // Check state lives only in the session: reopening starts over.
    await openGuide(guidePath, inPreview, 'The reopened guide shows its overview');
    // Finish narrowed r.guide to undefined; read it again.
    const reopened = r.guide as Review['guide'];
    assert.ok(reopened && reopened !== guide, 'A new guide session');
    assert.deepEqual(checkStates(), [
      ['Is uppercase intended?', Unchecked],
      ['Is line 2 tested?', Unchecked],
    ]);
    assert.deepEqual(reopened.progress(), { done: 0, total: 2 });
    await r.end();
    console.log('Self Review guide navigation passed');

    // An ordinary review survives guides that cannot open, and a valid guide
    // that would replace it.
    const otherPath = join(r.root, 'other.ts');
    writeFileSync(otherPath, 'after\nmore\nordinary\n');
    await repository.status();
    await v.commands.executeCommand('workbench.action.closeAllEditors');
    await v.commands.executeCommand('git.openChange', v.Uri.file(otherPath));
    await until(() => activeTab() instanceof v.TabInputTextDiff, 10_000, 'The ordinary diff opens');
    const ordinary = await comment(v.Uri.file(otherPath), 2, 'Keep this ordinary comment.');
    assert.deepEqual([r.base, r.right, r.guide], ['HEAD', undefined, undefined]);
    const ordinaryThreads = new Map(api.ui.threads);
    assert.equal(ordinaryThreads.size, 1);
    const sha = guidedBase;
    const refused: [string, string, RegExp][] = [
      ['malformed.guide.xml', '<guide xmlns="urn:self-review-guide:v2"><group', /Invalid guide/],
      [
        'v1.guide.xml',
        `<guide xmlns="urn:self-review-guide:v1" base-sha="${sha}" head-sha="${sha}"></guide>`,
        /Invalid guide .*v2 schema/,
      ],
      [
        'remote.guide.xml',
        readFileSync(guidePath, 'utf8').replace(
          /base-sha="\w+" head-sha="\w+"/,
          `remote-url="https://github.com/o/r/pull/1" remote-base-sha="${sha}" remote-head-sha="${sha}"`,
        ),
        /PR\/MR snapshot/,
      ],
      ['review.guide.xml', '', /review is in progress/],
    ];
    for (const [name, xml, reason] of refused) {
      const path = join(r.root, name);
      if (xml) writeFileSync(path, xml);
      // The command resolves once the extension has refused the guide.
      await openGuide(path, () => true, name + ' is refused');
      // The same reader and start the command uses give the reason.
      const attempt = async () => {
        const { guide, source } = await readGuide(path, output);
        await r.startGuide(path, guide, source, api.reviews);
      };
      await assert.rejects(attempt(), reason, name);
      assert.deepEqual([r.base, r.right, r.guide], ['HEAD', undefined, undefined], name);
      assert.deepEqual(r.model.notes, [ordinary], name + ' keeps the comments');
      assert.deepEqual([...api.ui.threads], [...ordinaryThreads], name + ' keeps the threads');
    }
    rmSync(output, { force: true });
    await v.commands.executeCommand('selfReview.finish');
    assert.equal(r.base, undefined, 'The ordinary review finished');
    assert.deepEqual(
      core.parseReviewXml(output).comments.map((c) => [c.filePath, c.body]),
      [['other.ts', 'Keep this ordinary comment.']],
    );
    console.log('Self Review guide refusals passed');

    // Uncommitted guides carry the fingerprint the guide skill computes.
    const fingerprint = (args: string[], exclude: string[] = []) => {
      const run = (cmd: string[]) => execFileSync('git', cmd, { cwd: r.root });
      const parts = [
        run([
          ...['-c', 'core.quotePath=true', 'diff', '--no-color', '--no-ext-diff', '--no-textconv'],
          ...['--binary', '--full-index', '--no-renames', '--diff-algorithm=myers', '-U3'],
          ...['--src-prefix=a/', '--dst-prefix=b/', ...args],
        ]),
      ];
      if (!args.includes('--staged'))
        for (const path of run(['ls-files', '--others', '--exclude-standard', '-z'])
          .toString()
          .split('\0')
          .filter((p) => p && !exclude.includes(join(r.root, p))))
          parts.push(Buffer.from(String(run(['hash-object', '--', path])).trim() + ' ' + path + '\n'));
      return createHash('sha256').update(Buffer.concat(parts)).digest('hex');
    };
    const uncommitted = (attributes: string) => `<?xml version="1.0" encoding="UTF-8"?>
<guide xmlns="urn:self-review-guide:v2" ${attributes}>
  <group name="Other">
    <rationale>The only change.</rationale>
    <slice path="other.ts"><description>Rewrites the file.</description></slice>
  </group>
</guide>`;
    const head = git('rev-parse', 'HEAD');

    // A staged guide compares the index, not the different file on disk.
    writeFileSync(otherPath, 'staged\n');
    git('add', 'other.ts');
    writeFileSync(otherPath, 'on disk\n');
    const stagedPath = join(r.root, 'staged.guide.xml');
    writeFileSync(
      stagedPath,
      uncommitted(
        `git-diff-args="--staged" base-sha="${head}" diff-fingerprint="${fingerprint(['--staged', head])}"`,
      ),
    );
    const slice = () => activeTab() instanceof v.TabInputTextDiff;
    await openGuide(stagedPath, slice, 'A guide without overview opens its first slice');
    assert.deepEqual([r.base, r.right], [head, ''], 'A staged guide compares the index');
    const stagedTab = activeTab();
    assert.ok(stagedTab instanceof v.TabInputTextDiff, 'A guide without overview opens its first slice');
    assert.equal((await v.workspace.openTextDocument(stagedTab.modified)).getText(), 'staged\n');
    assert.equal(
      (await v.workspace.openTextDocument(stagedTab.original)).getText(),
      blob(head, 'other.ts'),
    );
    assert.equal(r.drift, false, 'A matching fingerprint does not warn');
    await r.end();

    // A working-tree guide warns once the tree changes, and keeps its comparison.
    const treePath = join(r.root, 'tree.guide.xml');
    writeFileSync(
      treePath,
      uncommitted(`base-sha="${head}" diff-fingerprint="${fingerprint([head], [treePath, output])}"`),
    );
    await openGuide(treePath, slice, 'A working-tree guide opens its first slice');
    assert.deepEqual([r.base, r.right], [head, undefined], 'A working-tree guide compares the disk');
    assert.equal(r.drift, false, 'A matching fingerprint does not warn');
    const session = r.guide;
    writeFileSync(otherPath, 'drifted\n');
    await repository.status();
    await until(() => r.drift, 10_000, 'The refresh found the drift');
    assert.deepEqual([r.base, r.right, r.guide], [head, undefined, session], 'The comparison stays');
    assert.ok(
      (await r.content(r.file('other.ts')!, 'new')).includes('drifted'),
      'The refreshed review shows the current disk',
    );
    console.log('Self Review guide sources passed');
  } finally {
    await r.end();
  }
  assert.equal(api.guideNotes.threads.size, 0, 'Ending the guide clears its threads');
  console.log('Self Review integration passed', v.version);
}

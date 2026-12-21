import * as v from 'vscode';
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { join, relative } from 'node:path';
import { writeFileSync, readFileSync } from 'node:fs';

import type { activate } from '../src/extension';
import { overviewUri, uriFor } from '../src/ui';
import { Review } from '../src/review';
import * as core from '@self-review/core';
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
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
  await v.window.showTextDocument(doc);
  await delay(400);
  assert.equal(thread.collapsibleState, v.CommentThreadCollapsibleState.Collapsed);
  shot('source');
  thread.collapsibleState = v.CommentThreadCollapsibleState.Expanded;
  api.ui.render();
  assert.equal(thread.collapsibleState, v.CommentThreadCollapsibleState.Expanded);
  thread.collapsibleState = v.CommentThreadCollapsibleState.Collapsed;
  await api.ui.open(r, r.files[0]);
  await delay(500);
  assert.equal(thread.collapsibleState, v.CommentThreadCollapsibleState.Expanded);
  shot('back');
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

  // A guide opens its overview first, then steps through its slices in tree order.
  // Two distant changes in one file belong to two chapters.
  const numbered = Array.from({ length: 120 }, (_, i) => 'line ' + (i + 1));
  writeFileSync(join(r.root, 'guided.ts'), numbered.join('\n') + '\n');
  git('add', 'guided.ts');
  git('commit', '-qm', 'Guided base');
  const guidedBase = git('rev-parse', 'HEAD');
  numbered[1] = 'LINE 2';
  numbered[99] = 'line 100 changed';
  writeFileSync(join(r.root, 'guided.ts'), numbered.join('\n') + '\n');
  git('commit', '-qam', 'Guided head');
  const guidePath = join(r.root, 'review.guide.xml');
  writeFileSync(
    guidePath,
    `<?xml version="1.0" encoding="UTF-8"?>
<guide xmlns="urn:self-review-guide:v2" base-sha="${guidedBase}" head-sha="${git('rev-parse', 'HEAD')}">
  <overview># Why it changed</overview>
  <group name="Casing">
    <rationale>Read the casing first.</rationale>
    <slice path="guided.ts" new-start="1" new-end="10"><description>Uppercases the second line.</description>
      <note line="2"><text>Shouting on purpose.</text><check>Is uppercase intended?</check></note>
      <note line="2"><text>A second note on the same line.</text></note>
      <note line="2" side="old"><text>The lowercase line goes.</text></note>
    </slice>
  </group>
  <group name="Tail">
    <rationale>Then the tail.</rationale>
    <slice path="guided.ts"><description>Changes line 100.</description>
      <note line="100"><text>The tail changes too.</text></note>
    </slice>
  </group>
</guide>`,
  );
  await v.commands.executeCommand('workbench.action.closeAllEditors');
  await v.commands.executeCommand('selfReview.openGuide', v.Uri.file(guidePath));
  await delay(1500);
  assert.ok(r.guide, 'Guide session started');
  try {
    const activeTab = () => v.window.tabGroups.activeTabGroup.activeTab?.input;
    const overviewTab = activeTab();
    assert.ok(
      overviewTab instanceof v.TabInputWebview && /markdown\.preview/.test(overviewTab.viewType),
      'Overview opens in the Markdown preview',
    );
    assert.deepEqual(r.guide.current, { kind: 'overview' });
    assert.equal((await v.workspace.openTextDocument(overviewUri(r))).getText(), '# Why it changed');
    const labels = (api.ui.getChildren() ?? []).map((n) => String(n.label));
    assert.deepEqual(labels.slice(0, 2), ['Overview', 'Casing']);
    await v.commands.executeCommand('selfReview.guideNext');
    await delay(1000);
    const diffTab = activeTab();
    assert.ok(diffTab instanceof v.TabInputTextDiff, 'Next stop opens a diff');
    assert.equal(diffTab.modified.fsPath, join(r.root, 'guided.ts'));
    assert.deepEqual(r.guide.current, { kind: 'slice', chapter: 0, slice: 0 });

    // Guide notes are read-only threads on the side and line they anchor to.
    const notes = api.guideNotes;
    const sideOf = (u: v.Uri) =>
      u.toString() === diffTab.original.toString()
        ? 'left'
        : u.toString() === diffTab.modified.toString()
          ? 'right'
          : u.toString();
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
        ['Shouting on purpose.\n\n☐ Is uppercase intended?', 'A second note on the same line.'],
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
    assert.ok(inView(0), 'The first slice opens at its first owned hunk');
    shot('guide-first');

    // Reviewer feedback keeps its own threads while guide threads come and go.
    r.model.add('Is the tail tested?', 'question', 'guided.ts', { side: 'new', start: 100, end: 100 });
    await delay(300);
    const reviewer = new Map(api.ui.threads);
    assert.equal(reviewer.size, 1);
    const disposed = new Set<v.CommentThread>();
    const spy = (t: v.CommentThread) => {
      const dispose = t.dispose;
      t.dispose = () => {
        disposed.add(t);
        dispose();
      };
    };
    reviewer.forEach(spy);
    const first = [...notes.threads.values()];
    first.forEach(spy);

    // The note's check action and the tree checkbox share one state.
    const checkNode = () => {
      const casing = (api.ui.getChildren() ?? []).find((n) => n.label === 'Casing');
      return casing?.children?.[0]?.children?.find((n) => n.label === 'Is uppercase intended?');
    };
    assert.equal(checkNode()?.checkboxState, v.TreeItemCheckboxState.Unchecked);
    assert.equal(first[0].comments[0].contextValue, 'guideCheck');
    await v.commands.executeCommand('selfReview.guideCheck', first[0].comments[0]);
    assert.equal(checkNode()?.checkboxState, v.TreeItemCheckboxState.Checked);
    assert.equal(first[0].comments[0].contextValue, 'guideChecked');
    assert.equal(disposed.size, 0, 'A check updates threads in place');
    await v.commands.executeCommand('selfReview.guideUncheck', first[0].comments[0]);
    assert.equal(checkNode()?.checkboxState, v.TreeItemCheckboxState.Unchecked);

    // The next slice of the same diff moves focus and replaces the guide threads.
    await v.commands.executeCommand('selfReview.guideNext');
    await delay(1000);
    assert.deepEqual(r.guide.current, { kind: 'slice', chapter: 1, slice: 0 });
    assert.deepEqual(placed(), [['right', 99, ['The tail changes too.']]]);
    assert.ok(
      first.every((t) => disposed.has(t)),
      'Threads of the previous slice are disposed',
    );
    assert.ok(inView(96), 'The tail slice reveals its hunk');
    shot('guide-tail');

    await v.commands.executeCommand('selfReview.guidePrevious');
    await delay(1000);
    await v.commands.executeCommand('selfReview.guidePrevious');
    await delay(1000);
    assert.deepEqual(r.guide.current, { kind: 'overview' });
    assert.equal(notes.threads.size, 0, 'The overview clears guide threads');

    // A slice opened in a fresh diff still shows its own hunk, and closing the diff clears it.
    await v.commands.executeCommand('workbench.action.closeAllEditors');
    await v.commands.executeCommand('selfReview.openStop', r, { kind: 'slice', chapter: 1, slice: 0 });
    await delay(1500);
    assert.equal(notes.threads.size, 1);
    assert.ok(inView(96), 'A fresh diff opens at the slice, not at the first change');
    await v.commands.executeCommand('workbench.action.closeAllEditors');
    await delay(500);
    assert.equal(notes.threads.size, 0, 'Closing the diff clears guide threads');
    assert.ok(
      [...reviewer].every(([key, t]) => !disposed.has(t) && api.ui.threads.get(key) === t),
      'Guide code leaves reviewer threads alone',
    );
    // The review ends below with this slice open.
    await v.commands.executeCommand('selfReview.openStop', r, { kind: 'slice', chapter: 0, slice: 0 });
    await delay(1000);
    assert.equal(notes.threads.size, 2);
    console.log('Self Review guide navigation passed');
  } finally {
    await r.end();
  }
  assert.equal(api.guideNotes.threads.size, 0, 'Ending the guide clears its threads');
  console.log('Self Review integration passed', v.version);
}

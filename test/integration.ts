import * as v from 'vscode';
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { writeFileSync, readFileSync } from 'node:fs';

import type { activate } from '../src/extension';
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
  const submitAt = async (line: number, body: string, record = false) => {
    const editor = v.window.activeTextEditor!;
    editor.selection = new v.Selection(line, 0, line, 0);
    const existing = new Set(v.workspace.textDocuments);
    await v.commands.executeCommand('workbench.action.focusActiveEditorGroup');
    await delay(200);
    await v.commands.executeCommand('workbench.action.addComment');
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
    if (record) shot('composer');
    const submission = v.commands.executeCommand('editor.action.submitComment');
    await delay(500);
    if (record) shot('category');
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
  await submitAt(1, 'Should the discount apply to exactly ten items?');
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
  r.model.add('Add coverage for the discount threshold.', 'task');
  await v.commands.executeCommand('selfReview.files.focus');
  await v.commands.executeCommand('workbench.action.closePanel');
  await v.commands.executeCommand('notifications.clearAll');
  await delay(1200);
  const shot = (name: string) => {
    if (process.env.SHOTS) {
      const windows = execFileSync('xwininfo', ['-root', '-tree'], { encoding: 'utf8' });
      const id = windows.match(/(0x[0-9a-f]+).*checkout.*[0-9]{4}x[0-9]{3}/i)?.[1];
      execFileSync('import', ['-window', id ?? 'root', join(process.env.SHOTS, name + '.png')]);
    }
  };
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
  await submitAt(2, 'Round to cents before returning the total.', true);
  assert.equal(r.model.notes.length, 3);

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
  const output = join(r.root, 'review.xml');
  assert.equal(r.base, undefined);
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
  console.log('Self Review integration passed', v.version);
}

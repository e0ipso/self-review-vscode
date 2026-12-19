import * as v from 'vscode';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { classifyGuideSource, loadGuideDocument, parseReviewXml } from '@self-review/core';
export const userConfig = join(homedir(), '.config', 'self-review', 'config.yaml');
export const projectConfig = (root: string) => join(root, '.self-review.yaml');
export async function openConfig(path: string) {
  await mkdir(dirname(path), { recursive: true });
  try {
    await writeFile(
      path,
      `# Self Review settings
# output-file: ./review.xml
# ignore:
#   - generated/
# max-files: 500
# max-total-lines: 100000
# categories:
#   - name: question
#     description: Clarification needed
#     color: "#805ad5"
`,
      { flag: 'wx' },
    );
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
  }
  await v.window.showTextDocument(v.Uri.file(path));
}
export async function pickXml() {
  return (await v.window.showOpenDialog({ filters: { XML: ['xml'] } }))?.[0];
}
export async function guide(root: string, uri?: v.Uri) {
  const path = (uri ?? (await pickXml()))?.fsPath;
  if (!path) return;
  try {
    classifyGuideSource(await loadGuideDocument(path), path);
  } catch {
    throw Error('Not a Self Review guide');
  }
  const app = v.workspace.getConfiguration('selfReview').get<string>('desktopPath') || 'self-review';
  const child = spawn(app, [path], { detached: true, stdio: 'ignore', cwd: root });
  child.on('spawn', () => child.unref());
  child.on('error', async (e) => {
    const command =
      process.platform === 'darwin'
        ? 'brew install --cask e0ipso/self-review/self-review'
        : 'brew install e0ipso/self-review/self-review';
    if (
      await v.window.showErrorMessage(
        'Could not launch Self Review (' + e.message + '). Set selfReview.desktopPath or run ' + command,
        'User guide',
      )
    )
      await v.env.openExternal(
        v.Uri.parse('https://github.com/e0ipso/self-review/blob/main/docs/user-guide.md'),
      );
  });
}

export async function copyApplyPrompt(path: string, published = false) {
  const saved = published ? `Review saved to ${path}. ` : '';
  const prompt = `/self-review-apply ${JSON.stringify(path)}`;
  try {
    await v.env.clipboard.writeText(prompt);
  } catch {
    void v.window.showWarningMessage(saved + 'Could not copy the apply prompt to the clipboard.');
    return;
  }
  void v.window.showInformationMessage(
    saved + 'Apply prompt copied. Paste it into your coding assistant.',
  );
}

export async function copySavedReviewPrompt(uri?: v.Uri) {
  const file = uri ?? (await pickXml());
  if (!file) return;
  if (file.scheme !== 'file') throw Error('Select a local review XML file.');
  parseReviewXml(file.fsPath);
  await copyApplyPrompt(file.fsPath);
}

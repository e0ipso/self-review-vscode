import * as v from 'vscode';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseReviewXml } from '@self-review/core';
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

/**
 * Returns `path` relative to the deepest root that contains it, with `/`
 * separators. Returns `path` unchanged when no root contains it.
 */
export function promptPath(path: string, roots: string[]) {
  const inside = roots
    .map((root) => relative(root, path))
    .filter((rel) => rel && !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep))
    .sort((a, b) => a.length - b.length)[0];
  return inside ? inside.split(sep).join('/') : path;
}

export async function copyApplyPrompt(path: string, roots: string[], published = false) {
  const shown = promptPath(path, roots);
  const saved = published ? ` Review saved to ${shown}.` : '';
  const prompt = `/self-review-apply ${JSON.stringify(shown)}`;
  try {
    await v.env.clipboard.writeText(prompt);
  } catch {
    void v.window.showWarningMessage('Could not copy the apply prompt to the clipboard.' + saved);
    return;
  }
  void v.window.showInformationMessage(
    'Apply prompt copied. Paste it into your coding assistant.' + saved,
  );
}

export async function copySavedReviewPrompt(roots: string[], uri?: v.Uri) {
  const file = uri ?? (await pickXml());
  if (!file) return;
  if (file.scheme !== 'file') throw Error('Select a local review XML file.');
  parseReviewXml(file.fsPath);
  await copyApplyPrompt(file.fsPath, roots);
}

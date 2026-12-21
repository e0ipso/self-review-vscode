const { setTimeout: delay } = require('node:timers/promises');
const { downloadAndUnzipVSCode, runTests } = require('@vscode/test-electron');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  { execFileSync } = require('node:child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'self-review-')),
  root = path.join(tmp, 'checkout');
fs.mkdirSync(root);
function git(...args) {
  execFileSync('git', args, { cwd: root });
}
git('init', '-q');
const file = path.join(root, 'pricing.ts');
fs.writeFileSync(file, 'function total(price: number, qty: number) {\n  return price * qty;\n}\n');
git('add', '.');
git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'Initial price');
fs.writeFileSync(
  file,
  'function total(price: number, qty: number) {\n  const discount = qty >= 10 ? 0.1 : 0;\n  return price * qty * (1 - discount);\n}\n',
);
const user = path.join(tmp, 'profile');
fs.mkdirSync(path.join(user, 'User'), { recursive: true });
fs.writeFileSync(
  path.join(user, 'User', 'settings.json'),
  JSON.stringify({
    'workbench.startupEditor': 'none',
    'chat.disableAIFeatures': true,
    'workbench.secondarySideBar.defaultVisibility': 'hidden',
    'editor.fontSize': 13,
    'workbench.tree.expandMode': 'singleClick',
    'telemetry.telemetryLevel': 'off',
    'editor.minimap.enabled': false,
    'workbench.colorTheme': 'Default Dark Modern',
    'git.openRepositoryInParentFolders': 'never',
    'diffEditor.useInlineViewWhenSpaceIsLimited': false,
    'window.zoomLevel': 0,
    'workbench.sideBar.location': 'left',
    'comments.openView': 'never',
    'window.titleBarStyle': 'custom',
    'workbench.tips.enabled': false,
  }),
);
// test-electron retries archive downloads, but version lookup happens before that loop.
async function resolveEditor() {
  if (process.env.CODE_BIN) return process.env.CODE_BIN;
  const version = process.env.VSCODE_VERSION || 'stable';
  for (let attempt = 1; ; attempt++) {
    try {
      return await downloadAndUnzipVSCode(version);
    } catch (error) {
      const transient = ['ETIMEDOUT', 'ECONNRESET', 'ENETUNREACH', 'EAI_AGAIN'];
      if (attempt >= 3 || !transient.includes(error.code)) throw error;
      console.warn(`VS Code ${version} lookup failed (${error.code}), retrying...`);
      await delay(1000 * attempt);
    }
  }
}

resolveEditor()
  .then((vscodeExecutablePath) =>
    runTests({
      vscodeExecutablePath,
      extensionDevelopmentPath: process.env.EXTENSION_PATH || process.cwd(),
      extensionTestsPath: path.resolve('dist/integration.js'),
      launchArgs: [
        root,
        '--user-data-dir=' + user,
        '--extensions-dir=' + path.join(tmp, 'extensions'),
        '--disable-workspace-trust',
        '--skip-welcome',
        '--skip-release-notes',
        '--disable-gpu',
        '--ozone-platform=x11',
        '--no-sandbox',
        '--disable-updates',
        '--disable-telemetry',
      ],
    }),
  )
  .then(() => fs.rmSync(tmp, { recursive: true }))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });

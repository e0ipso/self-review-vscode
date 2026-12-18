const fs = require('node:fs');
const path = require('node:path');
const coreRoot = path.resolve(__dirname, '../self-review');
const xmlDir = path.dirname(
  require.resolve('xmllint-wasm', { paths: [require.resolve('@self-review/core')] }),
);
const { metafile } = require('esbuild').buildSync({
  entryPoints: ['src/extension.ts', 'test/integration.ts'],
  outdir: 'dist',
  entryNames: '[name]',
  bundle: true,
  external: ['vscode', 'xmllint-wasm'],
  platform: 'node',
  target: 'node20',
  minify: true,
  metafile: true,
  legalComments: 'external',
});
// The XML worker resolves its WASM file relative to its own installed directory.
fs.cpSync(xmlDir, 'dist/node_modules/xmllint-wasm', { recursive: true });

// Linked packages resolve transitive dependencies from the sibling checkout.
// Collect notices from the actual bundle inputs across both node_modules trees.
const packages = new Set([xmlDir]);
for (const input of Object.keys(metafile.inputs)) {
  const match = input.match(/^(.*?node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  if (match) packages.add(match[1]);
}
const notices = [fs.readFileSync(path.join(coreRoot, 'LICENSE'), 'utf8')];
for (const dir of packages) {
  const { name, version } = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const file = fs.readdirSync(dir).find((x) => /^licen[cs]e|copying/i.test(x));
  const license = file
    ? fs.readFileSync(path.join(dir, file), 'utf8')
    : name === '@nodable/entities'
      ? fs.readFileSync(path.join(coreRoot, 'node_modules/fast-xml-parser/LICENSE'), 'utf8')
      : null;
  if (!license) throw Error('Missing license for ' + dir);
  notices.push(name + ' ' + version + '\n' + license);
}
fs.writeFileSync('dist/THIRD_PARTY_NOTICES.txt', notices.join('\n\n'));

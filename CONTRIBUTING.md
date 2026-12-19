# Contributing

## Development

Use Node 26 and Git. Until [#229](https://github.com/e0ipso/self-review/issues/229) ships, npm links core and types from a sibling checkout at `../self-review`. Use the self-review revision pinned in [the workflow](.github/workflows/test.yml) for review-level XML support. From a fresh checkout, run:

```sh
(cd ../self-review && npm ci --ignore-scripts && npm run build -w @self-review/types -w @self-review/config -w @self-review/core)
npm ci
```

After changing upstream sources, rebuild the affected packages and the extension. Press F5 to launch an Extension Development Host. Run `npm run check` and `npm test` for static checks and Vitest. The integration suite needs `xmllint` and a graphical session. Use `npm run integration` or the Linux CI command in `.github/workflows/test.yml`. Set `VSCODE_VERSION=1.97.2` for the minimum release line or `CODE_BIN` to an absolute VSCodium executable. Set `SHOTS` to an existing directory on X11 with ImageMagick and xwininfo for screenshots.

Run `npm run package`, then use **Extensions: Install from VSIX**. The VSIX bundles the extension and the XML validation worker.

CI checks out the two repositories side by side. The repository variable `SELF_REVIEW_REF` can override the pinned revision with another branch or commit containing #229. After the npm release, pin both dependencies to the released versions, remove the sibling checkout steps, and update the license and worker resolution in `build.cjs`.

## Releases

[semantic-release](https://semantic-release.gitbook.io/) publishes from `main` after the test job passes; see [`.releaserc.json`](.releaserc.json). It reads [Conventional Commits](https://www.conventionalcommits.org/) since the last tag: `fix:` makes a patch release, `feat:` a minor release, and `BREAKING CHANGE:` a major release. Other commits do not make a release. A release updates `package.json` and `CHANGELOG.md` in a `chore(release)` commit and tags it. It attaches the VSIX to a GitHub release. The `publish` job then publishes that VSIX to the VS Code Marketplace and Open VSX with trusted publishing (OIDC), so the repository stores no registry token. Both registries trust only `.github/workflows/test.yml` in the `release` environment. To preview the next version without publishing, run `npx semantic-release --dry-run --no-ci --plugins @semantic-release/commit-analyzer,@semantic-release/release-notes-generator`.

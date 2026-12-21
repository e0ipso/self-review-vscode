# kenkeep Index: extension

↑ Parent: [kenkeep](../index.md)

> kenkeep navigation: the injected body above is the root index node, the top-level catalog of branches and root-level leaves. Do not expect the whole knowledge base here; descend on demand. Read the root index node, pick one or more branches whose intent and tags match your task (several branches can be relevant), and read those branch `index.md` nodes. Descend further only where the task needs it, opening only the leaves you have confirmed are relevant. Follow each leaf's `relates_to` and `depends_on` cross edges to reach related leaves in other branches. You decide how deep to go per branch.

> This index only orients you; leaves hold the durable guidance. Open at least one relevant leaf before acting.

## Subfolders
_None._

## Conventions (how we build)
- Open [**Target VS Code ^1.97.0 as the minimum engine**](practice-minimum-vscode-version.md) to learn about: engines.vscode is ^1.97.0 because document paste and file-level comments became stable in 1.97. #vscode-api #compatibility
- Open [**Use native VS Code UI only; no webviews**](practice-native-ui-only.md) to learn about: Build the UI from the diff editor, Comments API, tree view, status bar and quick picks; no webview. #ui #architecture
- Open [**Use only stable VS Code APIs and menus**](practice-avoid-proposed-vscode-apis.md) to learn about: Proposed menus and APIs are off limits; avoid the isInDiffRightEditor when-clause key. #vscode-api #menus
- Open [**Keep README.md marketing-focused; put developer material in CONTRIBUTING.md**](practice-keep-readme-md-marketing-focused-put-developer-material-in-contributing-md.md) to learn about: README.md is a marketing page: no install steps, requirements notes or build detail. Build and release docs go in CONTRIBUTING.md. #docs #readme #marketing
- Open [**Use conventional VS Code extension technologies and patterns**](practice-use-conventional-vs-code-extension-technologies-and-patterns.md) to learn about: Prefer established VS Code extension tooling and implementation strategies when choosing how to build a feature. #architecture #tooling

## Components (what exists)
- Open [**Extension module layout**](map-extension-modules.md) to learn about: Responsibilities of the extension's modules, from ReviewController to the native guide modules. #architecture #modules

## By topic

### #architecture
- Open [**Use native VS Code UI only; no webviews**](practice-native-ui-only.md) — Build the UI from the diff editor, Comments API, tree view, status bar and quick picks; no webview.
- Open [**Delegate review work to @self-review/core; never reimplement it**](../review/practice-use-core-for-review-work.md) — Diff loading, XML, publication, config loading and Apply all go through @self-review/core.
- Open [**Extension module layout**](map-extension-modules.md) — Responsibilities of the extension's modules, from ReviewController to the native guide modules.
### #vscode-api
- Open [**Target VS Code ^1.97.0 as the minimum engine**](practice-minimum-vscode-version.md) — engines.vscode is ^1.97.0 because document paste and file-level comments became stable in 1.97.
- Open [**Use only stable VS Code APIs and menus**](practice-avoid-proposed-vscode-apis.md) — Proposed menus and APIs are off limits; avoid the isInDiffRightEditor when-clause key.
- Open [**VS Code git diff URI pairs and how they map to a diff base**](../review/map-vscode-git-diff-uris.md) — Which URI pair the built-in git extension opens for each SCM view, and what base each implies.
### #compatibility
- Open [**Target VS Code ^1.97.0 as the minimum engine**](practice-minimum-vscode-version.md) — engines.vscode is ^1.97.0 because document paste and file-level comments became stable in 1.97.
### #docs
- Open [**Keep README.md marketing-focused; put developer material in CONTRIBUTING.md**](practice-keep-readme-md-marketing-focused-put-developer-material-in-contributing-md.md) — README.md is a marketing page: no install steps, requirements notes or build detail. Build and release docs go in CONTRIBUTING.md.
### #marketing
- Open [**Keep README.md marketing-focused; put developer material in CONTRIBUTING.md**](practice-keep-readme-md-marketing-focused-put-developer-material-in-contributing-md.md) — README.md is a marketing page: no install steps, requirements notes or build detail. Build and release docs go in CONTRIBUTING.md.
### #menus
- Open [**Use only stable VS Code APIs and menus**](practice-avoid-proposed-vscode-apis.md) — Proposed menus and APIs are off limits; avoid the isInDiffRightEditor when-clause key.
### #modules
- Open [**Extension module layout**](map-extension-modules.md) — Responsibilities of the extension's modules, from ReviewController to the native guide modules.
### #readme
- Open [**Keep README.md marketing-focused; put developer material in CONTRIBUTING.md**](practice-keep-readme-md-marketing-focused-put-developer-material-in-contributing-md.md) — README.md is a marketing page: no install steps, requirements notes or build detail. Build and release docs go in CONTRIBUTING.md.
### #tooling
- Open [**Test with Vitest units, test-electron integration and a version matrix**](../testing/practice-testing-strategy.md) — Unit tests use Vitest and real git; integration runs in @vscode/test-electron and validates output against the v3 XSD.
- Open [**Headless editor focus in packaged extension tests**](../testing/map-headless-editor-focus-in-packaged-extension-tests.md) — The Linux integration host uses a window manager inside Xvfb so Submit reaches the native comment editor.
- Open [**Use conventional VS Code extension technologies and patterns**](practice-use-conventional-vs-code-extension-technologies-and-patterns.md) — Prefer established VS Code extension tooling and implementation strategies when choosing how to build a feature.
### #ui
- Open [**Use native VS Code UI only; no webviews**](practice-native-ui-only.md) — Build the UI from the diff editor, Comments API, tree view, status bar and quick picks; no webview.
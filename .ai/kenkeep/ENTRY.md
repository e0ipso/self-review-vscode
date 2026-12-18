---
schema_version: 3
nodes_hash: 'sha256:47faa2c0a7a5db1c427066dbdec2dd3756b657797b14443bcaa7639f546bfa41'
node_count: 19
---
# kenkeep

> kenkeep navigation: the injected body above is the root index node, the top-level catalog of branches and root-level leaves. Do not expect the whole knowledge base here; descend on demand. Read the root index node, pick one or more branches whose intent and tags match your task (several branches can be relevant), and read those branch `index.md` nodes. Descend further only where the task needs it, opening only the leaves you have confirmed are relevant. Follow each leaf's `relates_to` and `depends_on` cross edges to reach related leaves in other branches. You decide how deep to go per branch.

## Branches
_None._

## Conventions (how we build)
- Open [**Delegate review work to @self-review/core; never reimplement it**](nodes/practice-use-core-for-review-work.md) to learn about: Diff loading, XML, publication, config loading and Apply all go through @self-review/core. #core #architecture
- Open [**Follow self-review's runtime security rules**](nodes/practice-security-runtime-rules.md) to learn about: Spawn with argv arrays, write reviews only via publishReview, treat review content as untrusted, no network. #security
- Open [**Keep the comment model as the source of truth, not VS Code threads**](nodes/practice-comment-model-is-source-of-truth.md) to learn about: VS Code comment threads are a disposable view of CommentModel; the model owns thread.range. #comments #architecture
- Open [**Key comment thread caches on the full URI string**](nodes/practice-key-thread-caches-on-full-uri.md) to learn about: Include the URI query in thread cache keys; keying on file names causes collisions between diff sides. #comments #gotcha
- Open [**Open diffs side by side; inline mode blocks original-side comments**](nodes/practice-original-side-comments-need-side-by-side.md) to learn about: VS Code disables original-side commenting in inline diff mode, so open diffs with renderSideBySide true. #comments #diff #gotcha
- Open [**Store image attachments in workspace storage, not the repository**](nodes/practice-store-attachments-in-workspace-storage.md) to learn about: VS Code renders local images only from specific roots, so attachments live under context.storageUri. #attachments #images #gotcha
- Open [**Take settings from VS Code and self-review YAML; add no settings screen**](nodes/practice-settings-mapping.md) to learn about: Visual keys come from VS Code settings, review keys from the self-review YAML files; one VS Code setting. #config #settings
- Open [**Target VS Code ^1.97.0 as the minimum engine**](nodes/practice-minimum-vscode-version.md) to learn about: engines.vscode is ^1.97.0 because document paste and file-level comments became stable in 1.97. #vscode-api #compatibility
- Open [**Test with Vitest units, test-electron integration and a version matrix**](nodes/practice-testing-strategy.md) to learn about: Unit tests use Vitest and real git; integration runs in @vscode/test-electron and validates output against the v3 XSD. #testing #tooling
- Open [**Track comment anchor ranges in the extension; VS Code does not report moves**](nodes/practice-track-anchor-ranges-in-extension.md) to learn about: VS Code moves threads on screen after edits but never sends the new range back; AnchorTracker must. #anchors #comments #gotcha
- Open [**Use native VS Code UI only; no webviews**](nodes/practice-native-ui-only.md) to learn about: Build the UI from the diff editor, Comments API, tree view, status bar and quick picks; no webview. #ui #architecture
- Open [**Use only stable VS Code APIs and menus**](nodes/practice-avoid-proposed-vscode-apis.md) to learn about: Proposed menus and APIs are off limits; avoid the isInDiffRightEditor when-clause key. #vscode-api #menus

## Components (what exists)
- Open [**@self-review/core APIs used by the extension**](nodes/map-core-api-surface.md) to learn about: Which @self-review/core exports cover sessions, diffs, config, publishing, resume, Apply, paths and guides. #core #api
- Open [**Comment anchors and stale-comment conversion**](nodes/map-anchors-and-stale-comments.md) to learn about: How line comments are anchored, when they go stale, and how Finish converts stale ones. #anchors #comments
- Open [**Comment kinds, categories and the submit flow**](nodes/map-comment-kinds-and-submit.md) to learn about: Line, file-level and review-level comments; category quick pick on submit; suggestions and Apply. #comments #review
- Open [**Extension module layout**](nodes/map-extension-modules.md) to learn about: Responsibilities of the extension's modules, from ReviewController to GuideLauncher. #architecture #modules
- Open [**Guide launcher for the self-review desktop app**](nodes/map-guide-launcher.md) to learn about: selfReview.openGuide validates a guide with core and launches the desktop app, found via setting or PATH. #guide #desktop
- Open [**Review lifecycle, source widening and diff reloads**](nodes/map-review-lifecycle-and-widening.md) to learn about: How a review starts, widens its single git diff base, reloads the authoritative diff, and finishes. #review #lifecycle #diff
- Open [**VS Code git diff URI pairs and how they map to a diff base**](nodes/map-vscode-git-diff-uris.md) to learn about: Which URI pair the built-in git extension opens for each SCM view, and what base each implies. #diff #git #vscode-api

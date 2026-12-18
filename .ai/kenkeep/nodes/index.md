---
okf_version: '0.1'
---
# kenkeep Index

> kenkeep navigation: the injected body above is the root index node, the top-level catalog of branches and root-level leaves. Do not expect the whole knowledge base here; descend on demand. Read the root index node, pick one or more branches whose intent and tags match your task (several branches can be relevant), and read those branch `index.md` nodes. Descend further only where the task needs it, opening only the leaves you have confirmed are relevant. Follow each leaf's `relates_to` and `depends_on` cross edges to reach related leaves in other branches. You decide how deep to go per branch.

> This index only orients you; leaves hold the durable guidance. Open at least one relevant leaf before acting.

## Subfolders
_None._

## Conventions (how we build)
- Open [**Delegate review work to @self-review/core; never reimplement it**](practice-use-core-for-review-work.md) to learn about: Diff loading, XML, publication, config loading and Apply all go through @self-review/core. #core #architecture
- Open [**Follow self-review's runtime security rules**](practice-security-runtime-rules.md) to learn about: Spawn with argv arrays, write reviews only via publishReview, treat review content as untrusted, no network. #security
- Open [**Keep the comment model as the source of truth, not VS Code threads**](practice-comment-model-is-source-of-truth.md) to learn about: VS Code comment threads are a disposable view of CommentModel; the model owns thread.range. #comments #architecture
- Open [**Key comment thread caches on the full URI string**](practice-key-thread-caches-on-full-uri.md) to learn about: Include the URI query in thread cache keys; keying on file names causes collisions between diff sides. #comments #gotcha
- Open [**Open diffs side by side; inline mode blocks original-side comments**](practice-original-side-comments-need-side-by-side.md) to learn about: VS Code disables original-side commenting in inline diff mode, so open diffs with renderSideBySide true. #comments #diff #gotcha
- Open [**Store image attachments in workspace storage, not the repository**](practice-store-attachments-in-workspace-storage.md) to learn about: VS Code renders local images only from specific roots, so attachments live under context.storageUri. #attachments #images #gotcha
- Open [**Take settings from VS Code and self-review YAML; add no settings screen**](practice-settings-mapping.md) to learn about: Visual keys come from VS Code settings, review keys from the self-review YAML files; one VS Code setting. #config #settings
- Open [**Target VS Code ^1.97.0 as the minimum engine**](practice-minimum-vscode-version.md) to learn about: engines.vscode is ^1.97.0 because document paste and file-level comments became stable in 1.97. #vscode-api #compatibility
- Open [**Test with Vitest units, test-electron integration and a version matrix**](practice-testing-strategy.md) to learn about: Unit tests use Vitest and real git; integration runs in @vscode/test-electron and validates output against the v3 XSD. #testing #tooling
- Open [**Track comment anchor ranges in the extension; VS Code does not report moves**](practice-track-anchor-ranges-in-extension.md) to learn about: VS Code moves threads on screen after edits but never sends the new range back; AnchorTracker must. #anchors #comments #gotcha
- Open [**Use native VS Code UI only; no webviews**](practice-native-ui-only.md) to learn about: Build the UI from the diff editor, Comments API, tree view, status bar and quick picks; no webview. #ui #architecture
- Open [**Use only stable VS Code APIs and menus**](practice-avoid-proposed-vscode-apis.md) to learn about: Proposed menus and APIs are off limits; avoid the isInDiffRightEditor when-clause key. #vscode-api #menus

## Components (what exists)
- Open [**@self-review/core APIs used by the extension**](map-core-api-surface.md) to learn about: Which @self-review/core exports cover sessions, diffs, config, publishing, resume, Apply, paths and guides. #core #api
- Open [**Comment anchors and stale-comment conversion**](map-anchors-and-stale-comments.md) to learn about: How line comments are anchored, when they go stale, and how Finish converts stale ones. #anchors #comments
- Open [**Comment kinds, categories and the submit flow**](map-comment-kinds-and-submit.md) to learn about: Line, file-level and review-level comments; category quick pick on submit; suggestions and Apply. #comments #review
- Open [**Extension module layout**](map-extension-modules.md) to learn about: Responsibilities of the extension's modules, from ReviewController to GuideLauncher. #architecture #modules
- Open [**Guide launcher for the self-review desktop app**](map-guide-launcher.md) to learn about: selfReview.openGuide validates a guide with core and launches the desktop app, found via setting or PATH. #guide #desktop
- Open [**Review lifecycle, source widening and diff reloads**](map-review-lifecycle-and-widening.md) to learn about: How a review starts, widens its single git diff base, reloads the authoritative diff, and finishes. #review #lifecycle #diff
- Open [**VS Code git diff URI pairs and how they map to a diff base**](map-vscode-git-diff-uris.md) to learn about: Which URI pair the built-in git extension opens for each SCM view, and what base each implies. #diff #git #vscode-api

## By topic

### #comments
- Open [**Key comment thread caches on the full URI string**](practice-key-thread-caches-on-full-uri.md) — Include the URI query in thread cache keys; keying on file names causes collisions between diff sides.
- Open [**Track comment anchor ranges in the extension; VS Code does not report moves**](practice-track-anchor-ranges-in-extension.md) — VS Code moves threads on screen after edits but never sends the new range back; AnchorTracker must.
- Open [**Comment anchors and stale-comment conversion**](map-anchors-and-stale-comments.md) — How line comments are anchored, when they go stale, and how Finish converts stale ones.
### #architecture
- Open [**Delegate review work to @self-review/core; never reimplement it**](practice-use-core-for-review-work.md) — Diff loading, XML, publication, config loading and Apply all go through @self-review/core.
- Open [**Extension module layout**](map-extension-modules.md) — Responsibilities of the extension's modules, from ReviewController to GuideLauncher.
- Open [**Keep the comment model as the source of truth, not VS Code threads**](practice-comment-model-is-source-of-truth.md) — VS Code comment threads are a disposable view of CommentModel; the model owns thread.range.
### #gotcha
- Open [**Key comment thread caches on the full URI string**](practice-key-thread-caches-on-full-uri.md) — Include the URI query in thread cache keys; keying on file names causes collisions between diff sides.
- Open [**Open diffs side by side; inline mode blocks original-side comments**](practice-original-side-comments-need-side-by-side.md) — VS Code disables original-side commenting in inline diff mode, so open diffs with renderSideBySide true.
- Open [**Track comment anchor ranges in the extension; VS Code does not report moves**](practice-track-anchor-ranges-in-extension.md) — VS Code moves threads on screen after edits but never sends the new range back; AnchorTracker must.
### #diff
- Open [**Open diffs side by side; inline mode blocks original-side comments**](practice-original-side-comments-need-side-by-side.md) — VS Code disables original-side commenting in inline diff mode, so open diffs with renderSideBySide true.
- Open [**Review lifecycle, source widening and diff reloads**](map-review-lifecycle-and-widening.md) — How a review starts, widens its single git diff base, reloads the authoritative diff, and finishes.
- Open [**VS Code git diff URI pairs and how they map to a diff base**](map-vscode-git-diff-uris.md) — Which URI pair the built-in git extension opens for each SCM view, and what base each implies.
### #vscode-api
- Open [**Target VS Code ^1.97.0 as the minimum engine**](practice-minimum-vscode-version.md) — engines.vscode is ^1.97.0 because document paste and file-level comments became stable in 1.97.
- Open [**Use only stable VS Code APIs and menus**](practice-avoid-proposed-vscode-apis.md) — Proposed menus and APIs are off limits; avoid the isInDiffRightEditor when-clause key.
- Open [**VS Code git diff URI pairs and how they map to a diff base**](map-vscode-git-diff-uris.md) — Which URI pair the built-in git extension opens for each SCM view, and what base each implies.
### #anchors
- Open [**Comment anchors and stale-comment conversion**](map-anchors-and-stale-comments.md) — How line comments are anchored, when they go stale, and how Finish converts stale ones.
- Open [**Track comment anchor ranges in the extension; VS Code does not report moves**](practice-track-anchor-ranges-in-extension.md) — VS Code moves threads on screen after edits but never sends the new range back; AnchorTracker must.
### #core
- Open [**@self-review/core APIs used by the extension**](map-core-api-surface.md) — Which @self-review/core exports cover sessions, diffs, config, publishing, resume, Apply, paths and guides.
- Open [**Delegate review work to @self-review/core; never reimplement it**](practice-use-core-for-review-work.md) — Diff loading, XML, publication, config loading and Apply all go through @self-review/core.
### #review
- Open [**Comment kinds, categories and the submit flow**](map-comment-kinds-and-submit.md) — Line, file-level and review-level comments; category quick pick on submit; suggestions and Apply.
- Open [**Review lifecycle, source widening and diff reloads**](map-review-lifecycle-and-widening.md) — How a review starts, widens its single git diff base, reloads the authoritative diff, and finishes.
### #api
- Open [**@self-review/core APIs used by the extension**](map-core-api-surface.md) — Which @self-review/core exports cover sessions, diffs, config, publishing, resume, Apply, paths and guides.
### #attachments
- Open [**Store image attachments in workspace storage, not the repository**](practice-store-attachments-in-workspace-storage.md) — VS Code renders local images only from specific roots, so attachments live under context.storageUri.
### #compatibility
- Open [**Target VS Code ^1.97.0 as the minimum engine**](practice-minimum-vscode-version.md) — engines.vscode is ^1.97.0 because document paste and file-level comments became stable in 1.97.
### #config
- Open [**Take settings from VS Code and self-review YAML; add no settings screen**](practice-settings-mapping.md) — Visual keys come from VS Code settings, review keys from the self-review YAML files; one VS Code setting.
### #desktop
- Open [**Guide launcher for the self-review desktop app**](map-guide-launcher.md) — selfReview.openGuide validates a guide with core and launches the desktop app, found via setting or PATH.
### #git
- Open [**VS Code git diff URI pairs and how they map to a diff base**](map-vscode-git-diff-uris.md) — Which URI pair the built-in git extension opens for each SCM view, and what base each implies.
### #guide
- Open [**Guide launcher for the self-review desktop app**](map-guide-launcher.md) — selfReview.openGuide validates a guide with core and launches the desktop app, found via setting or PATH.
### #images
- Open [**Store image attachments in workspace storage, not the repository**](practice-store-attachments-in-workspace-storage.md) — VS Code renders local images only from specific roots, so attachments live under context.storageUri.
### #lifecycle
- Open [**Review lifecycle, source widening and diff reloads**](map-review-lifecycle-and-widening.md) — How a review starts, widens its single git diff base, reloads the authoritative diff, and finishes.
### #menus
- Open [**Use only stable VS Code APIs and menus**](practice-avoid-proposed-vscode-apis.md) — Proposed menus and APIs are off limits; avoid the isInDiffRightEditor when-clause key.
### #modules
- Open [**Extension module layout**](map-extension-modules.md) — Responsibilities of the extension's modules, from ReviewController to GuideLauncher.
### #security
- Open [**Follow self-review's runtime security rules**](practice-security-runtime-rules.md) — Spawn with argv arrays, write reviews only via publishReview, treat review content as untrusted, no network.
### #settings
- Open [**Take settings from VS Code and self-review YAML; add no settings screen**](practice-settings-mapping.md) — Visual keys come from VS Code settings, review keys from the self-review YAML files; one VS Code setting.
### #testing
- Open [**Test with Vitest units, test-electron integration and a version matrix**](practice-testing-strategy.md) — Unit tests use Vitest and real git; integration runs in @vscode/test-electron and validates output against the v3 XSD.
### #tooling
- Open [**Test with Vitest units, test-electron integration and a version matrix**](practice-testing-strategy.md) — Unit tests use Vitest and real git; integration runs in @vscode/test-electron and validates output against the v3 XSD.
### #ui
- Open [**Use native VS Code UI only; no webviews**](practice-native-ui-only.md) — Build the UI from the diff editor, Comments API, tree view, status bar and quick picks; no webview.

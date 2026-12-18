---
schema_version: 3
nodes_hash: 'sha256:47faa2c0a7a5db1c427066dbdec2dd3756b657797b14443bcaa7639f546bfa41'
node_count: 19
---
# kenkeep Graph

Total nodes: 19

## map-anchors-and-stale-comments

- **kind:** map
- **title:** Comment anchors and stale-comment conversion
- **path:** map-anchors-and-stale-comments.md
- **tags:** anchors, comments
- **derived_from:** PRD.md

## map-comment-kinds-and-submit

- **kind:** map
- **title:** Comment kinds, categories and the submit flow
- **path:** map-comment-kinds-and-submit.md
- **tags:** comments, review
- **derived_from:** PRD.md

## map-core-api-surface

- **kind:** map
- **title:** @self-review/core APIs used by the extension
- **path:** map-core-api-surface.md
- **tags:** core, api
- **derived_from:** PRD.md

## map-extension-modules

- **kind:** map
- **title:** Extension module layout
- **path:** map-extension-modules.md
- **tags:** architecture, modules
- **derived_from:** PRD.md

## map-guide-launcher

- **kind:** map
- **title:** Guide launcher for the self-review desktop app
- **path:** map-guide-launcher.md
- **tags:** guide, desktop
- **derived_from:** PRD.md

## map-review-lifecycle-and-widening

- **kind:** map
- **title:** Review lifecycle, source widening and diff reloads
- **path:** map-review-lifecycle-and-widening.md
- **tags:** review, lifecycle, diff
- **derived_from:** PRD.md

## map-vscode-git-diff-uris

- **kind:** map
- **title:** VS Code git diff URI pairs and how they map to a diff base
- **path:** map-vscode-git-diff-uris.md
- **tags:** diff, git, vscode-api
- **derived_from:** PRD.md

## practice-avoid-proposed-vscode-apis

- **kind:** practice
- **title:** Use only stable VS Code APIs and menus
- **path:** practice-avoid-proposed-vscode-apis.md
- **tags:** vscode-api, menus
- **derived_from:** PRD.md

## practice-comment-model-is-source-of-truth

- **kind:** practice
- **title:** Keep the comment model as the source of truth, not VS Code threads
- **path:** practice-comment-model-is-source-of-truth.md
- **tags:** comments, architecture
- **derived_from:** PRD.md

## practice-key-thread-caches-on-full-uri

- **kind:** practice
- **title:** Key comment thread caches on the full URI string
- **path:** practice-key-thread-caches-on-full-uri.md
- **tags:** comments, gotcha
- **derived_from:** PRD.md

## practice-minimum-vscode-version

- **kind:** practice
- **title:** Target VS Code ^1.97.0 as the minimum engine
- **path:** practice-minimum-vscode-version.md
- **tags:** vscode-api, compatibility
- **derived_from:** PRD.md

## practice-native-ui-only

- **kind:** practice
- **title:** Use native VS Code UI only; no webviews
- **path:** practice-native-ui-only.md
- **tags:** ui, architecture
- **derived_from:** PRD.md

## practice-original-side-comments-need-side-by-side

- **kind:** practice
- **title:** Open diffs side by side; inline mode blocks original-side comments
- **path:** practice-original-side-comments-need-side-by-side.md
- **tags:** comments, diff, gotcha
- **derived_from:** PRD.md

## practice-security-runtime-rules

- **kind:** practice
- **title:** Follow self-review's runtime security rules
- **path:** practice-security-runtime-rules.md
- **tags:** security
- **derived_from:** PRD.md

## practice-settings-mapping

- **kind:** practice
- **title:** Take settings from VS Code and self-review YAML; add no settings screen
- **path:** practice-settings-mapping.md
- **tags:** config, settings
- **derived_from:** PRD.md

## practice-store-attachments-in-workspace-storage

- **kind:** practice
- **title:** Store image attachments in workspace storage, not the repository
- **path:** practice-store-attachments-in-workspace-storage.md
- **tags:** attachments, images, gotcha
- **derived_from:** PRD.md

## practice-testing-strategy

- **kind:** practice
- **title:** Test with Vitest units, test-electron integration and a version matrix
- **path:** practice-testing-strategy.md
- **tags:** testing, tooling
- **derived_from:** PRD.md

## practice-track-anchor-ranges-in-extension

- **kind:** practice
- **title:** Track comment anchor ranges in the extension; VS Code does not report moves
- **path:** practice-track-anchor-ranges-in-extension.md
- **tags:** anchors, comments, gotcha
- **derived_from:** PRD.md

## practice-use-core-for-review-work

- **kind:** practice
- **title:** Delegate review work to @self-review/core; never reimplement it
- **path:** practice-use-core-for-review-work.md
- **tags:** core, architecture
- **derived_from:** PRD.md

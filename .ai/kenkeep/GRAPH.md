---
schema_version: 3
nodes_hash: 'sha256:c4e5fd91a6edd688f3319f2b19054f88fff323054968a92d244147163f001dd5'
node_count: 23
---
# kenkeep Graph

Total nodes: 23

## map-anchors-and-stale-comments

- **kind:** map
- **title:** Comment anchors and stale-comment conversion
- **path:** comments/map-anchors-and-stale-comments.md
- **tags:** anchors, comments
- **derived_from:** PRD.md

## map-comment-kinds-and-submit

- **kind:** map
- **title:** Comment kinds, categories and the submit flow
- **path:** comments/map-comment-kinds-and-submit.md
- **tags:** comments, review
- **derived_from:** PRD.md, 9745a37f-473b-47a3-a06c-ea2cc3b0609d:map:0

## map-core-api-surface

- **kind:** map
- **title:** @self-review/core APIs used by the extension
- **path:** review/map-core-api-surface.md
- **tags:** core, api
- **derived_from:** PRD.md

## map-extension-modules

- **kind:** map
- **title:** Extension module layout
- **path:** extension/map-extension-modules.md
- **tags:** architecture, modules
- **derived_from:** PRD.md

## map-guide-launcher

- **kind:** map
- **title:** Guide launcher for the self-review desktop app
- **path:** runtime/map-guide-launcher.md
- **tags:** guide, desktop
- **derived_from:** PRD.md

## map-headless-editor-focus-in-packaged-extension-tests

- **kind:** map
- **title:** Headless editor focus in packaged extension tests
- **path:** testing/map-headless-editor-focus-in-packaged-extension-tests.md
- **tags:** testing, tooling, comments
- **relates_to:** practice-testing-strategy, map-comment-kinds-and-submit
- **derived_from:** 9745a37f-473b-47a3-a06c-ea2cc3b0609d:map:1

## map-review-lifecycle-and-widening

- **kind:** map
- **title:** Review lifecycle, source widening and diff reloads
- **path:** review/map-review-lifecycle-and-widening.md
- **tags:** review, lifecycle, diff
- **derived_from:** PRD.md

## map-vscode-git-diff-uris

- **kind:** map
- **title:** VS Code git diff URI pairs and how they map to a diff base
- **path:** review/map-vscode-git-diff-uris.md
- **tags:** diff, git, vscode-api
- **derived_from:** PRD.md

## practice-avoid-proposed-vscode-apis

- **kind:** practice
- **title:** Use only stable VS Code APIs and menus
- **path:** extension/practice-avoid-proposed-vscode-apis.md
- **tags:** vscode-api, menus
- **derived_from:** PRD.md

## practice-comment-model-is-source-of-truth

- **kind:** practice
- **title:** Keep the comment model as the source of truth, not VS Code threads
- **path:** comments/practice-comment-model-is-source-of-truth.md
- **tags:** comments, architecture
- **derived_from:** PRD.md

## practice-keep-readme-md-marketing-focused-put-developer-material-in-contributing-md

- **kind:** practice
- **title:** Keep README.md marketing-focused; put developer material in CONTRIBUTING.md
- **path:** extension/practice-keep-readme-md-marketing-focused-put-developer-material-in-contributing-md.md
- **tags:** docs, readme, marketing
- **relates_to:** practice-minimum-vscode-version
- **derived_from:** 9655a597-9e92-4837-8fda-abbbf210a545:practice:0

## practice-key-thread-caches-on-full-uri

- **kind:** practice
- **title:** Key comment thread caches on the full URI string
- **path:** comments/practice-key-thread-caches-on-full-uri.md
- **tags:** comments, gotcha
- **derived_from:** PRD.md

## practice-minimum-vscode-version

- **kind:** practice
- **title:** Target VS Code ^1.97.0 as the minimum engine
- **path:** extension/practice-minimum-vscode-version.md
- **tags:** vscode-api, compatibility
- **derived_from:** PRD.md

## practice-native-ui-only

- **kind:** practice
- **title:** Use native VS Code UI only; no webviews
- **path:** extension/practice-native-ui-only.md
- **tags:** ui, architecture
- **derived_from:** PRD.md

## practice-original-side-comments-need-side-by-side

- **kind:** practice
- **title:** Open diffs side by side; inline mode blocks original-side comments
- **path:** comments/practice-original-side-comments-need-side-by-side.md
- **tags:** comments, diff, gotcha
- **derived_from:** PRD.md

## practice-security-runtime-rules

- **kind:** practice
- **title:** Follow self-review's runtime security rules
- **path:** runtime/practice-security-runtime-rules.md
- **tags:** security
- **derived_from:** PRD.md

## practice-settings-mapping

- **kind:** practice
- **title:** Take settings from VS Code and self-review YAML; add no settings screen
- **path:** runtime/practice-settings-mapping.md
- **tags:** config, settings
- **derived_from:** PRD.md

## practice-store-attachments-in-workspace-storage

- **kind:** practice
- **title:** Store image attachments in workspace storage, not the repository
- **path:** comments/practice-store-attachments-in-workspace-storage.md
- **tags:** attachments, images, gotcha
- **derived_from:** PRD.md

## practice-testing-strategy

- **kind:** practice
- **title:** Test with Vitest units, test-electron integration and a version matrix
- **path:** testing/practice-testing-strategy.md
- **tags:** testing, tooling
- **derived_from:** PRD.md

## practice-track-anchor-ranges-in-extension

- **kind:** practice
- **title:** Track comment anchor ranges in the extension; VS Code does not report moves
- **path:** comments/practice-track-anchor-ranges-in-extension.md
- **tags:** anchors, comments, gotcha
- **derived_from:** PRD.md

## practice-use-conventional-vs-code-extension-technologies-and-patterns

- **kind:** practice
- **title:** Use conventional VS Code extension technologies and patterns
- **path:** extension/practice-use-conventional-vs-code-extension-technologies-and-patterns.md
- **tags:** architecture, tooling
- **relates_to:** practice-native-ui-only, practice-avoid-proposed-vscode-apis, practice-testing-strategy
- **derived_from:** 9745a37f-473b-47a3-a06c-ea2cc3b0609d:practice:1

## practice-use-core-for-review-work

- **kind:** practice
- **title:** Delegate review work to @self-review/core; never reimplement it
- **path:** review/practice-use-core-for-review-work.md
- **tags:** core, architecture
- **derived_from:** PRD.md

## practice-use-repository-relative-review-paths-in-the-apply-prompt

- **kind:** practice
- **title:** Use repository-relative review paths in the apply prompt
- **path:** review/practice-use-repository-relative-review-paths-in-the-apply-prompt.md
- **tags:** apply, clipboard, paths, ux
- **relates_to:** map-review-lifecycle-and-widening, map-core-api-surface
- **derived_from:** 0f49336c-59eb-4289-94d6-a0ebc07d4824:practice:0

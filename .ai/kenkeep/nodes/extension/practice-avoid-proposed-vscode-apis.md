---
type: practice
title: Use only stable VS Code APIs and menus
description: >-
  Proposed menus and APIs are off limits; avoid the isInDiffRightEditor
  when-clause key.
tags:
  - vscode-api
  - menus
kk_schema_version: 3
kk_id: practice-avoid-proposed-vscode-apis
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
Use only stable contribution points and APIs. Do not use these proposed menus: `comments/comment/editorActions`, `comments/commentThread/additionalActions`, `comments/commentThread/title/context`, `scm/historyItem/context`, `scm/history/title`, `multiDiffEditor/resource/title`.

Stable menus in use: `scm/title`, `scm/resourceGroup/context`, `scm/resourceState/context`, `editor/title`, `editor/context`, `explorer/context`, `comments/commentThread/title`, `comments/commentThread/context`, `comments/comment/title`, `comments/comment/context`, `view/title`, `view/item/context` (checked in `menusExtensionPoint.ts` on VS Code `main`).

For when-clauses, use `isInDiffEditor` and `resourceScheme`. Avoid `isInDiffRightEditor`: it is cleared on focus loss. The GitHub Pull Requests extension is useful prior art, but do not copy its proposed-API usage.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

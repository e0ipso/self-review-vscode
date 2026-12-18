---
type: practice
title: Target VS Code ^1.97.0 as the minimum engine
description: >-
  engines.vscode is ^1.97.0 because document paste and file-level comments
  became stable in 1.97.
tags:
  - vscode-api
  - compatibility
kk_schema_version: 3
kk_id: practice-minimum-vscode-version
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
Set `engines.vscode` to `^1.97.0`. That version is required by `registerDocumentPasteEditProvider` and `CommentingRanges.enableFileComments`, both stable since 1.97.

Do not raise the minimum for cosmetic fixes (for example the comment clipping fix in multi-file diffs, 1.147). The minimum must keep VSCodium and Cursor, which lag behind upstream VS Code, supported.

When changing this, verify each API's "since" version against `@types/vscode` and the release notes.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

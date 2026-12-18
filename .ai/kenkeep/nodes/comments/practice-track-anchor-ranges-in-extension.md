---
type: practice
title: Track comment anchor ranges in the extension; VS Code does not report moves
description: >-
  VS Code moves threads on screen after edits but never sends the new range
  back; AnchorTracker must.
tags:
  - anchors
  - comments
  - gotcha
kk_schema_version: 3
kk_id: practice-track-anchor-ranges-in-extension
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: high
---
VS Code moves a comment thread on screen after an edit, but never sends the new range to the extension: `extHostComments.ts` syncs only `collapseState` (upstream issue #243152 was closed as out of scope).

So `AnchorTracker` listens to `workspace.onDidChangeTextDocument` for working-tree files with anchors and shifts each range by the line delta of every content change: edits above a range move it, edits inside it resize it. After each debounced diff reload, verify every anchor against its anchored text and context, and search nearby to recover (as the GitHub PR extension's line remapping does).

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

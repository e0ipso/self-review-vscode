---
type: practice
title: Open diffs side by side; inline mode blocks original-side comments
description: >-
  VS Code disables original-side commenting in inline diff mode, so open diffs
  with renderSideBySide true.
tags:
  - comments
  - diff
  - gotcha
kk_schema_version: 3
kk_id: practice-original-side-comments-need-side-by-side
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: high
---
VS Code turned off commenting on the original (left) side of a diff in inline mode (upstream issue #164729). Old-side and deleted-line comments therefore work only side by side.

Open diffs with `diffEditor.renderSideBySide: true`. When the user switches to inline, show a one-time notice that explains the limit.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

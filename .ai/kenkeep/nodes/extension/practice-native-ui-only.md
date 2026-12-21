---
type: practice
title: Use native VS Code UI only; no webviews
description: >-
  Build the UI from the diff editor, Comments API, tree view, status bar and
  quick picks; no webview.
tags:
  - ui
  - architecture
kk_schema_version: 3
kk_id: practice-native-ui-only
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
Use only native VS Code UI: the diff editor, the Comments API, a tree view in the side bar, a status bar item and quick picks. Do not add a webview.

There is no custom settings screen either (see the settings mapping node). Guides are native too: the tree, the Markdown preview of the overview, diffs and a read-only comment controller. The extension does not launch the desktop app for guides.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

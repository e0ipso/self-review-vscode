---
type: map
title: Guide launcher for the self-review desktop app
description: >-
  selfReview.openGuide validates a guide with core and launches the desktop app,
  found via setting or PATH.
tags:
  - guide
  - desktop
kk_schema_version: 3
kk_id: map-guide-launcher
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
`selfReview.openGuide` runs from the Command Palette (file picker) and `explorer/context` on `.xml` files. Before launching, it reads the file within `MAX_GUIDE_BYTES` and checks it with core's `classifyGuideSource`; otherwise it shows "Not a self-review guide".

The binary is `selfReview.desktopPath`, else `self-review` on `PATH` (Homebrew installs it on macOS and Linux). It spawns detached with argv `[guidePath]` and `cwd` at the repository root, never through a shell. If the binary is missing, show the Homebrew install commands from the README and a link to the user guide.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

---
type: map
title: Headless editor focus in packaged extension tests
description: >-
  The Linux integration host uses a window manager inside Xvfb so Submit reaches
  the native comment editor.
tags:
  - testing
  - tooling
  - comments
kk_schema_version: 3
kk_id: map-headless-editor-focus-in-packaged-extension-tests
kk_derived_from:
  - '9745a37f-473b-47a3-a06c-ea2cc3b0609d:map:1'
kk_relates_to:
  - practice-testing-strategy
  - map-comment-kinds-and-submit
kk_depends_on: []
kk_confidence: medium
---
The Linux integration workflow runs the unpacked VSIX in a real editor under Xvfb with IceWM. A virtual display alone can show the comment editor while routing Submit elsewhere. When diagnosing an empty review after typing succeeds, check which window has focus before investigating comment persistence.

<!-- kk:related:start -->
# Related

- Related: [practice-testing-strategy](practice-testing-strategy.md)
- Related: [map-comment-kinds-and-submit](../comments/map-comment-kinds-and-submit.md)
<!-- kk:related:end -->

<!-- kk:citations:start -->
# Citations

[1] 9745a37f-473b-47a3-a06c-ea2cc3b0609d:map:1
<!-- kk:citations:end -->

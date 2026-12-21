---
type: map
title: Native review guides
description: >-
  selfReview.openGuide opens a local v2 guide inside VS Code: tree, overview, slices,
  read-only notes and transient checks.
tags:
  - guide
  - native-ui
kk_schema_version: 3
kk_id: map-guide-launcher
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
`selfReview.openGuide` ("Open Review Guide") runs from the Command Palette (file picker) and from `explorer/context` on `.xml` files. It opens the guide in VS Code. There is no desktop launcher, no `selfReview.desktopPath` setting and no desktop fallback.

Opening: `readGuide` (`src/guide.ts`) loads the file through core's `loadGuideDocument`. It refuses a guide that is also the review output file and a guide that pins a PR/MR snapshot. Only v2 guides for a commit pair, staged changes or working-tree changes open. `loadGuide` (`src/source.ts`) loads exactly the pinned diff through core's `loadGuidedLocalReview`. An active review in any workspace repository, or a saved draft that is not restored, blocks opening a guide. `Review.publish` refuses an output file that is the guide, because `output-file` can change during the review.

Reading: the review tree shows the overview, then each chapter with its slices and notes. The overview opens in the Markdown preview from a read-only `self-review-guide` virtual document, made inert by `inertMarkdown` (`src/guide.ts`): no images, raw HTML, math or `:::` containers outside code, and fences without info strings, so the built-in Mermaid and math support render nothing. A slice opens the full-file diff, with a marker on the hunks it owns. `selfReview.guideNext` and `selfReview.guidePrevious` show in the view title while the context key `selfReview.guided` is true.

Notes: guide notes show as read-only threads under the separate `selfReviewGuide` comment controller. Notes on removed lines need a side-by-side diff. In inline mode the extension shows one notice per guide. Checks come from tree checkboxes or the note actions and live in `GuideSession` only; they are never saved. `GuideSession` renumbers core's note IDs and chapters by the group's place in the guide, so a refresh that drops a chapter keeps checks and the current stop (`keyOf`, `find`). Threads and markers show only while the slice's diff is the active tab of its group; for a working-tree guide they also show in other editors of the file while that diff is in front. Guide text is untrusted and shows as plain text.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

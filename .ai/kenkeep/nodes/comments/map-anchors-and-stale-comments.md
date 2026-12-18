---
type: map
title: Comment anchors and stale-comment conversion
description: >-
  How line comments are anchored, when they go stale, and how Finish converts
  stale ones.
tags:
  - anchors
  - comments
kk_schema_version: 3
kk_id: map-anchors-and-stale-comments
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
Each line comment stores its side (`old` or `new`), a line range, the anchored text, and 3 lines of context above and below. New-side anchors refer to the working tree; old-side anchors refer to the recorded base. An anchor made on a diff with another base is mapped once at submit time, by a line diff between that diff's text and the review's text for the same side.

A comment is **stale** when its anchored lines are gone, or exist only in the index (added, staged, then deleted in the working tree). A file that leaves the diff keeps its comments, which turn stale. While a review is active, a stale thread moves to the nearest surviving line with the label "Stale" and shows in the side bar's stale group.

At Finish, after a warning that lists them: if the file is still in the diff, a stale comment becomes a file-level comment with the original lines quoted in a fenced block at the top; otherwise it becomes a review-level comment whose body starts with the path and the quoted lines.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

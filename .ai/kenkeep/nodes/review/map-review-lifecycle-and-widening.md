---
type: map
title: 'Review lifecycle, source widening and diff reloads'
description: >-
  How a review starts, widens its single git diff base, reloads the
  authoritative diff, and finishes.
tags:
  - review
  - lifecycle
  - diff
kk_schema_version: 3
kk_id: map-review-lifecycle-and-widening
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
**Start.** Implicitly, by submitting the first comment on a supported diff (commenting ranges are offered even with no active review), or explicitly with `selfReview.start` from SCM menus. `selfReview.resume` loads a `review.xml` through core's resume path. A saved draft for the repository is offered for restore. The context key `selfReview.active` gates commands and menus.

**Source and widening.** A review records one diff: `git diff <base>` against the working tree, starting at the base of the first commented diff. Changes and Staged diffs widen silently to `git diff HEAD`. A commit or range diff whose newer side is HEAD or the working tree widens to its older commit `A` when `A` is an ancestor of every recorded base. Anything else is refused with an error naming both sources; the comment is not saved and its text stays in the input. Untracked files commented on during a review join as `added`.

**Authoritative diff.** `DiffLoader` loads the recorded diff through core (ignore filter, `maxFiles`, `maxTotalLines`) and calls `commitDiffData`; VS Code documents are never the source of the diff. It reloads on widening, on save of a reviewed file, on index change and before Finish, debounced to 500 ms, cancelling superseded loads.

**Finish.** Prompt to save dirty reviewed files, refresh the diff, re-anchor, report and convert stale comments, then `publishReview`. On success clear the draft; on failure keep everything. **Discard** confirms in a modal, clears the draft and writes nothing. Drafts autosave 1 s after a model change and on `deactivate` to `context.storageUri/drafts/<repo-hash>.xml` plus a JSON sidecar (stale flags, anchor context, recorded base).

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

---
type: map
title: 'Comment kinds, categories and the submit flow'
description: >-
  Line, file-level and review-level comments; category quick pick on submit;
  suggestions and Apply.
tags:
  - comments
  - review
kk_schema_version: 3
kk_id: map-comment-kinds-and-submit
kk_derived_from:
  - PRD.md
  - '9745a37f-473b-47a3-a06c-ea2cc3b0609d:map:0'
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
**Commenting ranges.** `provideCommentingRanges` returns the hunk ranges of the matching side with `enableFileComments: true`. Untracked files are commentable as a whole while a review is active.

**Submit.** The Submit button (`comments/commentThread/context`) opens a quick pick of the configured categories, first one preselected; Escape cancels. The category renders as `comment.label`, together with AI-authored severity and confidence (display only; humans never enter them). Replies have no category; the root owns it. Edit and delete live in `comments/comment/title`.

VS Code clears the native comment input when a form action succeeds. Self-review signals cancellation when the category picker is dismissed, submission is refused or an image is attached so the author can continue editing the draft.

**Review-level comments.** Added with `selfReview.addReviewComment` (side bar, Command Palette, `editor/context`, which prefills `path:line-line` and the selection in a fenced block). Opening one shows it in a read-only virtual document with the `self-review-review:` scheme that carries its thread.

**Suggestions and Apply.** Suggestions come only from resumed `review.xml` files and render as a fenced `diff` block. Apply (`comments/comment/title`) shows for new-side suggestions on reviewed paths and calls `applySuggestionForSessionAsync`. It refuses when the target document has unsaved changes; core's own checks still apply.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
[2] 9745a37f-473b-47a3-a06c-ea2cc3b0609d:map:0
<!-- kk:citations:end -->

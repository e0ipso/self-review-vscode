---
type: practice
title: 'Keep the comment model as the source of truth, not VS Code threads'
description: >-
  VS Code comment threads are a disposable view of CommentModel; the model owns
  thread.range.
tags:
  - comments
  - architecture
kk_schema_version: 3
kk_id: practice-comment-model-is-source-of-truth
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
The extension's `CommentModel` is the source of truth for comments, replies, categories, attachments, anchors and stale flags. VS Code comment threads are only a view of it: dispose and recreate them freely. No comment may be lost because a document reloads or changes.

After each model change, re-render thread positions from the model. The model owns `thread.range`.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

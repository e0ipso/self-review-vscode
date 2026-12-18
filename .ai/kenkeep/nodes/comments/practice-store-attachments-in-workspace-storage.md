---
type: practice
title: 'Store image attachments in workspace storage, not the repository'
description: >-
  VS Code renders local images only from specific roots, so attachments live
  under context.storageUri.
tags:
  - attachments
  - images
  - gotcha
kk_schema_version: 3
kk_id: practice-store-attachments-in-workspace-storage
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: high
---
Write pasted or picked images to `context.storageUri/attachments/<uuid>.<ext>` and insert a Markdown image link. VS Code renders local images only from the app root, the extensions directory, global storage and workspace storage (`protocolMainService.ts`), so workspace storage renders and the repository does not.

Enforce core's `MAX_IMAGE_BYTES` and `MAX_REVIEW_ATTACHMENTS`. Finish hands the files to `publishReview`, which stages them into `.self-review-assets/`.

Paste uses `languages.registerDocumentPasteEditProvider({ scheme: 'comment' }, …)` with `pasteMimeTypes: ['image/*', 'files']`. The "Attach image…" button goes in `comments/commentThread/context`, because `comments/comment/editorActions` is proposed API. Paste does not reveal the active thread, so the image is linked by its Markdown reference and becomes the comment's attachment at submit.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

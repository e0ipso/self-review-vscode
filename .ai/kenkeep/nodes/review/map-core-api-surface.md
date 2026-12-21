---
type: map
title: '@self-review/core APIs used by the extension'
description: >-
  Which @self-review/core exports cover sessions, diffs, config, publishing,
  resume, Apply, paths and guides.
tags:
  - core
  - api
kk_schema_version: 3
kk_id: map-core-api-surface
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
| Need | Core API |
| --- | --- |
| Session | `createReviewSession` |
| Diff | `loadGitDiffWithUntracked`, `getRepoRootAsync`, `generateUntrackedDiffs`, `createIgnoreFilter` |
| Commit loaded diff | `commitDiffData(session, payload, identity)`, `resolveGitSourceIdentity` |
| Config | `loadConfigWithProvenance` |
| Output path | `resolveOutputTarget`, `publishOptionsFor`, `inspectOutputPath` |
| Publish | `publishReview(state, outputPath, options)` |
| Validation | `validateReviewState`, `validateLineAnchor`, `validateLineRange` |
| Resume and drafts | `loadResumeDocument`, `adoptResumeDocument`, `getResumeLoad`, `serializeReview`, `parseReviewXmlString` |
| Apply | `applySuggestionForSessionAsync`, `resolveApplyDestination` |
| Paths | `authorizeReviewedPath`, `rootRelativeReviewedPath`, `readReviewedContent` |
| Attachments | `relocateAttachments`, `MAX_IMAGE_BYTES`, `MAX_REVIEW_ATTACHMENTS` |
| Guides | `loadGuideDocument`, `classifyGuideSource`, `loadGuidedLocalReview`, `partitionGuideChapters` |

Core models review-level comments as comments with `filePath === REVIEW_LEVEL_FILE_PATH` (`''`). The names were checked in core's `packages/core/src/index.ts`. When changing this, confirm the signatures against the released core version.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

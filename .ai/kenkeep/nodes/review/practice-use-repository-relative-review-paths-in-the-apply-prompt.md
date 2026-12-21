---
type: practice
title: Use repository-relative review paths in the apply prompt
description: >-
  The copied /self-review-apply prompt and its notification use a repo-relative
  path when the review file is inside the repo.
tags:
  - apply
  - clipboard
  - paths
  - ux
kk_schema_version: 3
kk_id: practice-use-repository-relative-review-paths-in-the-apply-prompt
kk_derived_from:
  - '0f49336c-59eb-4289-94d6-a0ebc07d4824:practice:0'
kk_relates_to:
  - map-review-lifecycle-and-widening
  - map-core-api-surface
kk_depends_on: []
kk_confidence: medium
---
The apply prompt (`/self-review-apply "<path>"`) and the notification that reports it use a path relative to the repository root when the review file is inside that repository. A file outside the repository keeps its absolute path.

- After Finish, the path is relative to the reviewed repository.
- For "Copy apply prompt" on a saved review XML file, the path is relative to the deepest open Git repository that contains the file.
- Relative paths always use `/`. A sibling folder with a similar prefix (for example `/repo2` versus `/repo`) is not inside the repository, and neither is the repository folder itself.

Trade-off: a relative path works only when the coding assistant runs from the repository root, which is the usual setup.

<!-- kk:related:start -->
# Related

- Related: [map-review-lifecycle-and-widening](map-review-lifecycle-and-widening.md)
- Related: [map-core-api-surface](map-core-api-surface.md)
<!-- kk:related:end -->

<!-- kk:citations:start -->
# Citations

[1] 0f49336c-59eb-4289-94d6-a0ebc07d4824:practice:0
<!-- kk:citations:end -->

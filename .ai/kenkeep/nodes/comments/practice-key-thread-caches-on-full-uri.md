---
type: practice
title: Key comment thread caches on the full URI string
description: >-
  Include the URI query in thread cache keys; keying on file names causes
  collisions between diff sides.
tags:
  - comments
  - gotcha
kk_schema_version: 3
kk_id: practice-key-thread-caches-on-full-uri
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
Key comment thread caches on the full URI string, including the query, not on the file name. The GitHub Pull Requests extension fixed a bug caused by keying on file names (its PR #8971).

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

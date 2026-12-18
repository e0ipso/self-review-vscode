---
type: practice
title: Delegate review work to @self-review/core; never reimplement it
description: >-
  Diff loading, XML, publication, config loading and Apply all go through
  @self-review/core.
tags:
  - core
  - architecture
kk_schema_version: 3
kk_id: practice-use-core-for-review-work
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
The extension never reimplements diff loading, XML serialization or parsing, review publication, config loading or Apply. It calls `@self-review/core` for all of them.

Core is a plain Node library (ESM and CJS, starts no workers), so the extension bundles it directly with esbuild. Pin the extension to a core version that exports the APIs it uses, and confirm signatures against the released version.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

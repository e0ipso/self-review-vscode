---
type: practice
title: 'Test with Vitest units, test-electron integration and a version matrix'
description: >-
  Unit tests use Vitest and real git; integration runs in @vscode/test-electron
  and validates output against the v3 XSD.
tags:
  - testing
  - tooling
kk_schema_version: 3
kk_id: practice-testing-strategy
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
- **Unit tests (Vitest):** `SourceResolver`, widening, `AnchorTracker`, stale conversion, the comment model, the draft sidecar. Use real `git` in temporary repositories when git behaviour is the subject.
- **Integration tests (`@vscode/test-electron`):** start a review, comment, edit, Finish, then validate the output against the v3 XSD shipped in `@self-review/core`. Cover reload and restore of drafts.
- **Matrix:** VS Code 1.97 and the latest stable. Smoke-test on VSCodium.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

---
type: practice
title: Follow self-review's runtime security rules
description: >-
  Spawn with argv arrays, write reviews only via publishReview, treat review
  content as untrusted, no network.
tags:
  - security
kk_schema_version: 3
kk_id: practice-security-runtime-rules
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: high
---
The extension inherits self-review's runtime guarantees:

- Spawn git with argv arrays, never shell strings. Git runs only through core. The extension starts no other process.
- Every review write goes through `publishReview`. The only other writes are Apply through core, the extension's own storage (drafts, attachments) and config templates the user asked to create. `review.xml` is written only by Finish, and drafts are never written into the repository.
- Treat review XML, comment bodies and guides as untrusted: render comment Markdown without `isTrusted` and without `supportHtml`, and never run commands from links in reviewed content.
- No network access, telemetry or forge posting.
- Respect the project-config restrictions that core enforces on output paths and git options.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

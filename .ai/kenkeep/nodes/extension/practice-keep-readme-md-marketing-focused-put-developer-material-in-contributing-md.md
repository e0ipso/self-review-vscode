---
type: practice
title: Keep README.md marketing-focused; put developer material in CONTRIBUTING.md
description: >-
  README.md is a marketing page: no install steps, requirements notes or build
  detail. Build and release docs go in CONTRIBUTING.md.
tags:
  - docs
  - readme
  - marketing
kk_schema_version: 3
kk_id: >-
  practice-keep-readme-md-marketing-focused-put-developer-material-in-contributing-md
kk_derived_from:
  - '9655a597-9e92-4837-8fda-abbbf210a545:practice:0'
kk_relates_to:
  - practice-minimum-vscode-version
kk_depends_on: []
kk_confidence: high
---
`README.md` is a marketing page for the extension. It sells what the extension does: screenshots, video, the feature pitch and a short "how it works".

Do not put these in the README:

- Install instructions. Developers know how to install VS Code extensions, and the README links to the Marketplace and Open VSX listings.
- Requirements notes, such as the minimum VS Code version or the "trusted local Git repository" note. The marketplace listing shows the engine requirement.
- Build-from-source, VSIX, development, release, configuration or settings detail.

Developer material (development and release docs) goes in `CONTRIBUTING.md`, and the README links to it.

<!-- kk:related:start -->
# Related

- Related: [practice-minimum-vscode-version](practice-minimum-vscode-version.md)
<!-- kk:related:end -->

<!-- kk:citations:start -->
# Citations

[1] 9655a597-9e92-4837-8fda-abbbf210a545:practice:0
<!-- kk:citations:end -->

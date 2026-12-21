---
type: practice
title: Take settings from VS Code and self-review YAML; add no settings screen
description: >-
  Visual keys come from VS Code settings, review keys from the self-review YAML
  files; the extension adds no settings.
tags:
  - config
  - settings
kk_schema_version: 3
kk_id: practice-settings-mapping
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
There is no custom settings screen. Each self-review `AppConfig` key has one source:

- `theme`, `fontSize`, `wordWrap`, `diffView`: VS Code settings (color theme, `editor.fontSize`, `diffEditor.wordWrap`, `diffEditor.renderSideBySide`). The self-review values are ignored.
- `categories`, `ignore`, `outputFile`, `maxFiles`, `maxTotalLines`: `.self-review.yaml` and `~/.config/self-review/config.yaml` through core's `loadConfigWithProvenance`, with the same provenance and output-path rules as the desktop app and serve. Reload when either file changes.
- `defaultDiffArgs`, `showUntracked`: not applicable. `outputFormat`: deprecated, ignored.

The extension contributes no VS Code settings. The `selfReview.desktopPath` setting was removed with the desktop launcher. `selfReview.openProjectConfig` and `selfReview.openUserConfig` open the YAML file and create it from a commented template when it is missing.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

---
type: map
title: VS Code git diff URI pairs and how they map to a diff base
description: >-
  Which URI pair the built-in git extension opens for each SCM view, and what
  base each implies.
tags:
  - diff
  - git
  - vscode-api
kk_schema_version: 3
kk_id: map-vscode-git-diff-uris
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
Read the active pair through `window.tabGroups` → `TabInputTextDiff { original, modified }`. The `git:` URI query is JSON `{ path, ref }` (VS Code `extensions/git/src/repository.ts`, `uri.ts`).

| Opened from | Original (left) | Modified (right) | Base of the diff |
| --- | --- | --- | --- |
| Changes | `git:` ref `~` | `file:` | index if the file has staged changes, else HEAD |
| Staged Changes | `git:` ref `HEAD` | `git:` ref `""` (index) | HEAD |
| Graph compare, View Commit, Timeline | `git:` ref `<sha>` | `git:` ref `<sha>` or `file:` | that commit |
| Untracked file | no diff, plain `file:` editor | | |
| Merge conflict | no diff | | not supported |

Resolve `~` with the git extension API (`repository.state.indexChanges`). `git:` documents get no TypeScript language features (`git` is in `disabledSchemes`), so an `editor/title` action "Open working file" (`isInDiffEditor && resourceScheme == git`) maps the query `path` to a `file:` URI.

When changing this, parse the `git:` query defensively: its shape is internal to VS Code.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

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
| GitLens compare (`gitlens.diffWith`), one file | `gitlens:` last commit at or before the left ref that changed the file | `gitlens:` the same for the right ref, or `file:` | the left SHA |
| GitLens commit "Changes in `<sha>`" (`vscode.changes`) | `gitlens:` parent SHA, none for an added file | `gitlens:` commit SHA, none for a deleted file | the parent |
| Untracked file | no diff, plain `file:` editor | | |
| Merge conflict | no diff | | not supported |

GitLens (version 19.8.0 checked) opens `gitlens:` URIs. The authority is hex-encoded UTF-8 JSON `{ ref, repoPath, uncPath?, submoduleSha? }`. The path is the absolute file path with a leading `/`. Prepend `uncPath` when it exists. The query is display-only. Do not read it. `gitlens.diffWith` pairs are `gitlens:` with `gitlens:`, or `gitlens:` with `file:`. The commit multi-diff puts the parent SHA on the left and the commit SHA on the right. Staged sides arrive as built-in `git:` `~` URIs. Self Review ignores submodule URIs.

GitLens has three special refs: `0000…0` (working tree), `0000…0:` (staged) and `0000…0-` (deleted or missing). The format is internal to GitLens, so decode it defensively and fail closed.

`gitlens.diffWith` finds each side with `git log -n1 <ref> -- <path>`. So each file in a GitLens "Comparing References" view shows the last commits that changed that file, not the refs that the user selected. A review has one comparison. Self Review supports a GitLens comparison of one file. It does not support a review of several files from one GitLens comparison. If the review has comments and a GitLens diff shows another commit pair, Submit fails with a message about this GitLens behaviour.

GitLens opens "Changes in `<sha>`" with `vscode.changes`. For an added or deleted file, it gives no URI for the missing side. VS Code drops these entries from the tab's `textDiffs`. The workbench code of VS Code 1.97.2 and 1.151 shows this. Self Review accepts such a lone `gitlens:` document only while a review is active and the file is in the review. The document's ref must be the review's right side (new side) or the review's base (old side).

A `gitlens:` pair with an empty side (`0000…0-`) uses the same rule. For an added file, the other side must show the review's right side. For a deleted file, it must show the review's base. The empty side gets no commenting ranges. Self Review trusts its own `self-review-empty` side, because it makes that side from the active review.

Resolve `~` with the git extension API (`repository.state.indexChanges`). `git:` documents get no TypeScript language features (`git` is in `disabledSchemes`), so an `editor/title` action "Open working file" (`isInDiffEditor && resourceScheme == git`) maps the query `path` to a `file:` URI.

When changing this, parse the `git:` query defensively: its shape is internal to VS Code.

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

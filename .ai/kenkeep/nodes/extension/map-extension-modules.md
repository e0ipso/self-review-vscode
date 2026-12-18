---
type: map
title: Extension module layout
description: >-
  Responsibilities of the extension's modules, from ReviewController to
  GuideLauncher.
tags:
  - architecture
  - modules
kk_schema_version: 3
kk_id: map-extension-modules
kk_derived_from:
  - PRD.md
kk_relates_to: []
kk_depends_on: []
kk_confidence: medium
---
The extension host owns one `ReviewController` per workspace folder that is a git repository.

| Module | Responsibility |
| --- | --- |
| `extension.ts` | Activation, wiring, disposal |
| `ReviewController` | Review lifecycle (idle → active → finished/discarded); owns the session and model |
| `CommentModel` | Comments, replies, categories, attachments, anchors, stale flags; emits change events |
| `SourceResolver` | Maps a diff editor's URI pair to a review source; computes widening |
| `DiffLoader` | Loads the authoritative diff through core and commits it to the session |
| `AnchorTracker` | Moves anchors on document edits; marks stale anchors |
| `ThreadRenderer` | Comment controller, commenting ranges, thread creation from the model |
| `Composer` | Submit flow: category pick, attachments, reply/edit/delete |
| `AttachmentStore` | Pasted and picked images in workspace storage |
| `DraftStore` | Autosave and restore of the draft |
| `Publisher` | Finish: stale handling, save prompt, `publishReview` |
| `ApplyAction` | Apply a suggestion through core |
| `ReviewTreeView` | Side bar: changed files, comments, stale comments |
| `StatusBar` | Active-review indicator |
| `ConfigCommands` | Open or create the project and user YAML files |
| `GuideLauncher` | Find and start the desktop app with a guide |

<!-- kk:citations:start -->
# Citations

[1] [PRD.md](../../../../PRD.md)
<!-- kk:citations:end -->

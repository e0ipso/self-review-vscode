# self-review for VS Code: v1 implementation spec

Status: ready for implementation. Decisions from the 2026-12-18 design session; facts checked on
2026-12-18. Items marked **(unverified)** are assumptions to confirm during implementation.

## 1. Purpose

Review local AI-generated changes inside VS Code with the self-review review model, and gain what
the desktop app cannot give: go to definition, references, and free exploration of code outside
the diff. Output is the same validated v3 `review.xml` that the self-review skills consume.

## 2. Scope

| v1 | Not in v1 |
| --- | --- |
| Local git checkouts | Remote PR/MR loading |
| Line, multi-line, deleted-line, file-level and review-level comments | Suggestion authoring |
| Required category on human comments | Human-entered severity and confidence (AI-only, display only) |
| Replies, edit, delete | Merge-conflict files |
| Image attachments: paste, plus an "Attach image…" button | Deleted-line comments in inline diff mode |
| Show and Apply suggestions loaded from `review.xml` | Guides for PR/MR snapshots (remote) |
| Editing reviewed files during the review | Version 1 guides |
| Draft autosave and resume | Webviews for guides or any other UI |
| Native review guides: v2 guides for local changes (commit pair, staged, working tree) | Launching the desktop app, as a fallback or otherwise |
| | Opening an in-progress review in the desktop app |

## 3. Prerequisites

1. **Core release with review-level comments** (issue
   [#229](https://github.com/e0ipso/self-review/issues/229)). Core models them as comments with
   `filePath === REVIEW_LEVEL_FILE_PATH` (`''`), exported from `@self-review/core`. Pin the
   extension to the first core version that ships them.
2. **New repository** for the extension (name to choose). Node 26, TypeScript, esbuild bundle.
3. **Publisher accounts** on the VS Code Marketplace and Open VSX (Cursor, VSCodium use Open VSX).
4. `engines.vscode: "^1.97.0"` (see §13.1).

## 4. Architecture

- The extension host owns one `ReviewController` per workspace folder that is a git repository.
- **The extension's comment model is the source of truth.** VS Code comment threads are a view of
  it, disposed and recreated freely. No comment is lost because a document reloads or changes.
- **Core does the review work.** The extension never reimplements diff loading, XML, publication,
  config loading or Apply. Core is a plain Node library (ESM and CJS, starts no workers), so it
  bundles directly.
- **Native UI only.** Diff editor, Comments API, tree view, status bar, quick picks. No webview.

### 4.1 Modules

| Module | Responsibility |
| --- | --- |
| `extension.ts` | Activation, wiring, disposal |
| `ReviewController` | Review lifecycle (idle → active → finished/discarded), owns the session and model |
| `CommentModel` | Comments, replies, categories, attachments, anchors, stale flags; emits change events |
| `SourceResolver` | Maps a diff editor's URI pair to a review source; pins revisions (§6) |
| `DiffLoader` | Loads the authoritative diff through core and commits it to the session (§6.3) |
| `AnchorTracker` | Moves anchors on document edits; marks stale anchors (§7) |
| `ThreadRenderer` | Comment controller, commenting ranges, thread creation from the model |
| `Composer` | Submit flow: category pick, attachments, reply/edit/delete |
| `AttachmentStore` | Pasted and picked images in workspace storage |
| `DraftStore` | Autosave and restore of the draft (§9) |
| `Publisher` | Finish: stale handling, save prompt, `publishReview` |
| `ApplyAction` | Apply a suggestion through core |
| `ReviewTreeView` | Side bar: changed files, comments, stale comments |
| `StatusBar` | Active-review indicator |
| `ConfigCommands` | Open or create the project and user YAML files |
| `GuideSession` (`guide.ts`) | Chapters, reading order and transient check state of one guided review |
| `GuideNotes` (`guide-ui.ts`) | Read-only guide notes and slice markers in the open diff |

### 4.2 Core API used

All names below are exported from `@self-review/core` (checked in `packages/core/src/index.ts`).
Confirm signatures against the released version.

| Need | Core API |
| --- | --- |
| Session | `createReviewSession` |
| Diff | `loadGitDiffWithUntracked`, `getRepoRootAsync`, `generateUntrackedDiffs`, `createIgnoreFilter` |
| Commit loaded diff | `commitDiffData(session, payload, identity)`, `resolveGitSourceIdentity` |
| Config | `loadConfigWithProvenance` |
| Output path | `resolveOutputTarget`, `publishOptionsFor`, `inspectOutputPath` |
| Publish | `publishReview(state, outputPath, options)` |
| Validation | `validateReviewState`, `validateLineAnchor`, `validateLineRange` |
| Resume and drafts | `loadResumeDocument`, `adoptResumeDocument`, `getResumeLoad`, `serializeReview`, `parseReviewXmlString` |
| Apply | `applySuggestionForSessionAsync`, `resolveApplyDestination` |
| Paths | `authorizeReviewedPath`, `rootRelativeReviewedPath`, `readReviewedContent` |
| Attachments | `relocateAttachments`, `MAX_IMAGE_BYTES`, `MAX_REVIEW_ATTACHMENTS` |
| Guides | `loadGuideDocument`, `classifyGuideSource`, `loadGuidedLocalReview`, `partitionGuideChapters` |

## 5. Review lifecycle

### 5.1 Start

- **Implicit (primary).** The user opens a changed file from the Source Control view. While no
  review is active, the extension still offers commenting ranges on supported diffs. The first
  submitted comment starts a review whose source matches that diff.
- **Explicit.** Command `selfReview.start` from:
  - `scm/title` (`scmProvider == git`);
  - `scm/resourceGroup/context` (`scmResourceGroup == workingTree || scmResourceGroup == index`);
  - `scm/resourceState/context` for single files.
- **Resume.** Command `selfReview.resume` picks a `review.xml` and loads it through core's resume
  path.
- At start, if a draft exists for the repository, offer to restore it (§9).

### 5.2 While active

- Status bar item: source label (for example `HEAD → working tree`) and comment count. Click opens
  the side bar.
- Side bar view container `selfReview` with:
  - reviewed files, opening each diff side by side;
  - comments grouped by file, review-level first;
  - stale comments.
  - Title actions: Finish, Discard, gear (configuration).
- Context key `selfReview.active` gates commands and menus.

### 5.3 End

- `selfReview.finish`:
  1. Prompt to save dirty reviewed files. Anchors must refer to the content on disk that an agent
     reads **(design default, confirm in implementation)**.
  2. Refresh the diff (§6.3) and re-anchor (§7).
  3. Report stale comments, then convert them (§7.3).
  4. Publish through `publishReview`. On success, clear the draft and end the review. On failure,
     keep everything and show the error.
  5. Copy a prompt naming the `self-review-apply` skill and the published path to the clipboard. The path is relative to the repository root when the file is inside the repository.
     Notify the user of the save and copy results. Clipboard failure does not undo publication.
- `selfReview.copyApplyPrompt` copies the same prompt for a saved review selected in Explorer or a file picker.
- `selfReview.discard`: confirm through a modal message, clear the draft, end the review. Writes
  nothing.

## 6. Review source

### 6.1 Built-in diff URIs

Found in the VS Code source (`extensions/git/src/repository.ts`, `uri.ts`). The `git:` query is
JSON `{ path, ref }`. Its exact shape is internal, so parse it defensively. Read the active pair
through `window.tabGroups`, including each `TabInputTextDiff` in a multi-file tab’s `textDiffs`.

| Opened from | Original (left) | Modified (right) | Base of the diff |
| --- | --- | --- | --- |
| Changes | `git:` ref `~` | `file:` | index if the file has staged changes, else HEAD |
| Staged Changes | `git:` ref `HEAD` | `git:` ref `""` (index) | HEAD |
| Graph compare, View Commit, Timeline | `git:` ref `<sha>` | `git:` ref `<sha>` or `file:` | preserve both sides |
| GitLens compare (`gitlens.diffWith`), one file | `gitlens:` last commit at or before the left ref that changed the file | `gitlens:` the same for the right ref, or `file:` | the left SHA |
| GitLens commit "Changes in `<sha>`" (`vscode.changes`) | `gitlens:` parent SHA, none for an added file | `gitlens:` commit SHA, none for a deleted file | the parent |
| Untracked file | no diff, plain `file:` editor | | |
| Merge conflict | no diff | | not supported |

GitLens (version 19.8.0 checked) opens `gitlens:` URIs. The authority is hex-encoded UTF-8 JSON `{ ref, repoPath, uncPath?, submoduleSha? }`. The path is the absolute file path with a leading `/`. Prepend `uncPath` when it exists. The query is display-only. Do not read it. `gitlens.diffWith` pairs are `gitlens:` with `gitlens:`, or `gitlens:` with `file:`. The commit multi-diff puts the parent SHA on the left and the commit SHA on the right. Staged sides arrive as built-in `git:` `~` URIs. Self Review ignores submodule URIs.

GitLens has three special refs: `0000…0` (working tree), `0000…0:` (staged) and `0000…0-` (deleted or missing). The format is internal to GitLens, so decode it defensively and fail closed.

`gitlens.diffWith` finds each side with `git log -n1 <ref> -- <path>`. So each file in a GitLens "Comparing References" view shows the last commits that changed that file, not the refs that the user selected. A review has one comparison. Self Review supports a GitLens comparison of one file. It does not support a review of several files from one GitLens comparison. If the review has comments and a GitLens diff shows another commit pair, Submit fails with a message about this GitLens behaviour.

GitLens opens "Changes in `<sha>`" with `vscode.changes`. For an added or deleted file, it gives no URI for the missing side. VS Code drops these entries from the tab's `textDiffs`. The workbench code of VS Code 1.97.2 and 1.151 shows this. Self Review accepts such a lone `gitlens:` document only while a review is active and the file is in the review. The document's ref must be the review's right side (new side) or the review's base (old side).

A `gitlens:` pair with an empty side (`0000…0-`) uses the same rule. For an added file, the other side must show the review's right side. For a deleted file, it must show the review's base. The empty side gets no commenting ranges. Self Review trusts its own `self-review-empty` side, because it makes that side from the active review.

Resolve `~` with the git extension API (`repository.state.indexChanges`).

### 6.2 Comparison selection

- The first comment selects the comparison. An empty review can switch comparisons.
- Preserve both commits as object IDs for revision comparisons, including unrelated histories.
  Staged reviews use the index as their new side. Save the comparison in the XML Git arguments.
- Once a review contains comments, require Finish or Discard before switching comparisons.
- Only working-tree reviews include untracked files, track unsaved edits or offer Apply.

### 6.3 Authoritative diff

- `DiffLoader` loads the recorded diff through core, applies the ignore filter and budgets
  (`maxFiles`, `maxTotalLines`), and calls `commitDiffData`. VS Code documents are never the
  source of the diff.
- Reload when: the comparison changes, a reviewed file is saved, the index changes (git extension
  `repository.state.onDidChange`), and before Finish. Debounce to 500 ms. Cancel a superseded
  load.
- A file that leaves the diff keeps its comments, which turn stale (§7.3).

### 6.4 Navigation

- Working-tree right sides are `file:` documents, so all language features work.
- `git:` documents get no TypeScript features (the `git` scheme is in `disabledSchemes` in
  `extensions/typescript-language-features/src/configuration/fileSchemes.ts`). Add an
  `editor/title` action "Open working file" when `isInDiffEditor && resourceScheme == git`. It maps
  the query `path` to `file:`.

## 7. Anchors and editing

### 7.1 Anchor model

- Each line comment stores its side (`old` or `new`), a line range, the anchored text, and 3 lines
  of context above and below.
- Anchor each side against its recorded revision, index or working tree.

### 7.2 Tracking edits

- VS Code moves a thread on screen after an edit, but never sends the new range to the extension.
  `extHostComments.ts` syncs only `collapseState`; issue #243152 was closed as out of scope.
- `AnchorTracker` listens to `workspace.onDidChangeTextDocument` for working-tree files with
  anchors. It shifts each range by the line delta of every content change: edits above move it,
  and edits inside it resize it.
- After each debounced diff reload (§6.3), verify every anchor against the anchored text and
  context. Search nearby to recover, as the GitHub PR extension's line remapping does.
- Thread positions are re-rendered from the model after each change. The model owns `thread.range`.

### 7.3 Stale comments

- A comment is stale when its anchored lines are gone from the reviewed side.
- While active, a stale thread moves to the nearest surviving line with the label "Stale" and
  shows in the side bar's stale group.
- At Finish, after a warning listing them:
  - if the file is still in the diff, convert to a file-level comment with the original lines
    quoted in a fenced block at the top of the body;
  - else convert to a review-level comment whose body starts with the path and the quoted lines.

## 8. Comments

### 8.1 Commenting ranges

- `CommentingRangeProvider.provideCommentingRanges` returns the hunk ranges of the matching side,
  with `enableFileComments: true` (`CommentingRanges`, stable since 1.97).
- Original side: only in side-by-side mode. VS Code turned off original-side commenting in inline
  mode (issue #164729; reopen request #350378). Diffs open with
  `diffEditor.renderSideBySide: true`. When the user switches to inline, show a one-time notice
  explaining the limit.
- Untracked files: the whole file is commentable while a review is active.
- Key thread caches on the full URI string, including the query, not the file name. The GitHub PR
  extension fixed a bug caused by keying on file names (PR #8971).

### 8.2 Submit flow

1. The user writes the body in the native input.
2. Submit button (`comments/commentThread/context`) opens a quick pick of the configured
   categories. The first category is preselected, and Escape cancels the submit.
3. The model stores the comment, then the thread is re-rendered with the category as
   `comment.label`. AI-authored severity and confidence render in the label too.
4. Replies have no category; the root owns it. Edit and delete are actions in
   `comments/comment/title`.

### 8.3 Review-level comments

- `selfReview.addReviewComment` from the side bar, the Command Palette and `editor/context`
  ("Add review comment on selection"). When there is a selection, prefill the body with
  `path:line-line` and the selected text in a fenced block.
- Shown in the side bar's review-level group. Opening one shows it in a read-only virtual document
  (`self-review-review:` scheme) that carries its thread, so it can be replied to, edited and
  deleted with the same controls.

### 8.4 Images

- **Paste:** `languages.registerDocumentPasteEditProvider({ scheme: 'comment' }, …)` with
  `pasteMimeTypes: ['image/*', 'files']`. The comment input's scheme is `comment` (v1.89 release
  notes). The paste API is stable since 1.97. The GitHub PR extension ships this pattern
  (`src/commands.ts`).
- **Button:** "Attach image…" in `comments/commentThread/context`, beside submit. It opens a file
  picker. `comments/comment/editorActions` is proposed API and cannot be used.
- **Storage:** write images to `context.storageUri/attachments/<uuid>.<ext>` and insert a Markdown
  image link. VS Code renders local images only from the app root, extensions directory, global
  storage and workspace storage (`protocolMainService.ts`), so workspace storage renders and the
  repository does not.
- Enforce `MAX_IMAGE_BYTES` and `MAX_REVIEW_ATTACHMENTS`. Finish hands the files to
  `publishReview`, which stages them into `.self-review-assets/`.
- Paste does not reveal which thread is active (that is proposed API). The image is linked by its
  Markdown reference and becomes the comment's attachment at submit.

### 8.5 Suggestions and Apply

- Suggestions come only from resumed `review.xml` files. Render them in the body as a fenced
  `diff` block (original lines `-`, proposed lines `+`).
- The Apply action in `comments/comment/title` is shown when the comment has a new-side suggestion
  on a reviewed path. It calls `applySuggestionForSessionAsync` and shows the outcome under the
  comment.
- After a successful Apply, anchor the comment to the proposed lines, or to a neighbor line when the
  suggestion deletes code, and hide the Apply action.
- Refuse when the target document has unsaved changes, and say so. Core's checks still apply: path
  membership, exact original-code match, safe regular file, and atomic replace (PRD 5.4.8).

## 9. Drafts

- Autosave the draft 1 s after any model change, and on `deactivate`. Extensions cannot block a
  window reload **(unverified)**, and reloads are routine.
- Location: `context.storageUri/drafts/<repo-hash>.xml`, serialized with `serializeReview`, plus a
  small JSON sidecar with the extension-only state: stale flags, anchor context, recorded base.
- On activation, a draft for the repository is offered for restore through the core resume path.
- Never written into the repository. `review.xml` is written only by Finish.

## 10. Settings

- No custom settings screen. Each `AppConfig` key goes to one place:

  | Keys | Source |
  | --- | --- |
  | `theme`, `fontSize`, `wordWrap`, `diffView` | VS Code settings (color theme, `editor.fontSize`, `diffEditor.wordWrap`, `diffEditor.renderSideBySide`); self-review values ignored |
  | `categories`, `ignore`, `outputFile`, `maxFiles`, `maxTotalLines` | `.self-review.yaml` and `~/.config/self-review/config.yaml` through `loadConfigWithProvenance`, with the same provenance and output-path rules as desktop and serve |
  | `defaultDiffArgs`, `showUntracked` | Not applicable (§6) |
  | `outputFormat` | Deprecated; ignored |

- Reload config when either YAML file changes (file watcher).
- The extension contributes no VS Code settings. `selfReview.desktopPath` was removed with the desktop
  launcher. It reads `diffEditor.renderSideBySide` (see §11).
- Commands `selfReview.openProjectConfig` and `selfReview.openUserConfig` open the file, creating
  it from a commented template when it is missing. The side bar gear runs a quick pick of both.

## 11. Native review guides

A guide is a v2 walkthrough file (`review.guide.xml`). The extension opens it in VS Code. It never
starts the desktop app.

### 11.1 Opening

- `selfReview.openGuide` ("Open Review Guide") runs from the Command Palette (file picker) and from
  `explorer/context` with `resourceExtname == .xml`. The file must be a local `file:` URI.
- `readGuide` loads the file through core's `loadGuideDocument` within its size limit. It refuses a
  guide that is also the review output file, and a guide that pins a remote snapshot
  (`classifyGuideSource` returns `remote`). Only a pinned commit pair, staged changes or working-tree
  changes open. Version 1 guides do not open.
- The diff is the one the guide pins, loaded through core's `loadGuidedLocalReview`. It is fixed for
  the review, so source widening does not change it.
- An active review in any workspace repository, or a saved draft of the guide's repository that is
  not restored, blocks opening a guide. The error names the repository and tells the user to
  finish, discard or restore first.
- Finish refuses to write the review over the guide file, also when `output-file` changes to it
  during the review. The review and its comments stay.
- `--staged` and `--cached` in a guide count as one flag, so the recorded source stays a single
  comparison that a draft can restore.
- If the working tree changed since the guide was written, a warning says some notes may not match.

### 11.2 Reading

- The side bar tree shows the guide's overview, then each chapter with its slices, then the
  implicit trailing chapter that core adds for changes no slice covers. Each chapter shows its check
  progress.
- The overview opens in the Markdown preview (`markdown.showPreview`) from a read-only
  `self-review-guide` virtual document. The preview's default security still loads HTTPS images,
  so the extension serves the overview inert (`inertMarkdown`). Outside code it escapes images, raw
  HTML, math and `:::` containers. Fenced blocks keep their text but lose their info string, so no
  preview plugin, such as the built-in Mermaid support, renders them. Inline code keeps its text.
- A slice opens the full-file diff of its file. `GuideNotes` marks the hunks the slice owns and
  scrolls to the first one, or to the note the user chose.
- `selfReview.guideNext` and `selfReview.guidePrevious` step through the reading order. They show in
  the view title while the context key `selfReview.guided` is true.
- The user comments in the guide's diffs as in any review. A comment on another comparison is
  refused while the guide is open. Finish and Discard end the guide.

### 11.3 Notes and checks

- Guide notes show as read-only threads under a separate comment controller, `selfReviewGuide`.
  Nobody can start a thread there. Reviewer threads stay under the `selfReview` controller.
- Notes on removed lines show on the left side of the diff. In inline mode
  (`diffEditor.renderSideBySide` is `false`) VS Code hides that side. The extension shows one
  information message per guide and does not work around it.
- A note can carry a check. Tree checkboxes and the note actions `selfReview.guideCheck` and
  `selfReview.guideUncheck` set it. Check state lives in `GuideSession` only. It is not saved in the
  draft or in `review.xml`.
- A check belongs to its note's place in the guide: group, path, side, line and repeat. The current
  stop belongs to its slice's group, path, description and repeat. A refresh that drops another
  chapter keeps both.
- Threads and markers show only while the slice's diff is the active tab of its group. They hide
  while another tab is in front and come back with it. VS Code shows threads in every editor of
  their URI. For a working-tree guide the right side is the file on disk, so they also show in other
  editors of that file while the diff is in front.
- Guide text is untrusted. Notes and tree items show it as plain text, never as Markdown or HTML.

## 12. Security and runtime rules

Inherited from self-review's runtime guarantees:

- Spawn git with argv arrays, never shell strings. Git runs only through core. The extension starts no other process.
- Every review write goes through `publishReview`. The only other writes are: Apply through core,
  the extension's own storage, and config templates the user asked to create.
- Treat review XML, comment bodies and guides as untrusted:
  - render comment Markdown without `isTrusted` and without `supportHtml`;
  - never run commands from links in reviewed content.
- No network access, telemetry or forge posting.
- Respect the project-config restrictions core enforces on output paths and git options.

## 13. Reference

### 13.1 Minimum VS Code version

`^1.97.0`, required by paste and file-level comments.

| API | Since | Checked against |
| --- | --- | --- |
| `comments.createCommentController` | 1.35 | first `@types/vscode` with the symbol |
| `TabInputTextDiff` | 1.67 | `@types/vscode` |
| `vscode.changes` command | 1.85 | `extHostApiCommands.ts` at release tags |
| `registerDocumentPasteEditProvider` | 1.97 | `@types/vscode`, v1.97 release notes |
| `CommentingRanges.enableFileComments` | 1.97 | `@types/vscode` |
| Comment clipping fix in multi-file diff | 1.147 | issue #334901, milestone 1.147.0 |

- The 1.147 fix is cosmetic and does not raise the minimum.
- VSCodium's latest release is 1.143.17232.
- Cursor 3.19.7 reported VS Code 1.128.0 on 2026-09-04
  ([cluesmith/codev#1608](https://github.com/cluesmith/codev/issues/1608)). Both are supported.

### 13.2 Menus

Checked in `src/vs/workbench/services/actions/common/menusExtensionPoint.ts` on `main`.

- **Stable, used:** `scm/title`, `scm/resourceGroup/context`, `scm/resourceState/context`,
  `editor/title`, `editor/context`, `explorer/context`, `comments/commentThread/title`,
  `comments/commentThread/context`, `comments/comment/title`, `comments/comment/context`,
  `view/title`, `view/item/context`.
- **Proposed, do not use:** `comments/comment/editorActions`,
  `comments/commentThread/additionalActions`, `comments/commentThread/title/context`,
  `scm/historyItem/context`, `scm/history/title`, `multiDiffEditor/resource/title`.
- **When-clause keys:**
  - `scmProvider == git`;
  - `scmResourceGroup` is one of `workingTree`, `index`, `untracked`, `merge`;
  - `isInDiffEditor` and `resourceScheme`, both documented. Avoid `isInDiffRightEditor`: it is
    cleared on focus loss.

### 13.3 Prior art

| Extension | What to take from it |
| --- | --- |
| GitHub Pull Requests (`microsoft/vscode-pull-request-github`) | Patterns: separate original-side URI, paste provider, line remapping. Avoid its proposed APIs. |
| Rubber Duck Review, Local Review to Markdown, Local LLM Review, CodeReview.json | Local export of review comments, smaller in scope |

None combines old- and new-side anchors, file-level and review-level comments, suggestions with
Apply, severity, replies, and a schema-validated output.

## 14. Implementation order

Each step ends with tests passing and a usable extension.

1. **Scaffold.**
   - Repository, esbuild, `@vscode/test-electron`, lint and format setup, CI.
   - `engines ^1.97.0`, `@self-review/core` dependency.
   - Activation on a git workspace.
2. **Read-only review.**
   - Explicit start, `DiffLoader`, side bar file tree, status bar.
   - Open diffs side by side, "Open working file".
3. **Comments.**
   - Comment controller, commenting ranges on both sides, submit with category, replies, edit,
     delete.
   - Model as source of truth.
4. **Publish.** Finish and Discard through `publishReview`. Integration test: published XML
   validates against the v3 XSD.
5. **Drafts and resume.** `DraftStore`, restore on activation, `selfReview.resume`.
6. **Implicit start and comparison selection.** `SourceResolver`, revision handling, untracked files.
7. **Editing and anchors.** `AnchorTracker`, stale handling, Finish conversion. Unit tests cover
   inserts, deletions, moves and index-only lines.
8. **Images.** Paste provider, attach button, storage, publication of assets.
9. **Review-level comments.** Needs the core release (§3).
10. **Apply.** Suggestion rendering and Apply with the dirty-document refusal.
11. **Settings and native review guides.** Config commands, templates, and the guide session, tree, overview, notes and checks (§11).
12. **Release.** Marketplace and Open VSX publishing, README, CHANGELOG.

## 15. Testing

- **Unit (Vitest):** `SourceResolver`, comparison selection, `AnchorTracker`, stale conversion, comment model,
  draft sidecar. Use real `git` in temporary repositories where git behaviour is the subject.
- **Integration (`@vscode/test-electron`):** start, comment, edit, Finish, then validate the output
  against the v3 XSD from `@self-review/core`. Cover reload and restore of drafts.
- **Matrix:** VS Code 1.97 and the latest stable. Smoke-test on VSCodium.

## 16. Open questions

- Saving dirty reviewed files at Finish (§5.3) is a design default. Confirm it while
  implementing step 4.
- How VS Code draws a thread whose lines were all deleted, before the model re-renders it. This
  affects appearance only.
- Whether threads on a `git:` index document survive its reload when the index changes. The model
  re-renders anyway, so this affects flicker only.
- Extension repository name and publisher ID.

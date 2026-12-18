# Self-review for VS Code

Review local Git changes where you edit code. Leave categorized feedback on either side of a diff, reply to comments, and finish with a validated v3 `review.xml` for your coding agent.

![Reviewing a change and replying in a native VS Code diff](screenshots/review.png)

[Watch the 2-minute walkthrough](self-review-demo.mp4) for a complete review, including draft recovery and applying a suggestion.

## Start a review

1. Open a trusted local Git repository in VS Code 1.97 or later with the built-in Git extension enabled.
2. Open a file in **Source Control**, then use the comment icon beside a changed line. Select multiple lines for a range. Choose **Submit Comment** and pick a category. The first submitted comment starts the review.
3. Click the review in the status bar to see files and discussions. You can also run **Self-review: Start Review** or **Self-review: Resume Review** from the Command Palette.

Use the editor's file comment action for feedback on a whole file. For a general note, use the comment button in the Self-review sidebar. A selection in the editor prefills the note with its location and code. Use **Attach Image** or paste a PNG, JPEG, GIF, or WebP into a comment. Images are stored locally and exported beside the XML in `.self-review-assets/`.

Switch the diff to side-by-side mode to comment on deleted lines. If VS Code switches to inline mode in a narrow window, widen the editor or turn off **Diff Editor › Use Inline View When Space Is Limited**. Open an untracked file during an active review to include it by commenting. A staged change is ultimately compared against the working tree. Incompatible historical comparisons are refused.

## Edit, resume, and finish

- Keep editing the working file. Self-review follows anchored lines and groups missing ones under **Stale comments**. At Finish, you can convert these into file or review notes with the original code quoted.
- Submitted comments are autosaved in workspace storage. Reopen the workspace to restore a draft. **Discard Review** removes it after confirmation.
- Resume a local review XML to see suggestions. **Apply Suggestion** requires a saved file and an exact match. The extension cannot author new suggestions.
- **Finish Review** prompts to save dirty reviewed files, refreshes the diff, and writes the configured output, normally `review.xml`. Publication errors leave the review open.

The extension uses the native diff editor, Comments panel, and sidebar. It does not send reviews anywhere, run an AI model, or fetch remote pull requests. Merge conflicts are outside the review workflow.

## Configuration and guides

Use the sidebar gear to open `.self-review.yaml` or `~/.config/self-review/config.yaml`. Core reads categories, ignore patterns, output location, and diff limits. VS Code controls visual settings.

**Open Guide in self-review** opens a validated guide XML in the optional desktop app. Set `selfReview.desktopPath` if the executable is outside PATH. Install it with `brew install --cask e0ipso/self-review/self-review` on macOS or `brew install e0ipso/self-review/self-review` on Linux. See the [desktop user guide](https://github.com/e0ipso/self-review/blob/main/docs/user-guide.md).

## Development

Use Node 24 and Git. Until [#229](https://github.com/e0ipso/self-review/issues/229) ships, npm links core and types from a sibling checkout at `../self-review`. Use a revision with review-level XML support. For a fresh checkout, run the following from this extension directory.

```sh
(cd ../self-review && npm ci --ignore-scripts && npm run build -w @self-review/types -w @self-review/config -w @self-review/core)
npm ci
```

After changing upstream sources, rebuild the affected packages and the extension. The npm links stay in place. Press F5 to launch an Extension Development Host. Run `npm run check` and `npm test` for static checks and Vitest. The integration suite needs `xmllint` and a graphical session. Use `npm run integration` or the Linux CI command in `.github/workflows/test.yml`. Set `VSCODE_VERSION=1.97.2` for the minimum release line or `CODE_BIN` to an absolute VSCodium executable. Set `SHOTS` to an existing directory on X11 with ImageMagick and xwininfo for screenshots.

Run `npm run package`, then use **Extensions: Install from VSIX**. The VSIX bundles the extension and the XML validation worker. The installed extension is self-contained.

CI checks out the two repositories side by side. Set the repository variable `SELF_REVIEW_REF` to a pushed branch or commit containing #229 until it reaches main. The default is main. After the npm release, pin both dependencies to the released versions, remove the sibling checkout steps, and update the license and worker resolution in `build.cjs`. Verify the publisher ID before using the manual Publish option with `VSCE_PAT` and `OVSX_PAT` in the release environment.

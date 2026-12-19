# Self Review for VS Code

**Review your coding agent's local Git changes like a pull request, right in VS Code.**

Leave comments in the diff, reply to AI findings, and apply suggested fixes. When you finish, Self Review exports one validated `review.xml` that you hand back to your agent.

[Build and install the preview](#get-started) · [Watch the walkthrough](#see-it-in-two-minutes)

![An AI finding with a suggested fix and the reviewer's reply, inside a native VS Code diff](screenshots/review.png)

## See it in two minutes

[![Play the 2-minute walkthrough](screenshots/walkthrough.png)](https://cdn.jsdelivr.net/gh/e0ipso/self-review-vscode@main/self-review-demo.mp4)

Watch a reviewer start a review from Source Control, check an AI finding against its callers, and apply a suggested fix. [Open the walkthrough video (MP4, 2:22)](https://cdn.jsdelivr.net/gh/e0ipso/self-review-vscode@main/self-review-demo.mp4)

## Get started

Self Review is a 0.1.0 preview. It is not on the Marketplace yet, so you build it from source. You need Node 26, Git, and a checkout of [self-review](https://github.com/e0ipso/self-review) beside this one. Follow [Development](#development) to build the VSIX, then run **Extensions: Install from VSIX** in VS Code 1.97 or later. Open a trusted local Git repository with the built-in Git extension enabled.

1. Open a Git diff in **Source Control** or compare two revisions in the Git graph. You can comment in a single-file or multi-file diff.
2. Click a changed line or select a range, then choose **Comment on Selected Lines** (the speech bubbles in the diff toolbar). This opens a Self Review thread directly, even when other extensions offer comments. The **+** beside the line number may ask you to choose a provider.
3. Write your comment, choose **Submit Comment**, and pick a category. Submitting your first comment starts the review.
4. Click the review in the status bar to see all files and discussions.
5. Choose **Finish Review** to write `review.xml`.

You can also run **Self Review: Start Review** or **Self Review: Resume Review** from the Command Palette.

## Why review in your editor

- **Read beyond the diff.** From the working side of the diff, use **Go to Definition**, then **Find All References** in the source editor to inspect callers. Then return to the comment you were writing.
- **Give feedback your agent can act on.** Categorize a thread (question, bug, security, style, task, or nit) and anchor it to a line, a file, or the whole review. Replies stay with their thread. Your agent gets a validated XML file instead of a paragraph pasted into a chat.
- **Check an AI review.** Delete the findings that are wrong, reply to the rest, and apply a working-side suggestion when the saved code still matches.
- **Keep editing while you review.** Comments follow their lines as you change the file. If a line disappears, its comment moves to **Stale comments** instead of vanishing.
- **Stay local.** Self Review saves drafts in VS Code's workspace storage and exports feedback to a local file. It needs no account and runs no AI model.

![Writing a comment on a changed line and choosing its category: question, bug, security, style, task, or nit](screenshots/category.png)

Choose a category when you submit a comment. Paste a screenshot or use **Attach Image** to include one.

## How it fits your workflow

1. Your coding agent changes code in a local Git repository.
2. Review the changes yourself, or get an AI review first. Run `/self-review-critique HEAD` in your agent, choose **Resume Review**, and open the generated `review.xml`.
3. Click **Finish Review**. Self Review writes `review.xml`, with any images in `.self-review-assets/`.
4. Paste the copied prompt into your coding assistant and send it. The prompt contains `/self-review-apply` and the full path to the saved review. For Codex, change the leading `/` to `$`.

**Finish Review** replaces the clipboard contents after a successful save and shows a notification. To copy the prompt again, right-click the XML file in Explorer or run **Self Review: Copy Apply Prompt**.

The `/self-review-*` commands are agent skills from the [self-review](https://github.com/e0ipso/self-review) project. [Install the skills](https://github.com/e0ipso/self-review/blob/main/docs/user-guide.md#install) to use them with your agent.

## Tips

- **Whole files and the whole review.** Use the editor's file comment action for a file. Use the comment button in the sidebar for a general note. If you select code first, the note quotes it with its location.
- **Deleted lines.** Switch the diff to side-by-side mode to comment on them. If VS Code goes inline in a narrow window, widen the editor or turn off **Diff Editor › Use Inline View When Space Is Limited**.
- **New files.** Open an untracked file during a review and comment on it to include it.
- **Staged changes.** Comments on staged changes follow the index.
- **Commit comparisons.** The first comment selects the comparison, even if you started an empty review. Self Review saves both commit IDs so you can resume after branches move. Finish or discard a review with comments before switching comparisons. Apply is available only when reviewing the working tree.
- **Suggestions.** **Apply Suggestion** needs a saved file whose code matches the suggestion exactly. The extension shows and applies suggestions from a review XML but cannot write new ones.
- **Stale comments.** At Finish, you can turn stale comments into file or review notes that quote the original code.
- **Drafts.** Reopen the workspace to restore a review. **Discard Review** deletes it after you confirm.
- **Finishing.** **Finish Review** asks you to save reviewed files, refreshes the diff, and writes the output file. If writing fails, the review stays open.

Merge conflicts and remote pull requests are outside the review workflow.

## Configuration and guides

Click the gear in the sidebar to open `.self-review.yaml` or `~/.config/self-review/config.yaml`. These files set categories, ignore patterns, the output location, and diff limits. VS Code settings control how things look.

`/self-review-guide` writes a `review.guide.xml` walkthrough that orders the files into reading groups. **Open Guide in Self Review** opens it in the Self Review desktop app. Set `selfReview.desktopPath` if the executable is not on your PATH. Install the app with `brew install --cask e0ipso/self-review/self-review` on macOS or `brew install e0ipso/self-review/self-review` on Linux. See the [desktop user guide](https://github.com/e0ipso/self-review/blob/main/docs/user-guide.md).

## Development

Use Node 26 and Git. Until [#229](https://github.com/e0ipso/self-review/issues/229) ships, npm links core and types from a sibling checkout at `../self-review`. Use the self-review revision pinned in [the workflow](.github/workflows/test.yml) for review-level XML support. For a fresh checkout, run the following from this extension directory.

```sh
(cd ../self-review && npm ci --ignore-scripts && npm run build -w @self-review/types -w @self-review/config -w @self-review/core)
npm ci
```

After changing upstream sources, rebuild the affected packages and the extension. The npm links stay in place. Press F5 to launch an Extension Development Host. Run `npm run check` and `npm test` for static checks and Vitest. The integration suite needs `xmllint` and a graphical session. Use `npm run integration` or the Linux CI command in `.github/workflows/test.yml`. Set `VSCODE_VERSION=1.97.2` for the minimum release line or `CODE_BIN` to an absolute VSCodium executable. Set `SHOTS` to an existing directory on X11 with ImageMagick and xwininfo for screenshots.

Run `npm run package`, then use **Extensions: Install from VSIX**. The VSIX bundles the extension and the XML validation worker. The installed extension is self-contained.

CI checks out the two repositories side by side. The repository variable `SELF_REVIEW_REF` can override the pinned revision with another branch or commit containing #229. After the npm release, pin both dependencies to the released versions, remove the sibling checkout steps, and update the license and worker resolution in `build.cjs`. Verify the publisher ID before the first release.

### Releases

[semantic-release](https://semantic-release.gitbook.io/) publishes from `main` after the test job passes; see [`.releaserc.json`](.releaserc.json). It reads [Conventional Commits](https://www.conventionalcommits.org/) since the last tag: `fix:` makes a patch release, `feat:` a minor release, and `BREAKING CHANGE:` a major release. Other commits do not make a release. A release updates `package.json` and `CHANGELOG.md` in a `chore(release)` commit and tags it. It attaches the VSIX to a GitHub release. The `publish` job then publishes that VSIX to the VS Code Marketplace and Open VSX with trusted publishing (OIDC), so the repository stores no registry token. Both registries trust only `.github/workflows/test.yml` in the `release` environment. To preview the next version without publishing, run `npx semantic-release --dry-run --no-ci --plugins @semantic-release/commit-analyzer,@semantic-release/release-notes-generator`.

# Self Review for VS Code

**Review your coding agent's local Git changes like a pull request, right in VS Code.**

Leave comments in the diff, reply to AI findings, and apply suggested fixes. When you finish, Self Review exports one validated `review.xml` that you hand back to your agent.

[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=e0ipso.self-review-vscode) · [Open VSX](https://open-vsx.org/extension/e0ipso/self-review-vscode) · [Watch the walkthrough](#see-it-in-two-minutes)

![An AI finding with a suggested fix and the reviewer's reply, inside a native VS Code diff](screenshots/review.png)

## See it in two minutes

[![Play the 2-minute walkthrough](screenshots/walkthrough.png)](https://cdn.jsdelivr.net/gh/e0ipso/self-review-vscode@main/self-review-demo.mp4)

Start a review, check an AI finding against its callers, and apply a suggested fix. [Open the video (MP4, 2:22)](https://cdn.jsdelivr.net/gh/e0ipso/self-review-vscode@main/self-review-demo.mp4)

## Why review in your editor

- **Read beyond the diff.** Use **Go to Definition** and **Find All References** to inspect callers, then return to the comment you were writing.
- **Give feedback your agent can act on.** Categorize a thread (question, bug, security, style, task, or nit) and anchor it to a line, a file, or the whole review. Your agent gets a validated XML file instead of a paragraph pasted into a chat.
- **Check an AI review.** Delete the findings that are wrong, reply to the rest, and apply a suggested fix in one click.
- **Keep editing while you review.** Comments follow their lines as you change the file.
- **Stay local.** Drafts live in VS Code's workspace storage and feedback exports to a local file. It needs no account and runs no AI model.

![Writing a comment on a changed line and choosing its category: question, bug, security, style, task, or nit](screenshots/category.png)

## How it works

1. Open a Git diff in **Source Control**, or compare two revisions in the Git graph, or open a commit's changes in GitLens.
2. Select lines, choose **Comment on Selected Lines**, pick a category, and submit. Your first comment starts the review. Paste a screenshot or use **Attach Image** to add one.
3. Choose **Finish Review**. Self Review writes `review.xml` and copies a prompt for your agent.
4. Paste the prompt into your coding assistant. It runs `/self-review-apply` on your feedback.

Want an AI review first? Run `/self-review-critique HEAD` in your agent, choose **Resume Review**, and open the generated `review.xml`. The `/self-review-*` commands are agent skills from the [self-review](https://github.com/e0ipso/self-review) project; [install them](https://github.com/e0ipso/self-review/blob/main/docs/user-guide.md#install) first.

## Guided reviews

`/self-review-guide` writes a walkthrough that orders the changed files into reading groups. **Open Guide in Self Review** opens it in the [Self Review desktop app](https://github.com/e0ipso/self-review/blob/main/docs/user-guide.md). Install the app with `brew install --cask e0ipso/self-review/self-review` on macOS or `brew install e0ipso/self-review/self-review` on Linux. If the executable is not on your PATH, set `selfReview.desktopPath`.

## Tips

- **Whole files and the whole review.** Use the editor's file comment action for a file, or the sidebar comment button for a general note.
- **Deleted lines.** Switch the diff to side-by-side mode to comment on them.
- **New files.** Open an untracked file during a review and comment on it to include it.
- **Apply Suggestion.** It needs a saved file whose code still matches the suggestion.

Merge conflicts and remote pull requests are outside the review workflow.

## Contributing

Build instructions, tests, and the release process are in [CONTRIBUTING.md](CONTRIBUTING.md).

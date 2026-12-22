# Self Review for VS Code

**Review your coding agent's local Git changes like a pull request, right in VS Code.**

Leave comments in the diff, reply to AI findings, and apply suggested fixes. When you finish, Self Review exports one validated `review.xml` that you hand back to your agent.

[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=e0ipso.self-review-vscode) · [Open VSX](https://open-vsx.org/extension/e0ipso/self-review-vscode) · [Watch the walkthrough](#see-it-in-three-minutes)

![An AI finding with a suggested fix and the reviewer's reply, inside a native VS Code diff](screenshots/review.png)

## See it in three minutes

[![Watch three ways to review AI changes in VS Code](screenshots/self-review-promo.jpg)](https://cdn.jsdelivr.net/gh/e0ipso/self-review-vscode@main/self-review-promo.mp4)

An agent adds free shipping on orders over $50. Watch a reviewer inspect the diff, challenge AI findings, and follow a guide to uncover a surprise $5 fee at checkout. [Open the video (MP4, 3:00)](https://cdn.jsdelivr.net/gh/e0ipso/self-review-vscode@main/self-review-promo.mp4)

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

`/self-review-guide` writes a walkthrough file, `review.guide.xml`, that orders the changed files into chapters. Self Review opens it inside VS Code. It does not start another app.

1. Run **Self Review: Open Review Guide** from the Command Palette and pick the file, or right-click an `.xml` file in the Explorer and choose **Open Review Guide**.
2. Read the overview. It opens as a Markdown preview.
3. Step through the chapters in the Self Review side bar. Each chapter lists its slices, the parts of files it covers. Use **Next Guide Stop** and **Previous Guide Stop** in the view title to move in reading order.
4. Comment on the diffs as in any review, then choose **Finish Review**.

A slice opens the full-file diff, so go to definition and references work. The hunks of the slice have a marker on the left, and the editor scrolls to the first one. The guide's notes show as read-only comments in the diff. They are separate from your own comments. A note can carry a check. Tick it with the checkbox in the side bar or the action on the note. Checks last for the current session only. Self Review does not save them or write them to `review.xml`.

Limits:

- It opens version 2 guides for local changes: a commit pair, staged changes, or working-tree changes. It refuses guides for pull request or merge request snapshots.
- Notes on deleted lines show only in side-by-side diffs. In an inline diff (`diffEditor.renderSideBySide` is off), Self Review shows a message once and hides those notes.
- Only one review can run at a time. An active review in any repository of the workspace, or a saved draft you have not restored, blocks opening a guide. Finish or discard it first.
- Notes and markers show while the slice's diff is the front tab of its editor group. They hide while another tab is in front and come back with the diff. For a working-tree guide, they also show in other editors of the same file while the diff is in front.
- The overview preview loads nothing from the guide. Images, HTML and math show as text, and code blocks, diagrams included, show as source.
- Finish never writes the review over the guide file. If `output-file` points at the guide, Finish stops and keeps your comments.
- The setting `selfReview.desktopPath` no longer exists. Remove it from your settings.

## Tips

- **Whole files and the whole review.** Use the editor's file comment action for a file, or the sidebar comment button for a general note.
- **Deleted lines.** Switch the diff to side-by-side mode to comment on them.
- **New files.** Open an untracked file during a review and comment on it to include it.
- **Apply Suggestion.** It needs a saved file whose code still matches the suggestion.

Merge conflicts and remote pull requests are outside the review workflow.

## Contributing

Build instructions, tests, and the release process are in [CONTRIBUTING.md](CONTRIBUTING.md).

---

<sub>Thanks to [facine](https://github.com/facine) for the inspiration ❤️</sub>

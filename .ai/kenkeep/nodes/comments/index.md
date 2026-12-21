# kenkeep Index: comments

↑ Parent: [kenkeep](../index.md)

> kenkeep navigation: the injected body above is the root index node, the top-level catalog of branches and root-level leaves. Do not expect the whole knowledge base here; descend on demand. Read the root index node, pick one or more branches whose intent and tags match your task (several branches can be relevant), and read those branch `index.md` nodes. Descend further only where the task needs it, opening only the leaves you have confirmed are relevant. Follow each leaf's `relates_to` and `depends_on` cross edges to reach related leaves in other branches. You decide how deep to go per branch.

> This index only orients you; leaves hold the durable guidance. Open at least one relevant leaf before acting.

## Subfolders
_None._

## Conventions (how we build)
- Open [**Keep the comment model as the source of truth, not VS Code threads**](practice-comment-model-is-source-of-truth.md) to learn about: VS Code comment threads are a disposable view of CommentModel; the model owns thread.range. #comments #architecture
- Open [**Key comment thread caches on the full URI string**](practice-key-thread-caches-on-full-uri.md) to learn about: Include the URI query in thread cache keys; keying on file names causes collisions between diff sides. #comments #gotcha
- Open [**Open diffs side by side; inline mode blocks original-side comments**](practice-original-side-comments-need-side-by-side.md) to learn about: VS Code disables original-side commenting in inline diff mode, so open diffs with renderSideBySide true. #comments #diff #gotcha
- Open [**Store image attachments in workspace storage, not the repository**](practice-store-attachments-in-workspace-storage.md) to learn about: VS Code renders local images only from specific roots, so attachments live under context.storageUri. #attachments #images #gotcha
- Open [**Track comment anchor ranges in the extension; VS Code does not report moves**](practice-track-anchor-ranges-in-extension.md) to learn about: VS Code moves threads on screen after edits but never sends the new range back; AnchorTracker must. #anchors #comments #gotcha

## Components (what exists)
- Open [**Comment kinds, categories and the submit flow**](map-comment-kinds-and-submit.md) to learn about: Line, file-level and review-level comments; category quick pick on submit; suggestions and Apply. #comments #review
- Open [**Comment anchors and stale-comment conversion**](map-anchors-and-stale-comments.md) to learn about: How line comments are anchored, when they go stale, and how Finish converts stale ones. #anchors #comments

## By topic

### #comments
- Open [**Key comment thread caches on the full URI string**](practice-key-thread-caches-on-full-uri.md) — Include the URI query in thread cache keys; keying on file names causes collisions between diff sides.
- Open [**Track comment anchor ranges in the extension; VS Code does not report moves**](practice-track-anchor-ranges-in-extension.md) — VS Code moves threads on screen after edits but never sends the new range back; AnchorTracker must.
- Open [**Comment anchors and stale-comment conversion**](map-anchors-and-stale-comments.md) — How line comments are anchored, when they go stale, and how Finish converts stale ones.
### #gotcha
- Open [**Key comment thread caches on the full URI string**](practice-key-thread-caches-on-full-uri.md) — Include the URI query in thread cache keys; keying on file names causes collisions between diff sides.
- Open [**Open diffs side by side; inline mode blocks original-side comments**](practice-original-side-comments-need-side-by-side.md) — VS Code disables original-side commenting in inline diff mode, so open diffs with renderSideBySide true.
- Open [**Track comment anchor ranges in the extension; VS Code does not report moves**](practice-track-anchor-ranges-in-extension.md) — VS Code moves threads on screen after edits but never sends the new range back; AnchorTracker must.
### #anchors
- Open [**Comment anchors and stale-comment conversion**](map-anchors-and-stale-comments.md) — How line comments are anchored, when they go stale, and how Finish converts stale ones.
- Open [**Track comment anchor ranges in the extension; VS Code does not report moves**](practice-track-anchor-ranges-in-extension.md) — VS Code moves threads on screen after edits but never sends the new range back; AnchorTracker must.
### #architecture
- Open [**Use native VS Code UI only; no webviews**](../extension/practice-native-ui-only.md) — Build the UI from the diff editor, Comments API, tree view, status bar and quick picks; no webview.
- Open [**Delegate review work to @self-review/core; never reimplement it**](../review/practice-use-core-for-review-work.md) — Diff loading, XML, publication, config loading and Apply all go through @self-review/core.
- Open [**Extension module layout**](../extension/map-extension-modules.md) — Responsibilities of the extension's modules, from ReviewController to the native guide modules.
### #attachments
- Open [**Store image attachments in workspace storage, not the repository**](practice-store-attachments-in-workspace-storage.md) — VS Code renders local images only from specific roots, so attachments live under context.storageUri.
### #diff
- Open [**Review lifecycle, source widening and diff reloads**](../review/map-review-lifecycle-and-widening.md) — How a review starts, widens its single git diff base, reloads the authoritative diff, and finishes.
- Open [**Open diffs side by side; inline mode blocks original-side comments**](practice-original-side-comments-need-side-by-side.md) — VS Code disables original-side commenting in inline diff mode, so open diffs with renderSideBySide true.
- Open [**VS Code git diff URI pairs and how they map to a diff base**](../review/map-vscode-git-diff-uris.md) — Which URI pair the built-in git extension opens for each SCM view, and what base each implies.
### #images
- Open [**Store image attachments in workspace storage, not the repository**](practice-store-attachments-in-workspace-storage.md) — VS Code renders local images only from specific roots, so attachments live under context.storageUri.
### #review
- Open [**Comment kinds, categories and the submit flow**](map-comment-kinds-and-submit.md) — Line, file-level and review-level comments; category quick pick on submit; suggestions and Apply.
- Open [**Review lifecycle, source widening and diff reloads**](../review/map-review-lifecycle-and-widening.md) — How a review starts, widens its single git diff base, reloads the authoritative diff, and finishes.
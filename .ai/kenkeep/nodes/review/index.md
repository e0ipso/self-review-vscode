# kenkeep Index: review

↑ Parent: [kenkeep](../index.md)

> kenkeep navigation: the injected body above is the root index node, the top-level catalog of branches and root-level leaves. Do not expect the whole knowledge base here; descend on demand. Read the root index node, pick one or more branches whose intent and tags match your task (several branches can be relevant), and read those branch `index.md` nodes. Descend further only where the task needs it, opening only the leaves you have confirmed are relevant. Follow each leaf's `relates_to` and `depends_on` cross edges to reach related leaves in other branches. You decide how deep to go per branch.

> This index only orients you; leaves hold the durable guidance. Open at least one relevant leaf before acting.

## Subfolders
_None._

## Conventions (how we build)
- Open [**Delegate review work to @self-review/core; never reimplement it**](practice-use-core-for-review-work.md) to learn about: Diff loading, XML, publication, config loading and Apply all go through @self-review/core. #core #architecture
- Open [**Use repository-relative review paths in the apply prompt**](practice-use-repository-relative-review-paths-in-the-apply-prompt.md) to learn about: The copied /self-review-apply prompt and its notification use a repo-relative path when the review file is inside the repo. #apply #clipboard #paths #ux

## Components (what exists)
- Open [**@self-review/core APIs used by the extension**](map-core-api-surface.md) to learn about: Which @self-review/core exports cover sessions, diffs, config, publishing, resume, Apply, paths and guides. #core #api
- Open [**Review lifecycle, source widening and diff reloads**](map-review-lifecycle-and-widening.md) to learn about: How a review starts, widens its single git diff base, reloads the authoritative diff, and finishes. #review #lifecycle #diff
- Open [**VS Code git diff URI pairs and how they map to a diff base**](map-vscode-git-diff-uris.md) to learn about: Which URI pair the built-in git extension opens for each SCM view, and what base each implies. #diff #git #vscode-api

## By topic

### #core
- Open [**@self-review/core APIs used by the extension**](map-core-api-surface.md) — Which @self-review/core exports cover sessions, diffs, config, publishing, resume, Apply, paths and guides.
- Open [**Delegate review work to @self-review/core; never reimplement it**](practice-use-core-for-review-work.md) — Diff loading, XML, publication, config loading and Apply all go through @self-review/core.
### #diff
- Open [**Review lifecycle, source widening and diff reloads**](map-review-lifecycle-and-widening.md) — How a review starts, widens its single git diff base, reloads the authoritative diff, and finishes.
- Open [**Open diffs side by side; inline mode blocks original-side comments**](../comments/practice-original-side-comments-need-side-by-side.md) — VS Code disables original-side commenting in inline diff mode, so open diffs with renderSideBySide true.
- Open [**VS Code git diff URI pairs and how they map to a diff base**](map-vscode-git-diff-uris.md) — Which URI pair the built-in git extension opens for each SCM view, and what base each implies.
### #api
- Open [**@self-review/core APIs used by the extension**](map-core-api-surface.md) — Which @self-review/core exports cover sessions, diffs, config, publishing, resume, Apply, paths and guides.
### #apply
- Open [**Use repository-relative review paths in the apply prompt**](practice-use-repository-relative-review-paths-in-the-apply-prompt.md) — The copied /self-review-apply prompt and its notification use a repo-relative path when the review file is inside the repo.
### #architecture
- Open [**Use native VS Code UI only; no webviews**](../extension/practice-native-ui-only.md) — Build the UI from the diff editor, Comments API, tree view, status bar and quick picks; no webview.
- Open [**Delegate review work to @self-review/core; never reimplement it**](practice-use-core-for-review-work.md) — Diff loading, XML, publication, config loading and Apply all go through @self-review/core.
- Open [**Extension module layout**](../extension/map-extension-modules.md) — Responsibilities of the extension's modules, from ReviewController to the native guide modules.
### #clipboard
- Open [**Use repository-relative review paths in the apply prompt**](practice-use-repository-relative-review-paths-in-the-apply-prompt.md) — The copied /self-review-apply prompt and its notification use a repo-relative path when the review file is inside the repo.
### #git
- Open [**VS Code git diff URI pairs and how they map to a diff base**](map-vscode-git-diff-uris.md) — Which URI pair the built-in git extension opens for each SCM view, and what base each implies.
### #lifecycle
- Open [**Review lifecycle, source widening and diff reloads**](map-review-lifecycle-and-widening.md) — How a review starts, widens its single git diff base, reloads the authoritative diff, and finishes.
### #paths
- Open [**Use repository-relative review paths in the apply prompt**](practice-use-repository-relative-review-paths-in-the-apply-prompt.md) — The copied /self-review-apply prompt and its notification use a repo-relative path when the review file is inside the repo.
### #review
- Open [**Comment kinds, categories and the submit flow**](../comments/map-comment-kinds-and-submit.md) — Line, file-level and review-level comments; category quick pick on submit; suggestions and Apply.
- Open [**Review lifecycle, source widening and diff reloads**](map-review-lifecycle-and-widening.md) — How a review starts, widens its single git diff base, reloads the authoritative diff, and finishes.
### #ux
- Open [**Use repository-relative review paths in the apply prompt**](practice-use-repository-relative-review-paths-in-the-apply-prompt.md) — The copied /self-review-apply prompt and its notification use a repo-relative path when the review file is inside the repo.
### #vscode-api
- Open [**Target VS Code ^1.97.0 as the minimum engine**](../extension/practice-minimum-vscode-version.md) — engines.vscode is ^1.97.0 because document paste and file-level comments became stable in 1.97.
- Open [**Use only stable VS Code APIs and menus**](../extension/practice-avoid-proposed-vscode-apis.md) — Proposed menus and APIs are off limits; avoid the isInDiffRightEditor when-clause key.
- Open [**VS Code git diff URI pairs and how they map to a diff base**](map-vscode-git-diff-uris.md) — Which URI pair the built-in git extension opens for each SCM view, and what base each implies.
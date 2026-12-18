# kenkeep Index: testing

↑ Parent: [kenkeep](../index.md)

> kenkeep navigation: the injected body above is the root index node, the top-level catalog of branches and root-level leaves. Do not expect the whole knowledge base here; descend on demand. Read the root index node, pick one or more branches whose intent and tags match your task (several branches can be relevant), and read those branch `index.md` nodes. Descend further only where the task needs it, opening only the leaves you have confirmed are relevant. Follow each leaf's `relates_to` and `depends_on` cross edges to reach related leaves in other branches. You decide how deep to go per branch.

> This index only orients you; leaves hold the durable guidance. Open at least one relevant leaf before acting.

## Subfolders
_None._

## Conventions (how we build)
- Open [**Test with Vitest units, test-electron integration and a version matrix**](practice-testing-strategy.md) to learn about: Unit tests use Vitest and real git; integration runs in @vscode/test-electron and validates output against the v3 XSD. #testing #tooling

## Components (what exists)
- Open [**Headless editor focus in packaged extension tests**](map-headless-editor-focus-in-packaged-extension-tests.md) to learn about: The Linux integration host uses a window manager inside Xvfb so Submit reaches the native comment editor. #testing #tooling #comments

## By topic

### #testing
- Open [**Test with Vitest units, test-electron integration and a version matrix**](practice-testing-strategy.md) — Unit tests use Vitest and real git; integration runs in @vscode/test-electron and validates output against the v3 XSD.
- Open [**Headless editor focus in packaged extension tests**](map-headless-editor-focus-in-packaged-extension-tests.md) — The Linux integration host uses a window manager inside Xvfb so Submit reaches the native comment editor.
### #tooling
- Open [**Test with Vitest units, test-electron integration and a version matrix**](practice-testing-strategy.md) — Unit tests use Vitest and real git; integration runs in @vscode/test-electron and validates output against the v3 XSD.
- Open [**Headless editor focus in packaged extension tests**](map-headless-editor-focus-in-packaged-extension-tests.md) — The Linux integration host uses a window manager inside Xvfb so Submit reaches the native comment editor.
- Open [**Use conventional VS Code extension technologies and patterns**](../extension/practice-use-conventional-vs-code-extension-technologies-and-patterns.md) — Prefer established VS Code extension tooling and implementation strategies when choosing how to build a feature.
### #comments
- Open [**Key comment thread caches on the full URI string**](../comments/practice-key-thread-caches-on-full-uri.md) — Include the URI query in thread cache keys; keying on file names causes collisions between diff sides.
- Open [**Track comment anchor ranges in the extension; VS Code does not report moves**](../comments/practice-track-anchor-ranges-in-extension.md) — VS Code moves threads on screen after edits but never sends the new range back; AnchorTracker must.
- Open [**Comment anchors and stale-comment conversion**](../comments/map-anchors-and-stale-comments.md) — How line comments are anchored, when they go stale, and how Finish converts stale ones.
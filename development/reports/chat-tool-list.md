# Chat tool rows and failure counts

## Internal dispatch row

The desktop command surface commits an authorized command through an internal delegated call in `apps/desktop/src/main/commands/mcp.ts`. The desktop client assigns the continuation a fresh call ID before posting it to the daemon. The installed daemon emits a tool-use event with the continuation's name and input before executing it (`@jini-ai/daemon@0.7.57`, `dist/delegated-tool-bridge.js:231–235`). Desktop chat forwarded that implementation event alongside the public call. The chat package folds its recognized wrappers, and this app-specific continuation arrived as an independent row. Its name falls through to the generic expandable card, which receives the dispatch envelope as its detail input (`@jini-ai/chat@0.7.57`, `dist/react/components/ToolCard.js:179–182,286–287`).

The desktop's existing AG-UI projection now omits the internal use and its paired results. The history projection also removes those events from older messages. The visible call and its result remain available, and the run event log retains its diagnostic data.

## Failure count mismatch

The installed `@jini-ai/chat@0.7.57` package uses two failure-counting rules. `dist/react/tool-call-display.js:53–72,198–199` excludes failed rows that a later success retried. `dist/react/components/MessageRow.usage.js:34–38` uses `dist/core/tool-events.js:182–195`, which deliberately counts failed call IDs even after a successful retry with a different ID. The package needs a shared failure definition for both labels.

## Verification

A synthetic finished message rendered through the published row reproduced “Used 11 tools · 1 failed” and “Finished with 3 tool errors” from three failed calls and two successful retries. A second DOM check expanded the internal dispatch row and found both internal JSON keys. Applying the history projection reduced two rows to one and removed both keys. The focused IPC and history tests passed 21 of 21, including two new regressions.

In the built web host, a synthetic turn executed a registry command with no internal continuation in its stream. A saved reply seeded with a legacy dispatch receipt reopened with one visible tool row, one failure in both labels, and no dispatch fields in the expanded details. The visible command still displayed its empty input as `{}` and repeated its failure text. The copy control looked like plain text, and the chat list title and engine label were abbreviated.

The repository checks ran locally. All gate subchecks passed, including the two guard subchecks rerun with the verified main SHA after the initial run lacked a trusted base. Guard fixtures, the workflow guard, and the pre-push quick check passed. The hook comparison reported 112 findings on both revisions and zero new findings. The full test runner discovered 1,927 tests. Its six browser launch failures passed in targeted retries using the installed system browser after the pinned browser download returned HTTP 403. No test or guard changed to accommodate the environment.

## CI set after merging main (2026-12-27 UTC)

Run on merge commit `94a25242` (main at `652b60ad`), Linux, Node 24, one step at a time, with the pull request base `bc756e27` as the guard base. The workflow guard, hook check, gates, guard fixtures, full test suite (1,949 tests) and tool coverage (185 tests; 562 of 562 executable tools, 0 failures) all passed. The guards also passed against the newer main commit. No code changes were needed. The pinned browser download was refused by the network, so the preinstalled Chromium of the same major version stood in for it.

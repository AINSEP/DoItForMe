# Overnight bug fixes

Branch `fix/overnight-bugs-1226` starts at `3356c1a9` from `origin/main`.

## 1. First message in Chat

The initial engine-list wait already prevents submission and explains it. The app passes the inventory loading state as `disabled` in [ChatPanel.tsx](../../features/chat/src/react/ChatPanel.tsx#L189). In the published `@jini-ai/chat@0.7.51`, `dist/react/features/chat-pane/components/ChatPaneComposerArea.js:59` disables the composer and `dist/react/features/chat-pane/components/ChatPaneStatus.js:58` displays “Loading available CLIs” when no engine is available yet.

In the built browser host I held the initial inventory RPC, observed the disabled composer and the loading notice, pressed Enter, then released the response and sent a synthetic prompt. The reply arrived. The original `chat-stop-cards.test.mjs` also passed all three tests with its existing 20-second waits. The earlier CI log downloads returned HTTP 403. The reported stall did not reproduce, so its cause remains unconfirmed and this part has no app or package change. A recurrence needs the per-Enter and failure snapshots from the existing diagnostic to distinguish a missed submission from a stalled run.

## 2. Late Office editor activation

The new regression reproduced a stale workspace activation on the base. `doc.open` read the editor, waited for confirmation, then invoked a callback that still held the original run scope. The app now checks the live run instance and workspace revision before dispatching navigation and again before recording the active editor. The session checks cancellation before navigation and after editor confirmation. Workspace changes advance the revision even within the same millisecond.

The regression covers a changed workspace, a replaced run, cancellation, and a current run. `doc.create` and `sheet.create` already return a record and route without activation, as shown in [office.ts](../../features/notes-office/src/tools/office.ts#L68). The five targeted Office, turn policy, and approval test files passed all 43 tests.

## 3. Assistant commands that require an owner decision

- `schedule.reviewProposal` asks the owner to apply or dismiss a specific proposal. An apply card names an existing schedule if the scheduler would update it and shows the effective timing, status, job, delivery, and browser access. The approval is bound to the proposal and any matching saved configuration.
- `template.install` now returns `reviewId` for `template.commit`. Only the chat that prepared the review can request installation. Its card identifies the template, plugin enablement if needed, and collections it would create. The review is checked again when installed.
- `skill.enable` now accepts assistant requests with an owner card for the required terminal and file grants. It names the imported skill and its declared executables and describes the file access policy. Desktop Skills controls still use the existing enable action. The assistant must use an interactive app chat, and scheduled, phone, and channel runs are refused before an approval can be issued. Per-operation terminal and file approvals still apply.

The commands reuse the existing approval cards. Added command examples, usage notes, parity mappings, and browser-host behavior coverage. The targeted skill, recipe, and schedule card unit files passed all 20 tests. The approval-freshness and route-tool-parity checks passed.

The complete `behavior-b.test.mjs` and `behavior-e.test.mjs` rerun passed all 51 tests.

## 4. Older slide, login, and Library findings

All four were already covered on the base. A disposable browser-mode profile started with zero saved logins. Its first login write succeeded and persisted a vault row. An assistant lookup returned only the ID, site, and username. A synthetic assistant turn created a deck, exported it, verified the Library MIME type and PDF header, and renamed the Library item while retaining its extension.

- Slides PDF export is supported by [deck.export](../../features/documents/src/tools/slides/tools.ts#L160).
- The vault accepts first use without an existing key file and generates one during the first write. [Vault initialization](../../features/secrets-vault/src/adapters/secrets.ts#L27)
- Site-scoped saved-login lookup returns metadata only. [logins.list](../../features/secrets-vault/src/tools/login-commands.ts#L247)
- Chat can rename Library files with a Folders item key. [files.rename](../../features/library-media/src/tools/files.ts#L178) · [Library rename implementation](../../features/library-media/src/adapters/files/service.ts#L33)

## 5. Calendar date-range cost

Already fixed on the base. [taskEntries](../../plugins/agent/difm-calendar/src/core/sources.mts#L23) lazily computes the local date range once for all date-only tasks. Timestamped tasks still use instant comparisons. The [existing regression](../../plugins/agent/difm-calendar/src/testing/source-cost.test.mts#L5) checks 3,000 tasks across the New York spring offset change and observes one formatter construction. That regression and the desktop calendar-time file passed.

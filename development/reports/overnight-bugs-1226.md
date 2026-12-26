# Overnight bug fixes

Branch `fix/overnight-bugs-1226` starts at `3356c1a9` from `origin/main`.

## 1. First message in Chat

The initial engine-list wait already prevents submission and explains it. The app passes the inventory loading state as `disabled` in [ChatPanel.tsx](../../features/chat/src/react/ChatPanel.tsx#L189). In the published `@jini-ai/chat@0.7.51`, `dist/react/features/chat-pane/components/ChatPaneComposerArea.js:59` disables the composer and `dist/react/features/chat-pane/components/ChatPaneStatus.js:58` displays “Loading available CLIs” when no engine is available yet.

In the built browser host I held the initial inventory RPC, observed the disabled composer and the loading notice, pressed Enter, then released the response and sent a synthetic prompt. The reply arrived. The original `chat-stop-cards.test.mjs` also passed all three tests with its existing 20-second waits. The earlier CI log downloads returned HTTP 403. The reported stall did not reproduce, so its cause remains unconfirmed and this part has no app or package change. A recurrence needs the per-Enter and failure snapshots from the existing diagnostic to distinguish a missed submission from a stalled run.

## 2. Late Office editor activation

The new regression reproduced a stale workspace activation on the base. `doc.open` read the editor, waited for confirmation, then invoked a callback that still held the original run scope. The app now checks the live run instance and workspace revision before dispatching navigation and again before recording the active editor. The session checks cancellation before navigation and after editor confirmation. Workspace changes advance the revision even within the same millisecond.

The regression covers a changed workspace, a replaced run, cancellation, and a current run. `doc.create` and `sheet.create` already return a record and route without activation, as shown in [office.ts](../../features/notes-office/src/tools/office.ts#L68). The five targeted Office, turn policy, and approval test files passed all 43 tests.

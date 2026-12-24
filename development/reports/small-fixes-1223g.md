# Small fixes 1223g
All five parts were still true. Base `85e3052f`, final code commit `85c3863a`. Node 24; no AI chat tests.
## 1. Queued messages survive a reload or quit (fixed)
- Jini 0.7.50 restored queue: rows are marked restored and are sent only when the person presses Send; never auto-sent or in "Continue queue". No files or folders come back, only their names ("Add again before sending"). No typed mark. A delivered message is recognised by id and text in the transcript or its receipts, and its slot is removed at acceptance.
- Fix: the pane passes Jini's browser storage (prefix `difm.chat.queue.v1:`). File names are redacted on write; text is already redacted by the app's `chat.redact` before queuing. After a chat switch the app's held copy (with uploads) wins and the stored copy is hidden. Deleted chats' slots are pruned from the chat list.
- Tests: `chat-queue.test.ts` (reload, own chat, send once, delivered, lost files, redaction, slot removal, deleted chat).
- Behaviour change: with storage, a refused queued batch now stays in the queue with Continue queue, instead of going back to the draft.
- Not checked: a real app restart; a quit between dispatch and acceptance can offer the row again (never sends by itself). Moving a chat to Trash drops its queued messages, also if restored later.
## 2. Cancelled approvals say why (fixed)
- Both adapters ignored the card's reported refusal. External MCP also recorded an expired chat card as declined, and a native dialog never shown as declined.
- Fix: `{ cancelled: true, reason }` with `declined`, `expired`, `stopped`, `browser-changed`, plus `not-shown` and `not-allowed`. Phone review already had a reason; no other bare result found.
- Tests: `external-mcp-confirmation.test.ts`, `ainsep/catalog-approval.test.ts`.
## 3. Permanent delete card (fixed)
- Shows title, kind, time moved to Trash (person's zone); look-alikes get seconds, a readable slug, then 1/2. Binding unchanged. Also fixed: messaging unpair/disconnect, plugin remove/data/notes, watch edit field names. Tests: `trash-card`, `review-card-names`, `messaging-unpair`, `schedule-preview`.
- Still showing ids, keys or code names (left): `page.pluginAccess` permission codes; `task.run` engine and model ids; `taskRun.review` decision word, draft kind or id; `task.saveReference` fact key; `phone.decide` server · tool and raw arguments; `workspace.backup.restoreLocal` raw timestamp; schedule card shows a delivery id when unpaired and a raw byte count.
## 4. Send cards look dangerous (fixed)
- `danger` only picks the confirm button style. Both send commands set it. Test: `messaging-send-card.test.ts`.
- Other `external` commands that can also be irreversible (unchanged): external integration calls, `skill.terminal`, `plugin.control`, `task.run`, `taskRun.review`, `watch.run_now`, schedule run-now and delivery retry, `notification.retry`, `phone.decide`.
## 5. The page opener accepts the app's links (fixed)
- Two checks refused them: main's `screenQueries` and the window's `isAgentPageDestination`. Both now read `packages/contracts/src/page-query.ts`.
- The model's input schema is unchanged (existing tests keep `query` to `tab`): a view is passed as the app link in `page`. Record keys still go through the authorized lookup. Updated the `navigation.open` description and view turn guidance.
- Tightened: `id`/`view`/`task` are no longer accepted on pages that do not read them. Test: `navigation-links.test.ts`. Not checked: opening each link in a running app.
## Commands on the final code commit
| command | exit | counts |
| --- | --- | --- |
| `pnpm run gates` | 0 | |
| `pnpm run guards` | 0 | 34 current findings, none new |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm run features:check` | 0 | 11 workspaces |
| `pnpm test` | 0 | 151 + 746 + 827 = 1724 pass, 0 fail, 0 skipped |
| `pnpm run tool-coverage` | 0 | 177 tests pass; catalog 647, 527 executable all covered, 120 unavailable, 0 failures |
`pnpm test` and tool-coverage used `PLAYWRIGHT_BROWSERS_PATH` mapping expected Chromium 1255 to the installed 1243; nothing installed.

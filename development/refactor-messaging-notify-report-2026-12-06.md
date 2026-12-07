# R2 Messaging and Notifications — 2026-12-06

Started at `000bb188` on `codex/refactor`, after Chat, Secrets Vault and Notes–Office. The slice is the private `@difm/messaging-notify` workspace, scaffolded with the five source-first exports from the Library–Media pilot. It does not import Electron, the app, or another feature.

## What moved

| Before | After |
| --- | --- |
| `packages/messaging/src` | Pairing, exact approval replies, inbound/poll/webhook rules, outbound delivery and receipts in feature core. SQLite pairing, cursors, reply references and migration in feature adapters. Retired `@difm/messaging` and moved its existing test file without running it. |
| Desktop Messaging wiring, webhook, voice queue, events and notification collection | Feature adapters own the slice lifecycle and SQLite I/O. App bridges supply plugin MCP capabilities, scoped Vault credentials, Tasks approval decisions, audio and Chat. Vendor implementations are unchanged in the plugins. |
| Desktop notification wiring, result sources, migration and channel registration | Feature adapters own collection, preferences, navigation tokens, routing and the dashboard contribution. The horizontal `@difm/notifications` kernel still owns reusable delivery, fencing, SQLite outbox and inbox storage. Neither the outbox nor account data was migrated. The moved Messaging and notification-source migration files are byte-identical. |
| Desktop command bodies, settings and bell | One Zod catalog in `./tools` mounts in `main/composition/slices/messaging-notify.ts`. Existing checked IPC requests and authenticated browser HTTP share the registry with MCP. The two Settings tabs and the bell are composed from `./react` with hooks and actions passed as props, relative CSS, the existing Spanish catalog merge, and R1d page boundaries. |
| Existing renderer and native DTOs | Messaging, plugin channel and notification contracts and the shared HTTP(S) link validator are in `@difm/contracts`. App compatibility exports preserve the same URLs, transport names and callers. |

Chat still owns execution, review, cancellation, artifacts and history. Messaging gives Chat a paired route through `PhoneRunIngress` and the `Phone*` approval, attachment and delivery types. Tasks still displays the phone queue and owns the legacy task decision. The Vault `VaultMessagingConnection` consumer uses the same owner-scoped request and credential summary, and the channel opens its existing bound Vault. Notes–Office continues to be reached through Chat and its existing document hooks. Messaging has no direct Office dependency.

Pair, unpair and disconnect now have typed Settings projections and AI parity entries. Connect is still a human-secret step. The assistant can ask for a pairing code to be prepared, but only the owner-facing response contains the code. An AI disconnect uses the registry's destructive review. An outbound message still requires exact channel, account, recipient and text confirmation. The existing legacy IPC aliases and subscriptions remain mounted. A browser-origin notification click still carries a navigation token, and web links remain separate from native notification settings.

The R1d reporter receives poll, webhook, Vault, plugin send and attach, receipt persistence, voice, notification delivery and outbox, native open and Chat handoff faults. Existing fallback and uncertain delivery states, fencing, dedup keys, link routes, quiet hours, retention and read semantics stay in place. The feature's `./testing` exports channel and notification sinks, a memory and SQLite fixture for each persisted port, and `runMessagingStoreContractTests(factory)` and `runNotificationReadContractTests(factory)`. No production caller imports testing.

## Ratchets

Trusted base `bc7baabc`. Both allowance diffs are deletion-only. No guard or exemption was loosened. The 13 frozen files are unchanged.

| Finding group | Before | After |
| --- | ---: | ---: |
| Exact guard allowance | 1,285 | 1,253 |
| Boundary findings, including cycle edges | 177 | 177 |
| Hook injection | 753 | 728 |
| Renderer effects | 181 | 175 |
| Cognitive complexity | 28 | 27 |
| R1d error allowance | 519 | 492 |
| Catch did not use its error | 375 | 355 |
| Uncataloged catch copy | 127 | 120 |
| Vague error copy | 17 | 17 |

`DIFM_GUARD_BASE=bc7baabc pnpm run guards:prepare` dropped 25 hook findings from the Messaging form, bell and Notification Settings, six renderer effects from settings/link/navigation call sites, and one notification command complexity finding. Error reductions cover native notifications, exact task approval, plugin inspect/poll/send/attach, incoming Chat cancellation and persistence, webhook, voice, Vault reads, receipt persistence and the renderer's failure handling.

## Cloud verification

- After `git pull --rebase origin codex/refactor`, both `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. Route parity checked 618 routes and actions with zero errors. Transport, turn-one MCP, typecheck, main/preload and renderer builds, feature conformance, both ratchets and the 538-name playbook check passed.
- Node 24.22.3 and pnpm 10.33.2. An isolated frozen install built the workspace and desktop. The feature's no-emit source project passed.
- Both emitted and explicit `@difm/source` browser hosts passed a disposable loopback hand-check. It covered auth and invalid input, banner permission reporting, preference patching, unread counts, change events, click token and acknowledgement, bell and dashboard commands, scheduled local delivery, inbox-only fallback and exact schedule routing, and source CSS. The emitted host also connected, paired, ran a scheduled delivery and unpaired/disconnected a local fixture plugin without a real account or vendor call.
- Electron Builder 26.18.0 staged Linux x64 on Electron 43.8.13. The installed executable in Node mode resolved all five exports from emitted files in ASAR, with no feature sources or workspace symlinks. Staged SQLite pairing, relative renderer styles, and the bundled channel resource were present. A separate hand-check of the staged command catalog through the registry used the exact recipient/text review, verified zero sends on decline and one on approve, and looked up the receipt.
- No test suites, evals or journeys were run. The pinned Playwright Chromium download returned HTTP 403, so interactive renderer clicks, actual browser/OS permission grants, packaged GUI behaviors, and actual signed-in messaging and agent checks remain for the owner.

## Owner Mac UI and chat hand-check

Use a separate disposable desktop profile and a browser profile on a free loopback port other than 5176. Use a disposable bot or phone recipient and a fixture task or schedule. Repeat Chat prompts in full Chat and the docked assistant. Repeat the Settings and bell checks in Spanish. Never paste the channel credential or pairing code in Chat.

| UI or staged check | Exact Chat prompt |
| --- | --- |
| Open Settings → Messaging. Open setup help and verify it opens the vendor web link, then open the credential dialog. Exercise the reveal toggle, Cancel, a bad credential, and a private valid credential. Request a code, reissue it, try the old one and then send the current one from the disposable account. Unpair, pair again, and disconnect. | “Open Settings → Messaging and tell me which channels are connected and paired. Prepare a pairing code for my disposable Telegram channel without displaying the code in Chat. Tell me where I should copy it.” Then “Unpair the disposable Telegram recipient without deleting the credential.” Finally “Disconnect the disposable Telegram channel. Let me review before removing its credential.” |
| Send to the disposable recipient. Decline the first exact send, approve the second, read the receipt and confirm there is only one message. For an uncertain receipt, check that the assistant does not retry. | “Send exactly ‘DIFM disposable delivery check’ to the paired Telegram recipient. Show me the recipient and exact text for approval first. After the send, report the receipt. Do not retry an uncertain outcome.” |
| From the phone, start a disposable run, open the corresponding item in Work → Inbox, stop another run and check result/artifact links. Try a stray approval word, the exact current reply, a stale or duplicate reply, and both approve/deny across Phone and Tasks. Send a short voice note with the configured disposable transcription provider. | “Show the latest phone run in Work → Inbox and tell me whether it is waiting for an approval. Do not decide without asking me.” From the phone, “Use the disposable demo action on record Review-1 and wait for my approval. If I decline, do not retry.” |
| In Settings → Notifications, toggle the triggers, set overnight quiet hours, save, reload and clear the hours. Send a test, open the bell, mark one/all read and dismiss. Try a retryable failure, an uncertain delivery and a duplicate event. | “Open the notification bell. Set quiet hours from 10:00 PM to 7:00 AM and leave all triggers unchanged. Put a test notification titled ‘Bell check’ in the inbox, then mark that notification read.” |
| Grant browser permission as the owner. In the staged Mac app, open the OS notification pane, toggle Allow Notifications and compare banners versus inbox-only fallback. Click a native banner, a Task or Schedule result, and an individual watch post. Check focus, unread, dashboard priority, route and link target. | “Tell me whether desktop notifications are supported and open the system notification settings if they’re available. Open the most recent high-priority reminder from the dashboard. Then open the second post in the fixture watch notification.” |
| Deliver one local reminder and one scheduled reminder to the disposable channel. Re-pair or disconnect before a subsequent delivery and verify it is not redirected to the new recipient. Check that quiet hours and result subscriptions do not duplicate delivery. | “Make one desktop reminder for ‘Disposable local check’ and another reminder for ‘Disposable channel check’ routed only to my current paired Telegram recipient. Show me both exact routes before saving them.” |

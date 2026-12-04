# Chat-speed merge · December 3, 2026

Merged local `main` into `codex/chat-speed`, starting at `5d5d2cb7` and picking up the style changes through `97b08d1b` as the local branch advanced. The merge keeps native conversation bindings, DIFM’s Codex rollout store, Calendar recurrence, schedule deduplication and `notification.test`. Send-time page, open-item and selection context is included on both fresh and resumed turns. Calendar, the notification bell and Plugins use main’s Jini tokens, purple accents and layouts.

## 1. First-time user flows

`seed:demo` is absent. I started with a disposable browser profile on `http://localhost:5281`, created the records through the product, and used bundled Chromium through Playwright MCP. Both CLIs authenticated in the setup dialog. The PDF was a synthetic two-page agreement dropped into a new folder.

| Flow | Verified outcome |
| --- | --- |
| Ask about the open file and keep talking | Codex and Claude Code both named `Demo Agreement.pdf` in the Folders Viewer on page 1 and identified page 2 on the follow-up without a chat attachment. Startup traces matched the native session ID for each engine. Claude then identified Calendar and selected its Monday entry using the same session. Navigation from Calendar to Schedules kept the dock and conversation open. |
| Sign the agreement | Claude placed one empty required signature field below the printed signer line on page 2. I typed a demo signature, applied it, and confirmed the signed copy. Library contains both `Demo Agreement.pdf` and `Demo Agreement-signed.pdf`. |
| Set recurring reminders and find them | Created hourly Water break at `:15` and daily Daily review at 8 AM. The December 6–12 week showed seven all-day hourly markers and seven timed daily entries. The hourly entry exposed its cadence and a clear control. |
| Update a reminder without duplicating it | Submitting the same daily schedule again kept the list at two. Claude used the existing reminder and changed it to 9 AM after the inline approval. The Schedules list still had two rows. |
| Receive, read and follow a notification | Running Daily review posted a linked result. Claude sent a test with a Markdown link, opened the bell, read both messages, marked them read, closed the bell, and opened the linked completed run. I seeded one failed delivery in the disposable database to check retry. The visible retry approval led to inbox-only delivery on attempt four. |

| Real engine | PDF turn | Spawn to first stdout | First stdout to first text | Native session |
| --- | --- | ---: | ---: | --- |
| Codex CLI 0.172.0 | Open file | 0.544 s | 4.536 s | New |
| Codex CLI 0.172.0 | Page 2 follow-up | 0.622 s | 5.465 s | Same |
| Claude Code 2.1.336 | Open file | 3.372 s | 1.087 s | New |
| Claude Code 2.1.336 | Page 2 follow-up | 5.727 s | 1.392 s | Same |

Codex startup stayed in the subsecond range and the disposable DIFM profile contained its rollout. Claude’s two PDF startups were slower than the prior dock measurements of 1.599 s and 2.739 s. A later resumed turn on Schedules reached stdout in 2.912 s. [Chat-speed-3 measurements](./chat-speed-3-2026-12-03.md)

## 2. Jini gstack review

I followed the Jini UI/UX `gstack-design` review reference and inspected the running UI in light and dark at 1440×900 and 1024×700, with a 700×720 check of the dock’s Past chats panel. [Review reference](/Users/la/Programming/Jini/packages/agent-plugins/ui-ux-design/skills/gstack-design/references/review.md)

- **Good.** Calendar’s work heading, date controls and event panel use the shared tokens. The all-day markers and timed reminders have distinct positions and readable labels. The schedule editor displays its title, close control, form fields and primary save action in order.
- **Good.** The notification popover layers above the dock, with a purple unread dot, compact delivery status, readable multi-line body, intact inline link and visible close control. The row for a scheduled run opens its history.
- **Good.** Folders and PDF signing keep the document and current page in view. The signature and finish dialogs show close and cancel controls beside their respective actions. Plugins kept search, status and version aligned at both widths. I opened and closed the Action Items details sheet.
- **Good.** In the final light theme, the white cards and status chips, shaped Plugins tabs, and purple toolbar logo rendered together. Calendar still showed the updated 9 AM entries and the bell retained its grouped header and delivery statuses in Spanish.
- **Should-fix, resolved.** The dock’s Past chats dialog gained a visible close button with the existing translated label and restores focus to its opener.
- **Should-fix, upstream.** Jini 0.7.4’s runtime picker closes from its expanded trigger or Escape. Its popover has no dedicated localized close button, and the published `ChatPane` owns the runtime slot. The picker still needs that control exposed by Jini. [Runtime picker source](/Users/la/Programming/Jini/packages/chat/src/react/features/chat-pane/components/AgentRuntimePicker.tsx)

## 3. Tovu parity

Tovu validates send-time context and adds it even when resuming a native session. DIFM follows that behavior using its current workspace snapshot and native conversation binding. Tovu’s editor drops use its normal import path and plugin details use Jini’s inspector, matching the corresponding DIFM user flows. I found no equivalent Tovu PDF signing flow, recurring Calendar grid or desktop notification bell. [Tovu context](/Users/la/Programming/Tovu/apps/website/src/assistant/run-page-context.ts:135) · [Tovu resumed launch](/Users/la/Programming/Tovu/apps/website/src/server/inbound/assistant/agent-daemon-run-start.ts:370) · [Tovu file drops](/Users/la/Programming/Tovu/apps/admin/src/features/posts/hooks/post-editor-file-upload.ts:104) · [Tovu Plugins](/Users/la/Programming/Tovu/apps/admin/src/features/plugins/AgentPlugins.tsx:33)

## 4. AI parity

The dock used the open PDF and Calendar state without attachment or share prompts. It selected the Calendar entry, updated the schedule, and reported the installed Action Items plugin’s version and enabled state from Plugins. The notification registry now exposes inbox reads, mark-read, open-linked-item, show/hide and owner-approved retry in interactive app chats. Native signing or credential consent stays with the user. [Route and tool parity](./parity/route-tool-parity.json)

## 5. Close controls and tooltips

Verified visible controls on the dock, Past chats, notification inbox, Calendar selection, schedule editor, PDF signing dialogs and plugin details sheet. In Spanish, the Settings test button delivered `Notificación de prueba`, the bell’s tooltip read `Cerrar notificaciones`, and Past chats closed with `Ocultar conversaciones` and returned focus. The runtime picker follow-up is recorded above.

## Commands and cleanup

- `npm ci` ran because main’s lockfile adds the Inter, Geist and Geist Mono packages. The merge takes main’s lockfile as-is.
- The first gate run caught complexity errors and the browser compile caught a required approval summary. After fixing those, `npm run gates` exited 0. Route parity classified 572 routes and IPC actions with zero errors. The final renderer changes also passed targeted ESLint, renderer TypeScript, `npm run build:renderer`, and `npm run i18n:check`. Vite reported its large-chunk warning.
- I used `npm run dev` for the browser setup. After the approval-summary fix, I repeated its web TypeScript compile and started the same browser host entry point on 5281. Verification used the live app, with no automated suites or evals.
- The browser tab and host were closed, port 5281 was free, and the disposable profile, fixture, captures, logs and port-specific Vite cache were removed. All merge commits used the writable linked-worktree index on `codex/chat-speed`.

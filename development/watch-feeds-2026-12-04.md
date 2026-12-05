# Watches and alerts · Codex Cloud report

Continued `codex/watch-feeds` from unchecked WIP `2550374c` for [#4](https://github.com/AINSEP/DoItForMe/issues/4). The generic reader handles RSS, Atom, JSON Feed and feed discovery on public pages. Reddit’s RSS-first fallbacks live in the bundled playbook plugin. Feed checks run without an AI engine. They save a silent first scheduled baseline and enqueue titled, linked alerts only for new matching items. The first successful manual check can include the latest five matches by default.

Review fixes: use title-only native previews, suppress status-only alerts even when runs are recovered or fail to settle, and reuse the same watch across equivalent create requests. Fresh desktop notification preferences were already all on. They stay on by default and saved opt-outs are preserved. The permission command reports Electron support and `unknown` authorization where Electron has no OS API. The settings command opens the macOS app pane or Windows notifications. The user grants permission.

| Check | Result | Grade and evidence |
| --- | --- | --- |
| Sortable nav build and `npm run gates` | Pass | Exit 0 after rebuilding stale workspace outputs and repairing the incomplete install from the existing lockfile. No dependency changes. |
| Translation, route/tool parity, playbook fixtures, static coverage | Pass | Gates ran translation, parity (586 entries, 0 classification errors), and playbook (538 fixture names). `npm run evals -- --coverage` checked 31 registered sidebar entries without running evals. |
| Seeded browser-mode flows on port 5317 | Pass | B. Saved the exact r/codex RSS URL with Run now and saw it persist on failure. Edited cadence, severity and keywords, paused/resumed, retried and opened run history, then moved the watch to Trash and restored it paused with its history intact. All five flows reached their expected saved state. |
| Only new alerts, and links | Pass with controlled feed | A for the checked behavior. Real registry, scheduler, SQLite and outbox, with fixture RSS/JSON transport and a native toast stub. The manual run produced linked titles, the repeat was silent, the JSON fallback only added the unseen matching post, and the first cron run had no outbox row. |
| Live Reddit post titles | Blocked | Cloud egress rejected Reddit. The live browser-mode check logged unsuccessful reads and created zero watch alerts. This is not proof of live deliverability. |
| Codex CLI chat | Blocked | The owner’s prompt was submitted through the real in-app Codex CLI. It ended with “waiting for network (Connection failed: error sending request)” before any watch was created via chat. Typed command invocation and approval passed independently. |
| Banner settings | Pass with native port stub | B. Browser settings showed defaults on and a saved opt-out survived reload. The permission read and settings command worked against a native port stub. Actual macOS/Windows settings and banner display were not available in Linux Cloud. |

## Design and parity

Reviewed all eight WIP captures and live browser evidence using Jini’s UI/UX, interface, accessibility, Vercel and gstack review guidance. The Schedules sibling tab, existing dialog and history panel keep the page compact. Both themes preserved hierarchy and focus. The dialogs and history have visible close controls, row icons have translated labels/tooltips, and long inbox titles now wrap. B polish later: expose the next retry time directly instead of only in the cadence tooltip. The managed browser viewport was 1212×799. The 1024×700 and 1440×900 evidence comes from the WIP, not fresh renders. Tovu was not checked out in Cloud, so no Tovu parity claim.

The parity manifest connects the Watches tab to page context, CRUD/run commands and history. Notification controls have typed preferences, permission/settings and post navigation commands. The browser and OS permission grants remain user-only.

Screenshots: [before Schedules](watch-feeds-2026-12-03/before-schedules.png), [before Notifications](watch-feeds-2026-12-03/before-notifications.png), [WIP create dialog](watch-feeds-2026-12-03/after-watch-dialog-light-1440.png), [WIP edit dialog](watch-feeds-2026-12-03/after-edit-dark-1024.png), [Cloud retry with history](watch-feeds-2026-12-03/cloud-retry-light.jpg), [Cloud dark watch list](watch-feeds-2026-12-03/cloud-watches-dark.jpg), [Cloud dark notification defaults](watch-feeds-2026-12-03/cloud-notifications-dark.jpg), [Cloud Codex connection failure](watch-feeds-2026-12-03/cloud-codex-network.jpg).

No automated test suites, eval cases or journeys ran. The browser host and throwaway profile were isolated from the owner’s data.

# Dashboard data · December 4, 2026

`codex/dashboard-data` starts from local `main` at `2ea20c54`. The Dashboard is a pinned sidebar page above Chat. It uses existing DIFM cards and links, with English and Spanish labels. Chat is the startup route.

## Data and commands

- Notification severity persists with the event. The SQLite migration backfills existing events to `normal`. Failed, limited, or interrupted schedule runs and approval-related notices use `high`. Task completions and test notifications use `low`. A schedule set to `critical` retains that severity even on failure. Schedules can set severity in the editor and via `schedule.create` or `schedule.update`. An update that omits severity preserves the saved value. Credential requests use the existing private chat surfaces. This branch has no separate security or secret producer in the bell.
- `dashboard.get` returns full counts, up to five records per section by default, exact IDs, and deep links. Pass `limit` from 1 to 20. Critical unread alerts precede high alerts. Within a severity, newest items come first. Due dates and today's calendar use the workspace time zone. Schedule errors cover the preceding 24 hours. Signing includes live, unsigned PDF drafts with fields, and the inbox includes tasks waiting on the user and active paired-phone reviews.
- `dashboard.open` opens the page. The dock receives the rendered summary at send time and via `get_page_context`. It can open linked records using their destination commands or `dashboard.openSigning` for an unfinished PDF draft. `notification.read` takes an ID for one alert or no ID for all desktop alerts. `task.update` can complete a To-do or change its due date. `actionItems.decide` handles approval or dismissal using the existing confirmation policy. Pending chat cards link to their original conversation and require the operator's response.
- The page subscribes to existing change events from all its sources. It rechecks temporal sections once a minute while mounted. Calendar reuses its existing provider, range handling and cache. Sections show separate empty messages and the calendar reports a refresh failure while retaining available data.

## Tovu parity and design review

Tovu pins its Overview above grouped navigation in `/Users/la/Programming/Tovu/apps/admin/src/panels.tsx`. Its host binds dashboard data and destination links in `apps/admin/src/features/dashboard/index.ts` and re-reads live state through `apps/admin/src/features/dashboard/hooks/use-dashboard.hooks.ts`. DIFM follows that arrangement using its own workspace services and existing cards. The published Jini Dashboard screen that Tovu wraps is the CMS overview of posts, comments, media, and themes. DIFM renders the requested task and notification sections with its existing page components.

Reviewed the Dashboard, Schedule editor severity field, and Calendar linked details with Jini's UI/UX and gstack design review, including the accessibility and Vercel checks. The first pass found row links were hard to distinguish and the 1024-wide layout changed column count between light and dark. The final pass confirmed underlined links, a stable single column at 1024, balanced two-column bounds at 1440, and a readable critical label in both themes. Calendar opens the selected event with its existing clear-selection X. The schedule editor uses the existing titled dialog, translated close control and primary save action. The Dashboard uses text links and the collapsed sidebar uses the existing translated navigation label and tooltip. [Vercel Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md), [Remix Icon dashboard-line](https://raw.githubusercontent.com/Remix-Design/RemixIcon/master/icons/System/dashboard-line.svg)

## Verification

Real Codex CLI identified the critical reminder from the dock's Dashboard context. It completed the overdue West Basin confirm-entry To-do. App state showed `done` and the Dashboard overdue count fell from 11 to 10. Codex also opened the signing draft, returned to the Dashboard, and marked only the critical notification read.

The browser flows, pass/fail table, and screenshots are in [the December 3 verification report](dashboard-data-2026-12-03.md). The isolated seed uses the existing fake Calendar provider, so the Calendar checks used fictional events.

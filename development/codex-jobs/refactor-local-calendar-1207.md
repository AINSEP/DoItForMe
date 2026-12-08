# Job: in-app Calendar events + Google sync, 2026-12-07 (codex/refactor)

Start this only after the owner-fixes job (`refactor-owner-fixes-1207.md`) has pushed. Pull
first; it touches the same calendar code.

Rules: AGENTS.md plus `development/codex-jobs/wave2-cloud-overrides.md`. Never edit Jini;
put any needed Jini change in the report. Iron rule: every new control needs a registry
command with parity entries in `development/parity/route-tool-parity.json`. Gates:
`pnpm run gates` and `pnpm run guards:fixtures` with `DIFM_GUARD_BASE=bc7baabc`. Do NOT run
test suites, evals or journeys (writing them is fine). Do not ask for extra network access.
Never use the OS keychain or safeStorage.

## Owner's words
"It should save it here. There should be a calendar and a Google Calendar agent plugin. It
just adds to my calendar and syncs to Google's... whenever we have access to Google."

## What's wrong today (live test, Dec 7)
Asked "Add dentist appointment to my calendar tomorrow at 3pm" with no Google connected:
- The AI found `calendar.create` and got the date right, then said "Google Calendar isn't
  connected. Nothing was saved."
- `calendar.create` (apps/desktop/src/features/calendar/main/index.ts) writes only to Google.
  The in-app Calendar shows tasks and schedules but has no events of its own.
- A "List External Mcp Tools" call failed with `HTTP 404 UNKNOWN_TOOL: There is no tool
  named "[redacted]"`. Find out why and fix it.
- The AI never offered to connect Google.

## 1. Local events in core
- Add a local calendar event store (DB migration + feature slice under
  `apps/desktop/src/features/calendar/`). Fields: title, start, end, all-day, time zone,
  location, notes, and recurrence if cheap. Add sync fields: provider, remote id, etag,
  last synced, and pending change (create/update/delete).
- `calendar.create`, `calendar.update` and `calendar.delete` always write locally first and
  succeed without Google. Creating a local event is `local-reversible` (no approval card).
- The Calendar page shows local events next to tasks and schedules, with the same
  create/edit/delete UI (side panel, not modal, per todos).
- Undo/Trash for deleted events, as with other entities.

## 2. Google sync as the agent plugin
- Vendor code stays in `plugins/agent/google-calendar`; core only knows a generic
  calendar-sync provider interface.
- When Google is connected: push pending local changes, pull remote changes (incremental
  sync token), and handle conflicts as last-writer-wins by `updated`, logging the loser to
  Activity. Sync on change, on app start, and every ~5 min while open.
- When it's not connected, events stay local and are marked "not synced". Connecting later
  pushes them up. Ask once whether to upload existing local events.
- Keep the plugin's approval rule for writes to Google only if the owner's settings say so.
  The default should be: approved once at connect time ("sync my calendar"), not a card per
  event. Write the choice in the report.

## 3. Connecting Google is too hard
- Today the user needs their own Google Cloud project, a Desktop OAuth client, and the ID and
  secret pasted into two credential cards. Owner: "How do I even actually sync my calendar?"
- Owner (decided): a regular user can't set up an OAuth client or an MCP sign-in. Connecting
  must be one "Sign in with Google" button: browser consent, done.
- Build that: DIFM ships its own Desktop OAuth client ID (config, not hard-coded secrets in
  git; Desktop clients use PKCE plus a loopback redirect, so the "secret" isn't
  confidential). Use the narrowest scope that does the job (`calendar.events`, not full
  `calendar`). Store tokens the way other DIFM secrets are stored (never keychain or
  safeStorage).
- The owner will create the Google Cloud project and client. In the report, write the exact
  steps for the owner: project, consent screen, test users, the Google verification needed
  for a sensitive scope before public release, and its limits until then (100 test users,
  "unverified app" screen). Make the client ID come from config so it can be filled later.
- Keep bring-your-own client as an "Advanced" option only.
- A "Connect Google Calendar" registry command lets the AI open the sign-in for the user.
- When an event is created while not connected, the AI says it saved it here and offers to
  connect Google to sync.

## 4. Chrome fallback (AINSEP)
- Owner: "why isn't it using AINSEP and Chrome?" When Google isn't connected and the user
  explicitly wants it in Google Calendar, the AI may offer to add it through the user's
  Chrome via the AINSEP browser tools (calendar.google.com, the user's own sign-in).
- Make this an offered option in the plugin skill (`find-a-meeting-time` SKILL.md), never
  automatic, and never the default once OAuth sync is connected.

## 5. Evals (write, don't run)
Add plain-phrasing scenarios from non-Calendar pages:
- not connected: "add dentist to my calendar tomorrow at 3pm" saves locally and offers
  to connect;
- connected (fake fixture): it saves locally and pushes to Google;
- edit and delete of a synced event;
- a remote change pulled in.

## Report
`development/refactor-local-calendar-report-2026-12-07.md`: what you ran, the results, the
connect-flow recommendation, and anything unverified (real Google sign-in needs the owner).

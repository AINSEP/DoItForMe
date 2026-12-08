# Job: owner-reported fixes, 2026-12-07 (codex/refactor)

The owner used the refactor desktop app today. Fix what they hit, plus open stickies bugs.
Rules: AGENTS.md plus `development/codex-jobs/wave2-cloud-overrides.md`. Never edit Jini;
if a fix needs Jini, write the request in the report. Iron rule: every control you touch must
still be doable by the in-app AI through a registry command with parity entries. Gates:
`pnpm run gates` and `pnpm run guards:fixtures` with `DIFM_GUARD_BASE=bc7baabc`. Do NOT run
test suites, evals or journeys (writing them is fine). Do not ask for extra network access.

## 1. Chat header: "new chat" icon and close X
- The new-chat button is a plain square icon that doesn't read as "new chat", and it sits
  right next to the close X, so it's easy to hit the wrong one.
- Fix: use a clear new-chat icon (a speech bubble with +, or pencil-on-square as Jini/Tovu
  use; check Jini's icon set first) with a translated tooltip and aria-label. Put clear space
  between it and the X, or group the X apart from the other actions.
- Same area (stickies hand-check 2026-12-06): at 1160px wide the chat-history close button
  blocks clicks on New chat. Fix it.
- Follow the Jini UI/UX skill and Jini CSS variables; no hard-coded colors.

## 2. "Add this to my calendar" did nothing
- The owner asked chat to add an event to their calendar and meant the in-app Calendar. It
  wouldn't do it, and trying Google Calendar failed too.
- The desktop log shows no calendar error, so the AI likely couldn't find or pick the
  command.
- Find out why. Check how calendar commands (`calendar.create` etc.) are exposed to chat:
  the tool catalog and gating after the Jini 0.7.8 upgrade (desktop-chat-main
  `catalogFor`), the command descriptions and keywords, and whether creating needs the
  Calendar page open or a connected Google account.
- If no Google account is connected, the AI must say so and offer to connect it or to use a
  local event (if one exists), never just fail silently.
- Fix the root cause.
- Add eval scenarios to `evals/scenarios/calendar.json`, or a new file, using plain
  phrasings from a page other than Calendar:
  - "add dentist to my calendar tomorrow at 3pm";
  - "put lunch with Sam on Friday";
  - "schedule a call next Monday 10–11".
  Cover both connected and not-connected states. Write them; do not run them.

## 3. `ipc.difm.audio.request` INTERNAL_ERROR
- Seen twice today in the desktop app, both times near closing the window (DispatchedFailure
  from `composition/diagnostics/dispatcher.js`).
- Find out what calls it and why it fails.
- If it's an in-flight request during shutdown, cancel it quietly on close. If it's a real
  bug, fix it.

## 4. Stickies leftovers (hand-check 2026-12-06)
- The Library still shows "No files found" under matching stickies results.
- The Library tool's "Found no results" summary ignores `stickies` results.

## Done means
- Each item is fixed, or explained with a reason.
- Both gates pass.
- A browser-mode hand-check on a throwaway port and data dir, using the installed Chromium,
  without asking for network access. Show a screenshot of the new chat header at normal
  width and at 1160px. If you can't run the browser, say so and list the check for the
  owner's Mac.
- Write the report to `development/refactor-owner-fixes-report-2026-12-07.md`, including the
  chat prompts the owner should try on the Mac.
- Run `git pull --rebase`, then push fast-forward only to origin `codex/refactor`.

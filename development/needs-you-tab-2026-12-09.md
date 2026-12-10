# Inbox removed, "Needs you" tab on All Tasks (2026-12-09)

Owner update relayed by team-lead: remove the Inbox page, keep what it did as a "Needs you" tab on Tasks, put the Tasks group first, rename to "Scheduled Jobs", add a Memory example.

## What changed
- `work-inbox` panel removed. `task.open {inbox:true}` and every Inbox link now go to `#/tasks?view=needs-you` (tab on All Tasks with the tab note, ActionRunModes and the phone queues). Phone runs: `#/tasks?view=needs-you&phoneRun=<id>`.
- Old `#/work-inbox…` links still work: App.tsx route alias, `readTaskLocation`, workspace-context and route-address keep it as a legacy alias.
- `get_page_context` reports `workspace.taskView: 'needs-you'`; `tasks.list {inbox:true}` is unchanged.
- Nav: Tasks group (All Tasks, Stickies) first, then Work. "Scheduled Jobs" label. Dashboard heading "Needs you".
- Examples: landlord item moved to Tasks; Memory example "Remember that I prefer short emails signed 'Sam'" then "Draft a thank-you email to my plumber". es strings added.
- Parity: route list and json keys renamed from `/work-inbox…` to `/tasks?view=needs-you…`; `examples.list` added. Playbook: work-inbox.json folded into tasks.json.
- Evals/journeys (not evals/lib): scenario routes/checks moved to the tab; 6 nav-matrix "in Inbox" item cases dropped (they duplicated the "in All Tasks" cases); the Inbox journey steps moved into the Tasks journey.
- New behavior test (behavior-g): task.open inbox → hash, taskView and the selected tab.

## Ran
- Targeted node tests: examples-content, examples.test, nav-model, route-addresses (42/42); evals scenarios + route-slugs (6/6).
- `pnpm run parity`: 719 routes, 0 errors. Playbook fixture check passed. i18n guard: 84 findings in scope (unchanged).
- oxlint on changed files: only findings that already exist on HEAD (App 52 lines, rendererRoutes complexity, behavior-f/journeys long functions, two unused imports).
- Behavior tests not run locally (CI only).

## Finished by the follow-up builder
- `evals/lib/demo/cloud-engine.mjs` uses `task.open {inbox:true}`; the demo-script inbox prompt says "Open the Needs you tab on Tasks".
- `navigation.open {page:'needs-you'|'inbox'|'work inbox'}` opens the tab through `task.open` (like Stickies). `task.open` example `{inbox:true}` lives in command-examples.ts; parity lists navigation.open on `/tasks?view=needs-you`.
- Old `difm://work-inbox?phoneRun=` links from phones still parse.
- Remaining "Work → Inbox" copy (phone review message, draft-saved note, phone.list and dashboard.open descriptions, README, Telegram/WhatsApp setup skills) now says Tasks → Needs you.
- Memory page description is a plain summary: Say "Remember …" in any chat. Once you accept it here, every chat uses it.

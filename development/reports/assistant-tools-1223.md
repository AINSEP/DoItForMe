# Assistant tools batch (2026-12-23)

Branch `feat/assistant-tools-1223`, draft pull request #314. It started from `feat/event-links-1222`; #306 merged during the work and `origin/main` was then merged in. No rebase or force-push.

## Part 1: free OpenCode models get the app's tools
- Free `opencode/*` models (the ID carries `free`) run in Jini's isolated configuration (`openCodeIsolatedProviders: { opencode: {} }`): native tools denied, the app's tool bridge allowed, no CLI session resume (history is sent in the prompt).
- Chat, schedules, phone, messaging and the eval host follow the same rule, now decided by engine and model together.
- A managed OpenCode configuration gives a plain message naming it. It is detected once at startup through Jini's own check.
- Other OpenCode providers behave as before. The picker labels them "no app tools" and the assistant is told to say so.
- Checked end to end with a synthetic OpenCode CLI (`development/tool-coverage/behavior-opencode.test.mjs`): tools listed, a delete goes through its approval card, only the `opencode` provider is enabled.

### Waiting before the first text
- Free models no longer pass the credential-directive scan that other unbridged engines get.
- Nothing else avoidable was found in app code. Inside Jini, each isolated run gets an empty home, so `opencode models` (the launch model check) cannot use a cache; OpenCode may also redo first-run setup there. Not measured: it needs the real CLI.

## Part 2: missing commands
- All 25 baseline entries were already classified with commands in the parity file (or, for `action-modes:request/browser`, the route no longer exists). No command was added; the baseline is now empty.
- Correction found while checking: `action.settings` refuses `runtime`, `install` and `remove` from the assistant. These are now recorded as human decisions.

## Part 3: scheduled and phone runs
- Command groups (calendar, mail, web reading, weather and home control, schedules) are available in both, as in chat.
- Missing guidance fixed for scheduled, messaging and phone runs: current time and calendar use; source reader for scheduled and messaging runs.
- `behavior-runs.test.mjs` checks each run type. It detects a lost group through a read command in it (checked by breaking calendar for schedules). Write commands stop at argument checking.
- Unapproved outside writes are still refused.

## Left for the owner (OWNER-DECIDE, kept as they are)
1. The engine's own web search is off in scheduled and phone runs and on in chat. They have `web.fetch` and the search plugin's tools.
2. From chat, action mode settings are limited to the browser-tab mode; computer runtime install, removal and status stay with the person.
3. Scheduled runs get the schedule commands but no scheduling guidance. This looks deliberate (a job creating jobs) and was not changed.

## Results
Run in the cloud container after merging `origin/main`, with Node 24 and the guard base at `origin/main`. All exited 0.

| Command | Result | Time |
| --- | --- | --- |
| `pnpm run gates` | passed | 244 s |
| `pnpm run guards` | passed | 41 s |
| `pnpm run guards:fixtures` | passed | 3 s |
| `pnpm run features:check` | passed | 2 s |
| `pnpm test` | 1395 passed, 0 failed (three groups: 147, 636, 612) | 191 s |
| `pnpm run tool-coverage` | 646 cataloged, 525 executable, all covered, 0 failures | 863 s |

One test from the base branch failed midway (`the assistant sees the open page without text from an event link`); it also failed without this work, and a later base commit fixed it.

## Not checked, and only a real run can prove
- That free OpenCode models answer in an isolated home with no sign-in, and that the launch model check passes there.
- That the real OpenCode CLI honors the deny-all permission and waits long enough for an approval card (its MCP tool timeout is not set by the app).
- Time to first text with a real engine. No real model was run.
- macOS and Windows managed configuration locations.
- The private lessons tracker is not reachable from the cloud, so nothing was recorded there.
- A 5 Whys entry for the fixes is only the `Root:` lines in the commits.

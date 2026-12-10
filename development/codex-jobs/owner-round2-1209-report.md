# Owner round 2: report (2026-12-09)

Branch `opus/ai-commands-wip` in the DoItForMe-playground worktree. Commits are local only; nothing is pushed.
Before starting, I confirmed the previous builder had stopped: `git status --short | md5` stayed the same 60 s apart.

## Commits
- `aa806c47` finishes the previous builder's work:
  - The Inbox page becomes a **Needs you** tab on All Tasks (`#/tasks?view=needs-you`) with the run modes and phone queues. Old `#/work-inbox` and `difm://work-inbox` links still open it.
  - The AI opens the tab with `task.open {"inbox":true}` (authored example in command-examples.ts) or `navigation.open {page:"needs-you"|"inbox"}`, which forwards to task.open the same way Stickies does.
  - Parity, playbook, coverage doc, evals, journeys and the demo cloud engine moved to the new route.
  - Nav: the Tasks group comes before Work. "Scheduled Jobs" is used throughout (with Spanish).
  - New examples. The Memory page now has a plain description: Say "Remember …" in any chat. Once you accept it here, every chat uses it.
  - Leftover "Work → Inbox" copy now says Tasks → Needs you.
- `5dc7fdfa` fixes a bug found in the chat check: "Show me what needs me" gave a text summary and never opened the tab.
  - Root: the turn-policy triage guidance named only the dashboard.get, actionItems.pending and schedule.history reads (`desktop-agent-turn-policy.ts:87`).
  - Layer: app.
- `a089d4ba` fixes a bug found in the chat check: the "yahoo.com at noon tomorrow" example failed with DIFM_INPUT.
  - Root: the `scheduleInput` refinement allowed `once` only for reminders, while both the schedule.create description and the scheduler support one-time prompt runs.
  - Layer: app.
  - Fix: run-prompt jobs may now use `once` (watches and chat retention still repeat). The editor offers Once for "Run a prompt" and labels the field "Run at (local time)".
  - The remaining "Work → Schedules" copy now says Scheduled Jobs.
  - A regression test was added to `regressions/reminders.mts`.

## Checks (light, Mac)
- Oxlint on changed files: no new findings. Leftovers that already exist at HEAD: cloud-engine `turn` complexity, behavior-f/g long tests, parity script complexity, unused `fastApiId` and `PhoneReviewRequest`.
- tsrs on contracts, scheduler, features/tasks, features/chat, features/admin and desktop main/renderer: no errors apart from the TS2882 CSS-import noise.
- guard-errors (`scanErrorSource`): 0 new findings. The 2 hits in App.tsx and behavior-g predate this work.
- i18n guard (base 7f6029da): 84 findings, all present before.
- Parity: 719 routes, 0 classification errors.
- Playbook fixtures: pass.
- Targeted tests:
  - desktop examples, examples-content, nav-model, route-addresses and calendar-time: pass.
  - evals scenarios, route-slugs and stress-area-scenarios: pass.
  - reminders regression: 4/4 pass.
- The renderer test hook (`register-test-renderer.mjs`) fails to load the commonjs js-tokens package when run with `--import`. Plain `tsx --test` works. This is not fixed here.
- I could not regenerate `ai-tool-coverage.md`: `generate-ai-tool-coverage.mts` imports a `names` export that aliases.ts no longer has. I edited the stale rows by hand.

## Chat check (port 5201, throwaway data dir, bundled Chromium, Codex 6.2 Sol)
Screenshots are in `development/handchecks/owner-round2-1209/`. `before-*.png` are round-1 screenshots copied from owner-ui-1209b.

Run 1 is in `run1/`. Two harness problems spoiled it: the setup dialog blocked clicks, and the first prompt was lost.

Run 2 (top level):
- Clicking the Needs you tab works (`03`). `#/work-inbox` selects the tab.
- Nav order: Tasks before Work.
- "Show me what needs me" opened `#/tasks?view=needs-you` (`11`) after the 5dc7fdfa fix.
- The "open Action Items" prompt worked.
- Yahoo failed (DIFM_INPUT), which led to a089d4ba.
- Run 2 started with the load at 25.8. I didn't gate on it; that was my mistake. Every later run was gated on a load under 10.

Re-check (`recheck/`):
- Yahoo: a "Save schedule" card was approved, giving a one-time job for Dec 10 at 12:00, and Scheduled Jobs opened (`20`, `21`).
- "Remember…": a memory candidate was proposed and accepted on the Candidates tab (`23`, `24`).
- Landlord: in a new chat, the AI ran memory.search and wrote a short email signed "Sam" (`25`).
- I added the topic (the faucet at 100 Example St) to the landlord prompt. With the bare prompt in run 2, the AI asked for the topic and said it would sign "Sam".

## Owner questions
1. I read "Memory summary" as a plain page description. Do you want a list summary of saved memories instead?
2. "Remember …" proposes a candidate that you accept on Memory → Candidates. Should explicit "Remember" requests save straight away?
3. Should a one-time prompt job also be offered from the "New schedule" button by default? It is now allowed, but the editor still defaults to the daily "timed" cadence.

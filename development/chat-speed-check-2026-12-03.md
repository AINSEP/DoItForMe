# Chat-speed independent check (Sonnet, high effort), 2026-12-03

Branch `codex/chat-speed` (6d128792 + 1085c073) in this worktree. Real engines, browser mode on port 5281, throwaway data dir under /tmp, Playwright bundled Chromium in an isolated context. Timings come from the app's own `DIFM_CODEX_STARTUP_TIMING` log (`[difm:*-startup]` lines in the dev server output). Session ids were cross-checked against the engines' own session files where available. Load average on the Mac was 12-16 during the run, so absolute times are inflated.

## Session reuse and timings (one conversation per engine, 3 real messages)

Times are ms from the host receiving the turn. `spawn->stdout` is process spawn to first engine stdout. `first text` is the first text delta. `total` is run end.

| Engine | Where | Turn | Session id | Resumed | spawn->stdout | first text | total | Remembered 42 |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | --- |
| Codex 6.2 Sol | main chat | 1 | 01a23fa1-...-9ede-093a9d89027c | no (new) | 49636 | n/a | 63888 | n/a |
| Codex | main chat | 2 | same | yes | 58332 | n/a | 62924 | yes |
| Codex | main chat | 3 | same | yes | 51841 | n/a | 66121 | n/a (task list empty, correct) |
| Claude Code Opus 5.5 | main chat | 1 | 0114bc9a-...-d3f087c41871 | no (new) | 1105 | 8632 | 9153 | n/a |
| Claude Code | main chat | 2 | same | yes | 1740 | 3165 | 3843 | yes |
| Claude Code | main chat | 3 | same | yes | 2044 | 4419 | 4919 | n/a (task list empty, correct) |
| Antigravity | main chat | 1 | 786246f4-...-9f3d-... (agy init frame) | no (new) | 3042 | 12682 | 13416 | n/a |
| Antigravity | main chat | 2 | same | yes | 4142 | 18464 | 19254 | yes |
| Antigravity | main chat | 3 | same | yes | 10216 | 21400 | 22805 | n/a (agy has no DIFM tools, see below) |
| Claude Code | side panel (dock, Calendar page) | 1 | 4f40710f-...-5ede-... | no (new) | 5597 | 13480 | 14393 | n/a |
| Claude Code | dock | 2 | same | yes | 5007 | 7255 | 8622 | yes |
| Claude Code | dock | 3 | same | yes | 2526 | 6011 | 6812 | n/a |
| Claude Code | dock, after navigating to Schedules | 4 | ec3a6ba9-... (different) | no (fresh, history re-sent) | 1789 | 3359 | 4388 | yes, from history |

Independent evidence (not the UI, not the builder's report):
- Codex rollout file `~/.codex/sessions/2026/12/03/rollout-...01a23fa1-....jsonl` holds all three turns in one thread. Turn 1's user input was 13,153 chars (full system overlay). Turn 2's was 2,106 chars ("Current turn context" plus the new message), so history was not re-sent.
- Claude session file `~/.claude/projects/-private-tmp-difm-check-C9ZB-chat-work/0114bc9a-....jsonl` has three user records in one session. Turns 2 and 3 are about 190 chars each (message plus workspace JSON), not a replayed transcript.
- Antigravity: the same conversation id was reported on all three turns from agy's `init` frame. Turn 2 recalled 42. I did not locate agy's own conversation store, so this relies on the app log plus the model's answer.

## Verdict on the claim "no more 43-82 s startup per turn"

- Claude Code and Antigravity: resume works, and follow-up turns are clearly cheaper (Claude 9.2 s -> 3.8/4.9 s total).
- Codex: resume works (same thread, only new input sent), but spawn to first stdout stayed at 50-58 s on every turn including resumed ones. The time is inside the Codex CLI after spawn (first child stderr at about 50 s). The app-side phases (executor entry, model resolve, home staging, spawn) are all under 0.35 s. So the Codex startup cost the owner reported is NOT fixed by this branch. Under normal machine load it may be lower, but I could not get a baseline: copying Codex credentials into a scratch home to run bare `codex exec` was blocked by the auto-mode classifier, so I did not compare against bare Codex or against the base commit. This needs an owner decision (a persistent Codex app-server, as the builder's own report suggests, is the real fix).
- Antigravity: Jini deliberately does not enable resume for agy (comment in `@jini-ai/agent-runtime` defs/antigravity: `-c` activates agy's internal agentic loop and can re-emit cached tool responses). This branch overrides that app-side (`plugins/agent/antigravity/native-session.mts`, `--conversation <id>`). It worked for the simple recall test here, but the risk Jini describes (loop re-emitting a cached response after a tool-call turn) was not exercised. Flag for the owner.

## Code review of 6d128792 and 1085c073

Good:
- Session id is stored per conversation and gated tightly: the latest run row must be saved, `sessionReady`, same engine, same session key, and the last assistant message must be the one that run produced (`chat-runs.ts` `bindSessions.read`). Session ids must be UUIDs (`nativeSessionId`), so junk ids never reach a CLI argument.
- Session key = engine, model, reasoning, workspace page/section/record/task type/viewer, active view and office ids. Engine or model change starts fresh (by key). Confirmed live: navigating Calendar -> Schedules in the dock started a fresh Claude session and re-sent history.
- Resumed turns send only the new message plus context; non-Claude engines get the per-turn context in the prompt instead of the system prompt (`refreshInPrompt`), Claude keeps the system overlay.
- Retry path (`canRetryResume`): only when resume was requested, the engine reported a different/no session, status failed, not forced, not aborted, no tool/text/a2ui activity, no registry command started, and empty reply content. The first attempt is abandoned (`sessionReady=0`, nothing saved), so no double-run of tools and no duplicated saved reply. Second failure throws. Cancel: `signal.aborted` blocks retry; forced settle saves with no session id. I did not exercise cancel or a rejected resume live (no safe way to force a rejected resume on a real engine), so these two are code-reviewed only.
- No cheats found: no special cases for the measurement script, no fake engines in the real path, no lint/typecheck/tsconfig/package.json changes in the two commits. The `resumed` flag in the timing log is computed from the real returned session id vs the requested one, and my file-level checks agree with it.
- Iron rule: `notification.test` is a registry command (`registerAction`, AI-callable, keywords added to `mcp.ts`), with a renderer command id and three parity entries in `route-tool-parity.json`. `schedule.create` now de-duplicates through the registry (`equivalent.ts`) and shows the existing id in approval details.

Concerns (not blocking):
- Session reuse is lost on any page navigation, because the workspace page is in the key. In the dock this means resume only helps while the user stays on one page. Intended by "workspace changes", but worth knowing.
- Calendar no longer shows any recurring schedule (daily/weekly too), not just hourly. Only one-time reminders appear (`sources.ts`). Hourly flooding is gone, but a weekly schedule disappearing from the Calendar is a behaviour change; schedule.overview and the Schedules page still list them.
- Agy has no DIFM tool bridge (pre-existing); "List my tasks" on agy answered that no task tools exist. Not caused by this branch.

## Part 3 spot checks (Claude Code, real chat, throwaway profile)

- Hourly schedule via chat: approval card shown, saved, Schedules page lists one "Drink water reminder, Hourly at minute 0". Calendar week view shows 0 entries for it (no flood).
- Duplicate request: assistant called `schedule.create` again; the approval card's details carried the existing schedule id; the reply said it updated rather than created. Schedules page still shows 1-1 of 1.
- "Send me a test notification now" via chat: `notification.test` ran without an approval card, the bell showed badge 1 with "Test notification / This is what a notification looks like. ... Available in the notification inbox".

## Bugs found

1. FIXED: `apps/desktop/scripts/bundle-agent-plugins.ts` writes `engine-adapters/` inside the bundled agent-plugins directory, and `bundled-catalog.ts` treated it as a plugin, logging `[difm] Could not seed bundled agent plugin engine-adapters.` on every start. `bundled-catalog.ts` now skips `engine-adapters` like `skill-sources`. Gates pass with the fix. I did not restart the app afterwards to see the warning disappear.
2. Observed, not reproduced: while I was driving the shared Playwright browser, a New schedule dialog opened by itself on the Schedules page, and another tab on port 5176 appeared in that browser (not mine; I did not touch it). Probably other agents sharing the browser, so I moved to an isolated browser context. Not attributed to this branch.

## Gates

`npm run gates` (parity, i18n:check, eslint, tsc x5, build) exit 0, 5m24s, run once after the fix.

## Not run

Cancel mid-turn, rejected-resume retry on a live engine, engine switch inside one conversation (covered by the key in code and the page-change test), bare-Codex baseline, anything signed in with the owner's accounts.

## Verdict: FIX-FIRST

Resume itself is correct and verified for all three engines, and the other parts of 1085c073 work. But the headline goal (no more 43-82 s per turn) is not met for Codex: 50-58 s to first stdout on every turn, resumed or not, inside the Codex CLI. Decide whether to merge anyway as a Claude/agy win and open a separate Codex app-server job, and decide on the agy resume override risk and the Calendar recurring-schedule removal. No code blockers otherwise.

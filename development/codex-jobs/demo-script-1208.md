# DIFM demo script scenarios (write only), 2026-12-08

Read `AGENTS.md`, `development/demo-audit-2026-12-08.md` (all of it, especially §3, §4 and §5 job 1), `evals/run.mjs`, `evals/lib/**`, and the existing `evals/scenarios/calendar-plain-chat.json` and `demo-*.json` for the format.

**Base:** `codex/refactor` at 4d1e4212 or later. **Branch:** push to `codex/rf-demo-script` only.

**Write only:**
- `evals/scenarios/demo-script-*.json` (5–7 new files, about 25–30 cases);
- `development/demo-script-coverage-2026-12-08.md`.

Don't edit the runner, fixtures, existing scenarios, product code, parity files or Jini.

**Cases:** the audit's §5 job 1 spec, covering all 13 flows from §3. Each of the top 15 risks in §4 gets at least one case that would catch it, starting with risk 1 (the local Calendar saves at the wrong time, or not at all). Use the exact demo prompts from §3. Each case:
- uses two similar fixture records, a fixed clock and a fixed time zone;
- has main/dock pairs for the core flows;
- has accept, decline and cancel paths where they apply;
- asserts the visible route, the selected entity, domain rows or bytes, and `command_operations` (command, actor, risk, state, scope, turn, count) at each checkpoint;
- never passes or fails on the AI's wording.

Calendar cases must assert the stored start and end times after a move.

A known bug gets `knownRed` metadata that links its todo. Record fixture additions you need in the report instead of making them.

**Evidence:** validate the JSON and the registered command IDs by static inspection. `pnpm run gates` and `pnpm run guards:fixtures` must be green. **Never run** the cases, evals, journeys, Vitest or Playwright. In the report, map each case to its flow and risk, and list the fixtures still needed.

**Rules:** no Jini edits, no OpenCode, no keychain or safeStorage, never port 5176. If Codex credits run low, push what is green and say where you stopped.

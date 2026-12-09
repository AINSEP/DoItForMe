# More AI stress tests (branch codex/stress-evals-more)

Start from `codex/stress-evals-more`, cut from `codex/refactor` at `46a6e022`.

**Why (owner, Dec 8):** "we should also have more stress tests." Today's demo runs passed only 3 of 30 (Codex) and 2 of 22 (Sonnet). The AI kept calling navigation.open with wrong shapes, and no test caught that until the demo. There are 35 stress cases and 30 demo cases; add cases that expose the next bugs before the owner does.

**Write these as data in `evals/scenarios/`,** using the existing case format, fixtures and outcome checks. Every case checks the real app state (SQL, URL, files), not just tool names. Keep tool-path checks lenient where several tools are valid, as with the files fix in demo-fixes.

1. **`nav-matrix` suite: every routed page × every record type, opened from chat, on main and in the dock.**
   - Use natural phrasing ("open my Q3 deck", "show the Bills folder", "take me to stickies").
   - Score each case on: the final URL or selection, the number of invalid calls before success (the target is 0, report the actual number), and time.
   - Cover back/forward, tabs, the dock and deep links (old UUID URLs).
2. **`first-call` suite: for the 40 most-used commands, one natural prompt each.** Record whether the engine's FIRST invoke was valid. Output a per-command table, so schema and description problems show up in numbers.
3. **New stress cases (aim for 30 or more):**
   - multi-step real tasks across 3 or more pages (doc → todo → reminder → calendar);
   - vague requests (the AI must ask or pick sensibly);
   - wrong-page starts;
   - decoy records with the same name;
   - long chats (15 or more turns) that reuse earlier context;
   - approve, decline and cancel at every approval boundary;
   - interruption mid-task;
   - recovery after a tool error;
   - large data (500 files, 200 todos);
   - non-English prompts (Spanish);
   - refusal cases (secrets, deleting everything).
   Each case lists the owner-visible failure it guards against.
4. **Runner:** `pnpm run evals --suite nav-matrix|first-call`, plus a `--summary` that prints per-engine pass rates and first-call validity. The runner must work headed in one window, as the demo suite already does.
5. Don't run any real-engine eval: the coordinator runs them on the Mac. Prove the new cases load and validate with the existing deterministic scenario validator (`--list` and the schema tests). Add a validator test that fails on a case with no outcome check.

Report: `development/stress-evals-more-report-2026-12-08.md`, with case counts per suite and what each group targets.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=46a6e022 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/stress-evals-more. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.

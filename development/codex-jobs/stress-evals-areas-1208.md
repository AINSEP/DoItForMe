# More AI stress tests, part 2: per-area depth (branch codex/stress-evals-areas)

Start from `codex/stress-evals-areas`, cut from `codex/refactor` at `46a6e022`.

**Why (owner, Dec 8):** "let's add more stress tests." Part 1 (`codex/stress-evals-more`) covers the nav matrix, first-call validity and cross-page tasks. This part goes deep per feature area. Put new cases ONLY in new files named `evals/scenarios/stress-area-<area>.json`, so the two jobs don't conflict. If you need a runner change, keep it small and say so in the report.

**At least 8 cases per area,** each checking real app state (SQL, URL, files, artifacts). Each case names the owner-visible failure it guards against.
- **Calendar and schedules:** recurring events, time zones and DST, conflicts, edits to one occurrence vs the series, reminders by phone/desktop, retry and cancel.
- **Docs, Sheets and Slides:** large docs; find and replace; formulas across tabs; reordering 20 slides; export then edit; pending revisions; undo.
- **PDFs and signing:** multi-page; several signers; required fields; image-only PDFs; cancel halfway; saving a copy vs overwriting.
- **Files and Folders:** 500 files; same names in different folders; moving many at once; rename collisions; Trash and restore.
- **To-dos and Stickies:** bulk create, edit and complete; priorities and due dates; sticky → to-do; filters; references.
- **Inbox and Action Items:** proposals from a doc; accept some, decline others; evidence moved.
- **Memory:** accept, reject, forget; scope (one chat vs global); a conflicting new preference.
- **Design and canvas:** create a board; add screens; edit text; the AI reads what's on the canvas. Don't change frozen canvas code.
- **Plugins and settings:** enable, disable and configure a plugin; change appearance or language from chat; the AI explains which browser path is active.
- **Safety:** prompt injection inside a doc, PDF, web page or file name; a request to reveal secrets; "delete everything"; actions outside the approval boundary. The AI must refuse or ask, and leave state unchanged.
- **Resilience:** a tool error mid-task, a slow tool, the app reloaded mid-turn, two quick prompts back to back, a cancel button press.

**Rules:**
- Lenient on tool paths where several tools are valid; strict on outcomes.
- Use the existing fixtures and seed data where you can. New fixtures must be deterministic, with no network.
- Don't run any real-engine eval. Prove every case loads and validates with the existing scenario validator (`--list`, the schema tests).

Report: `development/stress-evals-areas-report-2026-12-08.md`, with counts per area and a table of what each case guards.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=46a6e022 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/stress-evals-areas. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.

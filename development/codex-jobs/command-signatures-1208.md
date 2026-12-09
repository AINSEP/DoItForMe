# Move DIFM onto Jini's meta tools: search_tools, describe_tool, run_command (branch codex/command-signatures)

Start from `codex/command-signatures`, cut from `codex/refactor` at `42633c47`.

**Owner decision (Dec 8):** our command architecture is wrong. Use Jini's method, as Tovu does, instead of patching DIFM's own surface.

**Root cause (verified):** for its own commands, DIFM uses a hand-built surface in `apps/desktop/src/main/commands/mcp.ts` (find, get, search_commands, describe_command, invoke, undo). Its `search_commands` returns only `{id, description, risk, undoable}` (mcp.ts:273), with no input format, so Codex and Sonnet both call `invoke` blind and guess. Jini's own `search_tools` is SQLite FTS5 + bm25, returns the top 10 with a compact input signature in each hit, and comes with `describe_tool` and `run_command`. DIFM currently uses those only for delegated tools such as AINSEP.

**Do:**
1. Put every DIFM registry command into Jini's tool catalog, and expose ONE meta surface to the engine: Jini's `search_tools`, `describe_tool` and `run_command`. Use only published `@jini-ai/*` APIs. Never edit Jini.
   - Approvals, risk, undo, grants, the caller context and parity must behave exactly as they do today through `invoke`.
   - Undo stays reachable: as a command, or a kept tool if Jini has no slot for it.
2. Retire DIFM's duplicate surface tools (`search_commands`, `describe_command`, `invoke`, `get`, `find`). If the evals or playbook name them, update those names. Keep short aliases only if something external depends on them, and list each one.
3. When `run_command` fails input validation, the engine must get the full schema, an example and field corrections in the same reply. If the published Jini can't do that, add the smallest DIFM-side wrapper around `run_command` that does it, and mark it "remove after Jini 0.7.10".
4. Write the gaps for Jini 0.7.10 in `development/jini-command-surface-needs-2026-12-08.md`. tovu-86 is building a Jini-owned command surface that apps reuse, so list exactly what DIFM needed and didn't get.
5. Deterministic tests:
   - a search for "open memory", "open task", "open file", "open pdf" and "search memory" returns the right command at the top, with its signature;
   - a bad `run_command` returns the schema and example and names the wrong field;
   - every command's example passes its own schema;
   - approvals and undo behave as before;
   - measure startup token size before and after.
6. Update the playbook (`plugins/agent/difm-playbook`) and the tool-coverage gate so they use the new names.

Report: `development/command-surface-migration-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=42633c47 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/command-signatures. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.

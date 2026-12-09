# Quick win: command signatures in search, full describe on failure (branch codex/command-signatures)

Start from `codex/command-signatures`, cut from `codex/refactor` at `42633c47`.

**Root cause (verified, Dec 8):** DIFM's own command surface (`apps/desktop/src/main/commands/mcp.ts`) is what the engine uses for DIFM commands, not Jini's `search_tools`/`describe_tool`/`run_command`. Its `search_commands` returns only `{id, description, risk, undoable}` (mcp.ts:273), with no input format. Both Codex and Sonnet then call `invoke` blind and guess. The `invoke` error lists field names but sends the engine off to `describe_command`.

**Do:**
1. Add a compact input signature to every `search_commands` and `find` hit. Use the published Jini helper `inputSignature()` from `@jini-ai/registry` (tool-catalog-builder/input-signature): required fields plus types, at most about 300 bytes. Where it is too long, say "call describe_command". Do not edit Jini.
2. When `invoke` fails input validation, return the full `registry.describe(id)` output inline (input schema, example, notes or human-step hint) plus field-level corrections: missing, wrong type, unknown key. One reply, no extra round trip. Do this for `get` too.
3. Update the tool descriptions (search_commands, invoke) so they say the signature is in the search hit, and that a failure returns the full schema.
4. Deterministic tests:
   - a search hit includes a signature for navigation.open, task.open, files.open, pdf.open and memory.search;
   - a bad invoke returns the schema and example and names the wrong field;
   - every registered command's example passes its own input schema. List any that fail and fix their examples.
   - keep the startup schema budget: measure the size of search results before and after, and report it.
5. Record what Jini 0.7.10 will replace (tovu-86 is building a Jini-owned command surface), so this can be removed after the upgrade.

Report: `development/command-signatures-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=42633c47 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/command-signatures. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.

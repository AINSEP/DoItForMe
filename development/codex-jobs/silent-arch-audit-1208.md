# Audit: silent failures caused by schema or architecture (branch codex/silent-arch-audit)

Start from `codex/silent-arch-audit`, cut from `codex/refactor` at `42633c47`.

**Why (owner, Dec 8):** both real engines called `navigation.open` without reading its schema or notes, because the input format sits behind an optional `describe_command` step that models skip. Nobody noticed for weeks. The owner asks what OTHER silent failures exist because the engine can't see, or doesn't get, something it needs.

**Look for, and prove each with file:line plus a real eval artifact or deterministic replay where possible:**
1. **Hidden schemas.** List commands whose required fields or formats are only visible after `describe_command`, and rank them by how often they show up in `evals/` scenarios and the demo script. Do a first-call validity analysis on existing eval event logs in the repo, if there are any.
2. **Guidance that never loads.** Playbook or how-it-works skills, page context and plugin notes that are never put in the engine's context, or only behind a tool the engine must think to call. Check what the engine actually receives at turn start: the system prompt, the tool list and the catalog.
3. **Envelope vs inner schema.** Places where a wrapper tool's schema can't express the inner command's needs: invoke/get, batch, approvals.
4. **Silent no-ops.** Commands that return success while doing nothing, events that are dropped, approval cards that never render (inbox showed 0 cards), and state changes the UI never reflects.
5. **Errors that teach nothing.** Rejections without the accepted shape or an example; errors swallowed into generic incident text.
6. **Hidden IDs.** The engine needs an ID that no read tool exposes, or exposes only after paging.
7. **Cross-app or Jini-level causes.** Mark which findings live in Jini (`@jini-ai/*`, read only, never edit) and which in DIFM.

**Output:** `development/silent-arch-audit-2026-12-08.md`.
- A ranked table: issue, evidence, user-visible effect, DIFM or Jini, fix size S/M/L, suggested fix.
- A separate section of Jini requests, with any bugs filed in the private lessons tracker (agents on the owner’s machine have its path).

Fix nothing in app code. This is read and report only. You may add deterministic replay tests only if they prove a finding.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=42633c47 pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/silent-arch-audit. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.

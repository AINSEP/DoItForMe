# DIFM catalog-led coverage gate, 2026-12-08

Read `AGENTS.md` and `development/demo-audit-2026-12-08.md` (§1 and §5 job 2).

**Base:** `codex/refactor` at 4d1e4212 or later. **Branch:** push to `codex/rf-demo-gate` only.

**Write only** `development/demo-coverage/{check.mjs,coverage-allowlist.json,fixtures/**,README.md}` and `development/demo-coverage-gate-report-2026-12-08.md`.

Don't touch root `package.json` scripts, CI, guard baselines, transport or parity files, `evals/**` or product code. The coordinator wires the gate into `gates` when this branch merges.

**Build:** the audit's §5 job 2 spec exactly.
- A static check reads the typed command catalog (IDs and visibility), the computed registrations, the plugin manifests, and the authored scenario checks plus explicit journey and unit mappings.
- It fails when any reachable catalog ID has no concrete positive or denial behaviour assertion, when an ID is unknown or an exception is stale, when a case only mentions a name or matches AI wording, or when the allowlist grows against a trusted base.
- Every current gap goes into the allowlist, keyed by canonical ID and exposure profile, with owner, reason, todo and expiry. The allowlist may only shrink.
- Negative fixtures cover: a new untested command, a test that disappears, alias duplicates, and catch-all exceptions.
- The report gives totals: catalog IDs, covered IDs, unit-only IDs, IDs with no eval or journey, and allowlist size.

**Evidence:** `node development/demo-coverage/check.mjs` passes on the base with the allowlist, and every negative fixture fails as expected. `pnpm run gates` and `pnpm run guards:fixtures` must be green. Don't run tests, evals, journeys, Vitest or Playwright.

**Rules:** no Jini edits, no OpenCode, no keychain or safeStorage, never port 5176. If Codex credits run low, push what is green and say where you stopped.

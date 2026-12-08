# Demo coverage gate report · 2026-12-08

Built on `codex/refactor` at `985687bacac9a6285a5ba5ff2721e40a619450d1` for `codex/rf-demo-gate`. Only the standalone gate, its data and this report changed. The coordinator still owns the root hook.

| Static measure | Total |
| --- | ---: |
| Reachable catalog IDs | 425 |
| IDs with concrete authored evidence | 93 |
| Unit-only IDs | 8 |
| IDs with no qualifying eval or journey assertion | 340 |
| Current allowlist entries | 332 |
| UI-only IDs, excluded from the denominator | 132 |

These are evidence inventory counts, not passing runtime checks. The audit's intent-based counts are not directly comparable. Fixture-only AINSEP receipts and representative Calendar remote descriptors are checked separately and do not inflate the catalog coverage totals.

Verification on the requested base with the gate changes:

- `node development/demo-coverage/check.mjs` — passed with the committed shrink-only seed.
- `node development/demo-coverage/check.mjs --fixtures` — positive controls passed, and all 15 negative fixtures failed for their expected diagnostics.
- `DIFM_GUARD_BASE=985687bacac9a6285a5ba5ff2721e40a619450d1 pnpm run gates` — passed. The base is the verified remote integration revision.
- `pnpm run guards:fixtures` — passed.

No test suites, evals, journeys, Vitest, Playwright or app sessions ran.

# Fix: guards:fixtures fails on GitHub Actions, branch codex/ci-guard-fixtures

Main is at 2279ab1d. The repo is now public, so GitHub Actions runs for real. In run 48182812066 the `test` and `tool-coverage` jobs pass. The `gates` job fails at the "Run guard fixtures" step (`pnpm run guards:fixtures`), even though it passes in Codex Cloud:

```
AssertionError: Expected values to be strictly deep-equal  (actual vs expected [])
'apps/desktop/src/renderer/views/CanvasEditor.tsx:1 Parsing error: "parserOptions.project" has been provided for @typescript-eslint/parser.
 The file was not found in any of the provided project(s): src/renderer/views/CanvasEditor.tsx'
(same for apps/desktop/src/renderer/pages/design/BoardCanvas.tsx)
  at scan (development/scripts/guard-negative-fixtures.mjs:157)  at rendererUi (:160)
```

The fixture writes temp copies of the frozen canvas files and a temp `apps/desktop/tsconfig.renderer.json` (line ~96, `include: ['src/**/*.tsx']`). On the GitHub runner, typescript-eslint's project service doesn't see them. Possible causes:
- tsconfig resolution
- the temp root path, or how `tsconfigRootDir` is set
- a cached program
- the step running before or after `pnpm run gates` builds

1. Reproduce it the same way CI does: a clean checkout, `.github/actions/setup-ci`, `pnpm run gates`, then `pnpm run guards:fixtures`.
2. Find the root cause and fix it in the fixture script or the lint config. Don't weaken the guard, and don't add an allowlist or skip.
3. Prove the fix with the same sequence, and confirm that the frozen-file negative cases still catch violations.

Then push the branch and check the Actions run on it with `gh run list --branch codex/ci-guard-fixtures`. All 3 jobs must pass. If `gh` can't reach GitHub, say so in the report.

Write the report to `development/ci-guard-fixtures-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests (Vitest, Node) in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=2279ab1d pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only codex/ci-guard-fixtures. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.

# CI gate verification — December 8, 2026

Started on `codex/rf-ci-gate` at `94802de5d266cc5e5a0977d0f51576143a79fddd`. The trusted local guard base was `910aa887ae81cd8b714d7655a9b59b2159320f5e` (`origin/codex/rf-tool-coverage`). The starting revision had no workflow. That baseline's coverage report recorded 577 catalog rows, 427 executable, 18 covered, 150 unavailable, 409 grandfathered and zero gate failures.

CI now runs independent `gates` and `tool-coverage` jobs on Ubuntu with full Git history, Node 24, the Corepack-pinned pnpm and a cached pnpm store. The jobs use the PR base SHA or push before SHA. The coverage job uploads JSON reports and any screenshots it could capture from a failing synthetic fixture. No repository secrets or engine logins are used.

## Local verification

- Before editing the fixture, `node --test development/tool-coverage/gate.test.mjs` passed all four existing tests, including the negative fixture that rejects a new uncovered executable ID and stale entries for covered, deleted and unavailable IDs. `DIFM_GUARD_BASE=910aa887 node development/tool-coverage/allowlist.mjs` printed `409 vs 409 at 910aa887`. The ratchet, fixtures, exception list and guard baseline are unchanged.
- `actionlint` 1.7.12 passed on `.github/workflows/ci.yml`. Parsed both YAML files, checked triggers, guard base, command order, caching and artifact paths, and syntax-checked both shell scripts. Smoke checks verified apt package selection for both naming schemes and that the screenshot helper produced a valid PNG.
- Used Node 24.22.3 and Corepack pnpm 10.33.2. This non-root sandbox had no privileged apt access. It used its installed Chromium 156.0.8078.79 and the matching Debian Xvfb package unpacked into the workspace. The hosted workflow installs the shared apt dependencies and pinned Playwright Chromium. The sandbox received HTTP 403 from the Playwright download host and used the fixture's existing system-Chromium fallback.
- `pnpm install --frozen-lockfile` passed in all 26 workspaces without changing the lockfile.
- `DIFM_GUARD_BASE=910aa887 pnpm run gates` passed. The static check printed `409 vs 409`, feature conformance passed for 10 workspaces, and the playbook checked 538 fixture names. The ratchets matched the trusted base with 291 findings in scope, R1d counts of 186 / 13 / 52, and 52 storage sites and 108 schema entries with no raw transactions or statements.
- `pnpm run guards:fixtures` passed the storage, demo metadata and general guard negative fixtures. The demo metadata check did not launch cases.
- `xvfb-run -a pnpm run tool-coverage` ran next and passed all nine tests (five live behavior checks and four gate/evidence tests). Its three JSON files matched the logged totals: 577 catalog rows, 427 executable, 18 covered, 150 unavailable, 409 grandfathered and zero gate failures. The shared-tab inspection gap remains separate from the gate (1 of 85 demo capability claims).

## Hosted verification

The first real CI run happens on a qualifying push to `main` or `codex/refactor`, or on a pull request event. Pushing `codex/rf-ci-gate` alone does not match the push filter. GitHub-hosted execution and artifact publication were not run in the sandbox. The repository owner can enable both required checks using [the branch-protection steps](ci.md) after the checks first appear.

No evals, demo-script cases, journeys, headed runs, Mac runs or real engine logins were used. No Jini changes were needed.

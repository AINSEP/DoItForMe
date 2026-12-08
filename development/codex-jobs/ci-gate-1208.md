# Job: GitHub Actions CI with the every-tool coverage gate (2026-12-08)

Owner (chat, 2026-12-08): make the every-tool coverage check a real CI/CD gate. DIFM has no `.github/workflows` today, so nothing blocks a bad push.

Base: `origin/codex/rf-tool-coverage` (has `pnpm run tool-coverage`, the 409-entry shrink-only exception list, and the static check in `pnpm run gates`). Branch: `codex/rf-ci-gate`. Push only this branch.

## Work
1. Add `.github/workflows/ci.yml` on `pull_request` and on `push` to `main` and `codex/refactor`, on ubuntu-latest:
   Node 24 + corepack pnpm from package.json, the apt libraries from `scripts/codex-cloud-setup.sh` (reuse the script or factor the apt part out, don't copy-paste), `pnpm install --frozen-lockfile`, then
   - job `gates`: `DIFM_GUARD_BASE=<PR base sha, or the push's before sha> pnpm run gates` + `pnpm run guards:fixtures`
   - job `tool-coverage`: `xvfb-run -a pnpm run tool-coverage` (isolated fixture, synthetic engine, no real logins, no secrets).
   Cache the pnpm store. Upload the tool-coverage report and any failure screenshots as artifacts. Set a timeout per job. Use no repository secrets.
2. Mark both jobs as the required checks in a short `development/ci.md`: what each runs, how to read a failure, how to shrink the exception list. Branch protection is set in GitHub settings by the owner. Write the exact checkbox steps there; you can't change settings.
3. The tool-coverage gate must FAIL when a new executable tool ID has no passing behavior check and no exception, or when an exception's tool is now covered or removed (stale). Add negative fixtures proving both, if `rf-tool-coverage` doesn't already have them.
4. Update `AGENTS.md`: CI now runs gates, guard fixtures and the deterministic tool-coverage behavior tests. Still never in CI: `pnpm run evals`, demo-script cases, journeys, anything that needs a real engine login or the owner's accounts.
5. If GitHub-hosted runners make Chromium/Electron fail where Codex Cloud passed, fix the workflow, not the gate.

You can't run GitHub Actions from the sandbox. Validate the YAML (actionlint if you can install it), and run the exact job commands locally in this sandbox in the same order. Note in the report that the first real CI run happens on push.

Report: `development/ci-gate-report-2026-12-08.md`.

## Rules (all DIFM Codex jobs)
- You may run unit/integration tests and `pnpm run tool-coverage` in this Codex Cloud sandbox. Do NOT run demo-script cases, `pnpm run evals`, or `pnpm run journeys`. No headed runs, no Mac.
- No Jini (`@jini-ai/*`) edits; report needed Jini changes in your report. No OS keychain or safeStorage.
- Iron rule: any user control you add or change keeps a registry command and a `development/parity/route-tool-parity.json` entry.
- Gates: `DIFM_GUARD_BASE=910aa887 (the rf-tool-coverage tip) pnpm run gates` and `pnpm run guards:fixtures` must pass. No raised ceilings, new allowances or recaptured baselines.
- Push only your own branch. Never push main or codex/refactor.
- Report: what you ran, before/after output, shas, anything left.

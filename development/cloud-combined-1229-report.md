# Cloud combined 1229: what ran and what happened (PR #423)

Linux cloud container, Node 24.24.0, pnpm 10.33.2, frozen lockfile install. Guard base: `main` at `65688b44` (merge of #418).

Merged, in order: `codex/bugs-1229`, `codex/todos-assistant-1229`, `codex/todos-reuse-1229`, `codex/review-1229`, `claude/lean-installer-1229`. No conflicts.

## Results

All passed: CI workflow guard, React hook ratchet, workspace build, gates, guard fixtures, whole-repo Oxlint and tsrs, tool coverage, `pnpm test`, coverage floors, Linux unpacked package, ASAR dependency check, packaged-app boot under xvfb.

## Differences from GitHub Actions

- The pinned Playwright Chromium download is blocked (HTTP 403). An installed Chromium 159.0.8154.112 stood in for 159.0.8154.6.
- The checkout, cache and artifact-upload actions were not run.

## Failures found and fixed

- `behavior-e`: a new test reloads the shared page, which removed the frame recorder for later tests. It is now an init script.
- `behavior-runs`: the shared schedule helper called `schedule.update` without the required `timezone`.

## Open

- #6240: the reported 30 s spreadsheet worker timeout did not reproduce. Worker code is not counted by coverage, because the worker environment does not carry `NODE_V8_COVERAGE`.
- #9067: unchanged; waits on Jini.

Details and evidence are in the PR description.

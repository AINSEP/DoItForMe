# Integration 5 · 2026-12-08

Ran [the integration 5 brief](codex-jobs/rf-integrate-5-1208.md). The requested `origin/codex/refactor` tip `88d555f6` adds only the brief to the integration 4 base `560e0696`. Merged `origin/codex/rf-demo-bugs` at `6f97c0d8` with `git merge --no-ff`, producing `63dc703eaeee904a71152edde5af0bce1783c4ec` with `88d555f6` and `6f97c0d8` as its parents. Git found no conflicts. The push is scoped to `refs/heads/codex/refactor` only.

- Kept the cloud demo fixtures and recording fixes, all five product fixes, and the root `pnpm test` script that builds the workspaces and runs both suites. Verified that all nine files from integration 4’s desktop test repair (`dc017e2b`) are byte-identical to the base.
- Added a live MCP behavior check for `schedule.retryDelivery`. It creates two real reminder runs, seeds failure on their saved receipts, checks decline before mutation, then confirms and verifies delivery of the original receipt. The decoy receipt and both scheduler runs stay unchanged. The route/IPC parity entry continues to identify `schedule.history` and `schedule.retryDelivery`.
- The CI test job installs pinned Playwright Chromium and FFmpeg for the headless workbook and slide artwork checks. The browser helper prefers bundled Chromium where available and keeps the explicit and system fallbacks.

## Verification

| Check | Before integration | After integration |
| --- | --- | --- |
| Desktop suite | Integration 4 had 52/52. The demo-bugs branch alone still had 13 pre-existing failures. | 52/52 passed |
| Demo regressions | 7/7 on demo-bugs | 7/7 passed |
| Live tool coverage | 573 cataloged, 423 executable and covered, 150 unavailable, 0 grandfathered, 0 failures | 573 cataloged, 424 executable, 424 covered, 149 unavailable, 0 grandfathered, 0 failures |
| General guard | 268 findings | 268 findings |
| R1d error guard | 186 catch-use, 13 specific-copy, 52 reporter-copy (251 total) | Unchanged |
| Storage guard | 52 store sites, 108 schema entries, 0 raw transactions, 0 raw statements | Unchanged |
| Route and IPC parity | 694 classified, 0 errors on demo-bugs | 695 classified, 0 errors |
| Frozen canvas | 13 files | All 13 byte-identical to `560e0696`, `88d555f6`, and the post-R0a adoption source `6df26648` |

The before results are from the [integration 4 report](refactor-integrate-4-report-2026-12-08.md) and the [demo-bugs report](demo-bugs-report-2026-12-08.md). `pnpm test` passed 59/59 with zero failures, cancellations or skips. `DIFM_GUARD_560e0696=560e0696 pnpm run gates` passed with `DIFM_GUARD_BASE=560e0696` also set, as required by the guard implementation. The gates checked 538 playbook fixture names. `pnpm run guards:fixtures` and `actionlint 1.7.12` also passed. The guard scan and fixtures passed again after the live fixture adjustment. No guard ledger, allowlist, ceiling, or lockfile changed.

The first isolated retry check tried to start a one-time reminder manually, which the scheduler rejects. The passing fixture uses recurring reminders with the next slot 12 hours away. The first full coverage run passed the new schedule check, but the neighboring `notification.retry` check hit `SQLITE_BUSY` while seeding a receipt. Group G now waits up to five seconds for fixture database locks, with no changes to either retry assertion. A standalone guard precheck before web build output existed reported two unresolved web-host imports. The full gates and final guard recheck resolved both after building the host.

`xvfb-run -a pnpm run tool-coverage` passed all 93 live behavior tests and four coverage-gate tests. The one metadata-only demo capability gap remains shared-tab snapshot, which is unavailable in the synthetic companion and does not count against executable coverage. Chromium stayed headless. The sandbox returned HTTP 403 from the Playwright download CDN, so local browser checks used Debian Chromium 156.0.8078.79 with Node 24.22.3, pnpm 10.33.2 and FFmpeg 7.1.5. No demo-script cases, evals, journeys, headed sessions, or Mac runs. No Jini changes were needed, and no keychain or safeStorage work was done.

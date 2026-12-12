# Scheduled browser access

Reviewed main at `386a4552`. The default grant, job settings, approval selector, `work.setBrowserAccess`, `schedule.create` and `schedule.update` prompt fields, and AINSEP approval bypass already existed. Kept those paths and the existing recipe preview integrity check.

The desktop migration exposes the saved prompt grant as a generated SQLite column. Legacy prompts default to Read-only and model-free jobs have no browser. The Chrome fallback uses the Claude CLI’s MCP server with native Chrome disabled for unattended turns. Only the run’s new tabs are eligible. Protected controls require human intervention. Full access covers mediated operations. Arbitrary script execution, unchecked batches, raw key streams and unreviewed local file paths remain unavailable because they can bypass the grant. Playwright retains its single temporary page, snapshot text, automatic cleanup and download restrictions.

## Verification

- Built workspace dependencies and ran `pnpm run check:quick` successfully.
- Ran 18 targeted Node tests with `--conditions=@difm/source --import tsx --test` in the desktop main sources. All passed across `background-browser`, `schedule-browser-migration`, `ainsep/browser-access`, `ainsep/catalog-approval` and `browser-tab/scheduled-chrome`.
- Checked the Claude Code 2.1.307 MCP handshake and advertised schemas using an empty profile. Browser dispatch tests used synthetic sessions. The Chrome extension was unavailable.
- Did not exercise a real scheduled account check, live Chrome tabs, native messaging, the visual approval flow, packaging, full suites, gates, journeys or evals. Sensitive target checks depend on the page metadata and references exposed by the provider.

## PR 43 boundary fix

Rebased on `02c4669f` without conflicts. Desktop wiring and the dispatch test now use the existing browser-tab bridge for both the scheduled adapter and its launch arguments. The boundary scanner found zero findings in the PR files without any allowance changes. All 19 targeted tests passed, including the new bridge export check. The quick lint and type checks passed. Full CI was not run locally.

## PR 43 full guard and coverage rerun

Rebased on `0de64c4a`, including the usage note for `chat.retryApproval` from PR 36. The four unmodeled loaders are the existing PDF and Higgsfield baseline entries. No loader or allowance changes were needed. The full guard run identified a new catch-reporter-copy failure in the scheduled Chrome fallback. The desktop diagnostics reporter now receives the original failure and the caller can still select Playwright.

- After building the web host, `DIFM_GUARD_BASE=origin/main pnpm run guards` passed, including the error and storage checks.
- All 25 targeted tests passed across the five browser and migration files above and `command-surface.test.ts`. The new regression test checks reporting and fallback when the availability probe fails.
- The tool-coverage runner passed 113 behavior tests and four gate tests. All 451 executable tools had coverage. One nonblocking demo claim for inspecting a shared Chrome tab lacked evidence. The first three behavior files also passed a second time against the rebuilt web host.
- The pinned Chromium download returned HTTP 403, so the fixture used its supported system Chromium fallback with temporary profiles. No live account or extension was exercised.
- `pnpm run check:quick` and `git diff --check` passed.

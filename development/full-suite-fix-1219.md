# Cloud full-suite verification

The initial checkout matched `origin/main` at `d0eab15c`. PR #149 landed during verification. A clean checkout of its merge commit `7d101565` supplied the configured root, desktop and workspace-script baseline. The branch also includes the landed swap PRs and PR #147 through `7fb63d7c`.

Counts use passed / failed / skipped / todo. The root aggregate includes the desktop suite. The recursive aggregate includes the same desktop suite and the PDF workspace suite.

| Command or package | Before | After |
| --- | ---: | ---: |
| `pnpm test` (configured) | 368 / 0 / 0 / 0 | 393 / 0 / 0 / 0 |
| `doitforme` demo regressions within `pnpm test` | 60 / 0 / 0 / 0 | 60 / 0 / 0 / 0 |
| `@difm/tasks` goals within `pnpm test` | 20 / 0 / 0 / 0 | 20 / 0 / 0 / 0 |
| `@difm/documents` layout | 1 / 0 / 0 / 0 | 1 / 0 / 0 / 0 |
| `@difm/library-media` layout | 1 / 0 / 0 / 0 | 1 / 0 / 0 / 0 |
| `difm-desktop` full standalone suite | 286 / 0 / 0 / 0 | 311 / 0 / 0 / 0 |
| `pnpm -r --no-bail run test` | 424 / 0 / 0 / 0 | 449 / 0 / 0 / 0 |
| `difm-desktop` workspace test script | 286 / 0 / 0 / 0 | 311 / 0 / 0 / 0 |
| `@difm/pdf` workspace test script | 138 / 0 / 0 / 0 | 138 / 0 / 0 / 0 |
| `pnpm tool-coverage` Node test runners | 60 / 64 / 0 / 0 | 124 / 0 / 0 / 0 |
| `@difm/extensions` bundled-catalog regression | 0 / 1 / 0 / 0 | 1 / 0 / 0 / 0 |

The desktop and PDF packages were the workspaces with a `test` script. The layout tests used `DIFM_TEST_CHROMIUM=/usr/bin/chromium` because Cloud denied access to the Playwright browser download.

The final verification used commit `be72612b` and guard base `7fb63d7c`. Several baseline coverage groups shared Cloud CPU with desktop or build processes. The final suite commands ran sequentially. The host startup timings and focused regression isolate the catalog serialization, and the command results include the effects of the landed upstream fixes.

`Catalog 602 (454 executable) | covered 454 | unavailable 148 | grandfathered 0 | failures 0`

## Startup root cause

Cold fixture startup waited for the bundled catalog before mounting commands. Phase timing put about 49 seconds between Library readiness and bundled-package readiness. The catalog ran each archive pack and isolated preview in series with each install. The change prepares up to four previews concurrently, then installs and publishes in catalog order. The focused regression fails on the original ordering and passes with the change. Full gates, quick checks and all four suite commands passed on the merged revision. The original `doc.open` incident exposed only its redacted error. The isolated probe and the final coverage case both passed.

Jini check: `@jini-ai/agent-plugins/lifecycle` through the existing package adapter for archive packing and validated installation.

The PR body records each baseline failure with its exact error and source location.

# CI continuation verification

Merged origin/main at `2e2979ff` into the check branch. The verification used Node 24 and the locked pnpm 10.33.2 workspace. The browser runs used system Chromium 156.0.8078.79 under Playwright and Xvfb.

| Check | Result |
| --- | --- |
| React Hooks gate | Exit 0, with 112 findings on both the base and the branch and zero new findings. |
| `pnpm run gates` | Exit 0. |
| `pnpm run guards:fixtures` | Exit 0. |
| `pnpm test` | Exit 0 with system Chromium. All 1,905 tests passed. The first run completed with 14 browser failures caused by the missing pinned executable. |
| `xvfb-run -a pnpm run tool-coverage` | Exit 0 on the full rerun with system Chromium. All 534 executable tools had coverage and all 86 capability claims had a corresponding executable tool. |
| Linux unpacked package build | Exit 0. |
| Packaged ASAR runtime dependency scan | Exit 0. |
| Packaged app boot under Xvfb | Exit 0. The application window loaded and stayed up. |
| Manual Coverage workflow command | All 26 test groups passed. The original report step exited 134 at the default Node heap limit. The incremental report step exited 0 on a retry using the saved V8 counters and produced both coverage artifacts. |

Playwright's pinned Chromium download returned HTTP 403 from the browser CDN. The managed environment also lacked privileged apt access for the CI system-dependency installer. Existing system libraries and FFmpeg, workspace-local Xvfb and system Chromium supported the local checks.

## Fixes

- Reused the workspace build in desktop typecheck so redundant fail-fast builds could not cut off the sequence.
- Checked each teaching page and only printed playbook success after all checks passed.
- Made the React Hooks gate from main run whenever the job stays active.
- Deferred all baseline writes until every guard passed.
- Kept the app browser disabled in tool-coverage fixtures unless the test opted in. The Chromium override had invalidated the no-browser fixture and withheld coverage credit for two tools.

- Merged V8 process reports incrementally so report generation could finish within the default Node heap.

## Failure propagation

The workflow probes used a local model of the step conditions. The package script probes supplied failing child commands, then checked that later children still ran.

| Check or runner | Clean / broken exit | Temporary fault and continuation |
| --- | --- | --- |
| CI, Coverage and Package smoke workflows | 0 / 1 | A check step returned nonzero. The remaining check steps stayed scheduled and the job retained failure. The check steps have no continue-on-error. |
| scripts/run-all.mjs | 0 / 1 | A child exited 23 and the next child printed its marker. |
| Root gates, test, check:quick and parity | 0 / 1 each | The first child failed. All 12, 2, 4 and 2 children respectively still ran. |
| Desktop gates and typecheck | 0 / 1 each | The first child failed. Both gate children and all three typecheck children still ran. |
| build:workspaces | 0 / 1 | A temporary TypeScript error failed the notifications build. The sheets build still ran. |
| Package typecheck scripts for mcp-oauth, notifications, scheduler and sheets | 0 / 1 each | A temporary source failed ESLint and the subsequent TypeScript check in every package. |
| scripts/tsrs.mjs | 0 / 1 | Two missing TSConfigs both produced diagnostics before a valid final config. |
| Feature package check | 0 / 1 | Two manifests with invalid private fields both produced diagnostics. |
| Transport contract check | 0 / 1 | A missing command alias and a later sticky-window channel mismatch both surfaced. |
| Turn-one tool check | 0 / 1 | A temporary first-engine budget failure left the other engine checks running. |
| Guard fixtures | 0 / 1 | An invalid boundary fixture failed and later rationale fixtures ran. |
| Guard runner and its structure, error and storage ratchets | 0 / 1 | Temporary faults in each ratchet all appeared in a single failed run. |
| Internationalization check | 0 / 1 | A temporary untranslated renderer string failed the check. |
| Playbook fixture check | 0 / 1 | Two invalid teaching pages and a demo name in a guide all surfaced. |
| React Hooks check | 0 / 1 | A conditional hook introduced one new finding. |
| Tool coverage runner | 0 / 1 | An unknown scenario command failed validation. A synthetic behavior suite still ran and produced evidence. |
| Tool coverage browser fixture | 0 / 1 | The browser status test passed with the driver override. A missing browser executable made the same test fail. |
| Test and Coverage runners | 0 / 1 each | A fixture assertion failed and a second fixture still ran. The incremental and synchronous reports also produced identical counts from the same fixture counters. |
| Package dependency and boot checks | 0 / 1 each | An incomplete ASAR and missing executable failed their respective checks. |

The guard prepare probes measured file hashes and modification times. A missing documentation link triggered an early failure and an unledgered schema triggered the final storage ratchet. Both finished with exit 1 and zero baseline or allowance writes after the fix. Before the fix, the storage failure rewrote the structure and error baselines. A clean prepare returned 0 and wrote all four baselines in a disposable checkout. The branch diff contains no baseline or allowance changes.

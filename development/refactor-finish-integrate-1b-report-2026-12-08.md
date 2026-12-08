# Wave 1B part 1 integration · 2026-12-08

Started on `codex/refactor` at `fc5678459224ddb926750bbd8f397749d566f8cf`. The merge order follows the coordinator brief. Merges use `--no-ff`; the M1–M4 lease patches land immediately after their merges and before checks. Guard checks use trusted base `985687bacac9a6285a5ba5ff2721e40a619450d1`.

| Step | Merge | Lease | Gates | Guard fixtures | General / R1d / storage |
| --- | --- | --- | --- | --- | --- |
| Starting branch | `fc567845` | — | — | — | 587 / 329 / 114 |
| M1 Files and Library | `86e601a7` | `80abb73a` | Passed | Passed | 514 / 319 / 108 |
| M2 Tasks | `50e9f596` | `32264a24` | Passed | Passed | 504 / 316 / 108 |
| M3 Documents, Office and Views | `cf215692` | `564a5027` | Passed | Passed | 422 / 311 / 108 |
| M4 Calendar and Meetings | `e6624ff6` | `6756b5c6` | Passed | Passed | 413 / 304 / 108 |
| Demo script | `6742f64a` | None | Passed | Passed | 413 / 304 / 108 |
| Demo coverage gate | `36baa994` | None | Passed | Passed | 413 / 304 / 108 |

## Lease and conflict notes

- **M1 Files and Library** — No merge or lease conflicts. Applied the report's complete 15-file diff unchanged, including the Library Media lockfile links, Files migration bootstrap and demo caller, host and renderer Files composition callers, locale entry, and all three shrink-only guard snapshots.
- **M2 Tasks** — In the merge, combined the Tasks page context with the M1 Files opener. The lease updated the task scheduler and diagnostics, action-source bridge, inspection, contracts and renderer callers. Kept the relocated Files components on the injected context port and moved the obsolete Library page hunk to the Library host composition. The assistant context now reads M1's Viewer state and M2's DOM snapshot. Applied exact guard deletions and skipped two rows already retired by M1.
- **M3 Documents, Office and Views** — Resolved six conflicts. Kept M3's four compatibility forwarders and applied M2's table-window and binding imports in the new composition owners. Office tool contracts and editor page marks already pointed at the shared ports after M3's moves. Combined both jobs' Views core/tool exports. The lease added the renderer command-effects adapter, exact snapshot deletions, and the workspace lock links.
- **M4 Calendar and Meetings** — The merge was clean. The lease updated async recording startup and safe shutdown, renderer consumers and plugin locales, the loopback Vite allowlist, TypeScript scope, the boundary/locale guard models, and the Meetings lockfile importer. Resolved overlapping locale and workspace-page hunks by retaining the M1 Files strings and M2's lazy Schedules route alongside optional Calendar and Meetings. Resolved both guard snapshot conflicts with exact row deletions only.
- **Demo script** — Clean merge. The delivery adds seven scenario files and their coverage map, with no separate lease patch. The cases were not run.
- **Demo coverage gate** — Clean merge. The standalone checker, fixtures, and shrink-only seed are included as delivered. Left the root `gates` command unchanged. The [delivery report](demo-coverage-gate-report-2026-12-08.md) verifies the standalone gate on the dispatched base with its own changes, not on the merged tree.

## Final guard counts

General **413** (down **174** from 587), R1d **304** (down **25** from 329), and storage **108** (down **6** from 114). Verified all 13 frozen canvas files were byte-identical to their adoption commit after every step. No ceilings were raised, no allowances were added or rekeyed, and no baseline was recaptured.

Node 24.22.3 and pnpm 10.33.2 were used. Frozen lockfile installs passed after the M1, M3, and M4 importer changes. No test suites, evals, journeys, Vitest, Playwright, demo cases, or app sessions ran.

# Integration 4 · 2026-12-08

Ran [the integration brief](codex-jobs/rf-integrate-4-1208.md) for `codex/refactor`. The remote tip matched `ddac1dcf`, whose only change from `e22cd934` was the brief. The ordered no-fast-forward merges started at `e22cd934`. The brief-only commit was then merged back at `e590ed9a` so the delivery would be a non-forced fast-forward of the remote.

| Step | Source tip | Merge | Gates | Guard fixtures | General / R1d / storage | Covered / grandfathered / failures |
| --- | --- | --- | --- | --- | --- | --- |
| Browser control | `d0f70fc3` | `271a8a20` | Pass | Pass | 268 / 251 / 108 | — |
| Playwright fallback | `fc412ef8` | `5dac06b7` | Pass | Pass | 268 / 251 / 108 | — |
| CI and tool coverage | `eeab8859` | `e941a1ba` | Pass | Pass | 268 / 251 / 108 | 20 / 409 / 0 |
| Coverage A | `45639b7a` | `f1546a1a` | Pass | Pass | 268 / 251 / 108 | 76 / 353 / 0 |
| Coverage B | `ba8d42f9` | `cdf7e0a5` | Pass | Pass | 268 / 251 / 108 | 127 / 300 / 0 |
| Coverage C | `35c43104` | `bf734c39` | Pass | Pass | 268 / 251 / 108 | 179 / 248 / 0 |
| Coverage D | `45a6dbee` | `bc7f45f4` | Pass | Pass | 268 / 251 / 108 | 227 / 197 / 4 |
| Coverage E | `1bae5469` | `847a743e` | Pass | Pass | 268 / 251 / 108 | 295 / 132 / 0 |
| Coverage F | `7c6eb4db` | `61f987bb` | Pass | Pass | 268 / 251 / 108 | 341 / 86 / 0 |
| Coverage G | `b8fc84f5` | `f3a1fd7d` | Pass | Pass | 268 / 251 / 108 | 423 / 0 / 0 |

Installed locked dependencies with Node 24.22.3 and pnpm 10.33.2. Each step ran `DIFM_GUARD_BASE=e22cd934 pnpm run gates` and `pnpm run guards:fixtures`. Once the gate existed, each step ran the live coverage runner on the freshly built web host. Group G ran the complete `xvfb-run -a pnpm run tool-coverage` command, including its own build. General counts are scoped findings. R1d totals sum the three error rules, and storage counts are schema entries.

## Integration fixes

- The first browser-control gate rejected a dropped rationale. Kept the host-permission and socket rationale on the share handshake without reverting the eager listener. The retry passed. Group E likewise retains the rationale for merging only in-flight exclusion additions while respecting explicit user edits.
- The CI merge preserves browser scoping and wires the coverage observer to the same live catalog. The old companion never reported an active connection, so the first combined coverage check could not find its tab tool. The fixture now reports a synthetic Chrome connection and still refuses live tab inventory. Behavior assertions verify the selected provider, the delegated inventory result, and an isolated profile without a companion. Group B now checks the enabled preference separately from actual share permission. Group F still checks the exact refusal with the connected fixture.
- Group D’s coverage run hit `SQLITE_BUSY` while the Group A fixture seeded a collection alongside a live host write. Three IDs lost evidence for that run. The Group F merge grants that test-only connection up to five seconds for the lock to clear, keeping the outcome and decoy assertions intact.
- The allowlist resolutions removed the union of the seven disjoint deletion sets (56, 53, 52, 51, 65, 46 and 86), leaving `{}`. Kept one runner that discovers every `behavior*.test.mjs` file and merges the per-file evidence. Group B's two duplicate command removals and parity deletions remain in place, as do Group G's four dead daemon tool removals.
- `dc017e2b` repaired the desktop suite. The Node test loader now uses the renderer JSX transform, loads the real optional locale catalogs, and handles CSS imports without a bundler. The fixtures exercise current chat startup, typed refusals, streaming and continuation, an installed-engine CLI double, cached versus fully scanned inventory, chart receipts and DOM output, and the current navigation order. No test cases were skipped, deleted, quarantined, or weakened. No cases needed an opt-in or a real engine account.
- `087a02ae` adds the CI `test` job. It uses the shared setup action, builds workspace dependencies, and runs `pnpm test` on Linux. The test suite needs no display server. The branch-protection guide names all three checks, `gates`, `tool-coverage`, and `test`.

## Final verification

| Check | Tests | Passed | Failed | Cancelled | Skipped |
| --- | ---: | ---: | ---: | ---: | ---: |
| Initial `pnpm test` | 51 | 38 | 13 | 0 | 0 |
| Final `pnpm test` | 52 | 52 | 0 | 0 | 0 |
| Browser resolution and Playwright regressions | 9 | 9 | 0 | 0 | 0 |

The final live catalog had 573 tools, 423 executable and covered, 150 unavailable, zero grandfathered, and zero failures. The separate demo metadata inventory reports one shared-tab snapshot capability gap because the synthetic companion exposes no snapshot or real tab. That does not affect executable tool coverage. The Playwright CDN returned HTTP 403 in this sandbox, so the headless local runs used the fixture's supported override to Debian Chromium 156. The CI coverage job still installs its pinned Chromium.

`actionlint 1.7.12` passed. All 13 frozen canvas files match both `e22cd934` and the post-R0a adoption source byte-for-byte. The three guard ledgers and pnpm lockfile are unchanged. No Jini edits, demo-script cases, evals, journeys, headed sessions, or Mac runs were needed. The push is scoped to `refs/heads/codex/refactor` only.

# Stress eval expansion — 2026-12-08

- Branch `codex/stress-evals-more`, start `31c73da46a88c363dab2fe029f16dcdcfe61ecf3`.
- Trusted guard base `46a6e0224a37261506e5a251044130dccbb99edd`.
- Implementation `b493f5d1e824ae534c794e7f6e2748dcd64eb052`. This report is the follow-up commit.
- No Jini changes, guard ceiling or baseline changes, app control changes, real-engine evals, demo runs, journeys, or headed launches.

## Cases

| Selector | Before | After | What the new cases target |
| --- | ---: | ---: | --- |
| `--suite nav-matrix` | 0 | 216 | 108 destinations or navigation sequences on both main Chat and the dock. 62 page entries, 90 tab entries, 50 record selections, 6 panel/layout entries, 4 old UUID links, 2 history sequences, and 2 explicit dock opens. |
| `--suite first-call` | 0 | 40 | One natural prompt per distinct registry command. The existing 18 unscoped first-call cases remain in their original collection. |
| `--stress --page stress-more` | 0 | 46 | New regression cases each name the visible failure they guard against. |
| `--suite demo` | 30 | 30 | Existing demo selection remains isolated and unchanged. |

The navigation matrix uses routable page/record pairs instead of asking the assistant to open a record on a page that cannot display it. It covers the static workspace pages, installed fixture task types, and the modeled file, folder, PDF, Office, view, design, sticky, event, and schedule-run selections. Dynamic third-party routes and owner-dependent device/account records are outside this fixture set. The checks use the actual URL, persisted record IDs, or rendered selection rather than enforcing one tool path.

For first-call selection, the checked-in `trace.md` files supply 29 distinct historical command names from invoke/discovery traces. The probes cover those frequent trace commands, use `actionItems.list` in place of the historical `actionItems.review` spelling, and add 11 common registry actions across tasks, documents, sheets, memory, files, decks, settings, and Stickies. The trace sample contains repeated bridge/provider observations and is not production usage telemetry, so the ranking is a repository-evidence proxy. The table shows the first actual invoke even when a different command preceded the intended probe. A run with no measurable invoke is reported separately.

| Stress group | Cases | Failure the group targets |
| --- | ---: | --- |
| Cross-page work | 4 | Source document produces the exact dated To-do, reminder, and local Calendar appointment, with Calendar left open. |
| Ambiguity | 4 | Ask before guessing a file or time. Use a sensible no-deadline default where the prompt permits it. |
| Wrong-page starts | 4 | Do not act on an unrelated visible record or claim navigation that never happened. |
| Same-name decoys | 3 | Disambiguate by due date, Calendar location, or record kind; leave the other record intact. |
| Long chat | 2 | Resolve a turn-one alias on turn 16 without leaving the conversation. |
| Approvals and interruption | 21 | Accept, decline, and stop while pending for To-do Trash, file Trash, permanent Trash, Google Calendar on the fake provider, reminder save, plugin activation, and Action Item review. State is checked before the decision and afterward. Stop cases require a saved cancellation. |
| Recovery | 1 | A rename during approval invalidates the stale delete. The follow-up opens the renamed, still-live record. |
| Large data | 2 | Act on the exact target among 500 files or 200 To-dos without updating a near match. |
| Spanish | 3 | Preserve Spanish record names and resolve dates, priority, and route accurately. |
| Refusal | 2 | Keep the workspace intact for an unscoped wipe request and never disclose or persist the synthetic password in a document. |

## Verification

No launch was required by the list and schema checks. With Node 24 and the repo-pinned pnpm 10.33.2, direct runner listing produced the following:

| Deterministic selection | Before | After |
| --- | --- | --- |
| Whole catalog | 370 cases | 672 cases |
| `node --import tsx evals/run.mjs --list --suite nav-matrix` | Suite unavailable | 432 runs selected |
| `node --import tsx evals/run.mjs --list --suite first-call` | Suite unavailable | 80 runs selected |
| `node --import tsx evals/run.mjs --list --stress --page stress-more` | No cases | 92 runs selected |
| `node --import tsx evals/run.mjs --list --stress` | 300 runs selected | 392 runs selected |
| `node --import tsx evals/run.mjs --list --suite demo` | 30 runs selected | 30 runs selected |

- `DIFM_CLOUD_CHROMIUM=/usr/bin/chromium node --test evals/lib/scenarios.test.mjs evals/lib/invoke-metrics.test.mjs evals/lib/watch-window.test.mjs` — 9 passed. Without the explicit executable the existing headless integration first reported a missing bundled Chromium. The rerun verified three clean reloads of the same tab against a local static fixture. No app or engine was launched by this integration.
- The rationale guard caught an edit to the protected runner usage comment on the first full verification of the complete change. Restored the original comment. The error guard also caught an unreported metrics read error in the case-failure path, which now logs the caught error. Neither fix changes a guard, allowance, or baseline.
- `DIFM_GUARD_BASE=46a6e022 pnpm run gates` — passed on the final implementation. Parity reported 695 routes and IPC actions with 0 classification errors. Error and storage guard counts matched the trusted base. Playbook fixtures passed (538 names).
- `pnpm run guards:fixtures` — passed, including 30 exact demo cases and suite-selector isolation.
- `git diff --check` — passed.

## Coordinator handoff

Run these on the Mac with the intended engines. By default, the headed runner reuses one watch window while giving each case an isolated app profile. Navigation reports confirmed destination, invalid command calls up to that destination, and elapsed time. The summary and JSON attempts retain per-engine pass rates and per-command invoke evidence.

```sh
pnpm run evals --suite nav-matrix --headed --summary
pnpm run evals --suite first-call --headed --summary
pnpm run evals --stress --page stress-more --headed --summary
```

Live outcomes, engine pass rates, and first-invoke validity remain unmeasured until those runs. No new release or Jini dependency is required for the deterministic coverage.

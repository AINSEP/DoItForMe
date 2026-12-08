# R3a storage report — 2026-12-06

## Storage changes

- Moved 18 handwritten transaction blocks in 17 files to `transaction(db, fn)` in `packages/storage/transaction.mjs`. It preserves immediate and deferred locks, savepoint rollback within an outer transaction, synchronous return values, and the original error if SQLite has already rolled back. Desktop's existing transaction port, feature adapter ports and the embedded editor's R1d reporting remain intact.
- Moved App Values (`app_settings` and `navigation`), Saved Charts (`saved_visualizations`), and Tool Activity (`tool_attempts`) out of the constructors in `apps/desktop/src/main/app-values.ts`, `features/admin/src/adapters/saved-charts.ts` and `features/admin/src/adapters/tool-activity.ts`. Their schema now lives in `apps/desktop/src/main/app-storage-migrations.ts`, using the published `@jini-ai/db@0.7.6` `migrate` function over the existing connection. The three checksum-pinned steps share the `difm_app_storage_migrations` ledger. They create missing tables and indexes and add only missing nullable columns. They never rebuild or copy an existing table. The activity store still abandons pending attempts at startup, as before.
- Desktop and the browser host await migration during app database initialization, before creating the stores. Startup failures go to R1d as `storage.app.migrate`. Demo seeding and the two isolated App Values fixtures use the same migration. No feature layer, registry, command surface, parity entry, frozen file or Jini package changed. The Wave 2 feature scaffolder does not apply to the horizontal storage package. Missing Jini seams are in `development/jini-requests-storage-2026-12-06.md`.

## Ratchets

The storage guard counts files with unledgered store DDL, file/table pairs within those files, and raw transaction-control SQL outside the shared helper. Its first ceiling is the untouched `d5c0ea32` source. All other guard checks use `DIFM_GUARD_BASE=bc7baabc`.

| Measure | Before R3a | After R3a |
| --- | ---: | ---: |
| Unledgered store schema sites | 60 | 57 |
| Unledgered file/table pairs | 122 | 118 |
| Raw transaction openings, including savepoints | 18 | 0 |
| Raw transaction-control statements | 57 | 0 |
| Existing general allowance | 614 | 614 |
| R1d catches that ignore the error | 256 | 256 |
| R1d vague failure copy | 14 | 14 |
| R1d uncatalogued catch copy | 73 | 73 |

The storage drops are the App Values, Saved Charts and Tool Activity schema sites and all 57 handwritten control statements. No existing allowance increased, and neither existing allowance needed a drop from these storage changes. On the integrated branch, `DIFM_GUARD_BASE=bc7baabc pnpm run guards:prepare` passed and reproduced the committed snapshots without changes.

## Verification

Final integration base was `43394fe3`, which includes the FFmpeg and Jini UI jobs and the upstream rationale repair (`07a2db20`, documented in `78ebf5c2`). R3a did not edit those comments.

- `DIFM_GUARD_BASE=bc7baabc pnpm run gates` passed after `git pull --rebase origin codex/refactor`. Route parity found 683 routes and IPC actions with zero classification errors. Transport contracts, turn-one tools, desktop typecheck and build, conformance for 10 feature workspaces, the general, R1d and storage ratchets, and the 538-name playbook check all passed. The rationale guard reported no findings.
- `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed after `git pull --rebase origin codex/refactor`. Storage negative fixtures reject new unledgered DDL, raw transaction steps, a raised ceiling and a stale allowance.
- The copied-fixture hand-check passed for a legacy database, a partially upgraded one and a fully shaped pre-R3a one. It compared existing values and row IDs, verified SQLite integrity, reopened each copy without applying another step, and verified the source fixtures stayed byte-identical. Fresh database creation, checksum refusal, failed batch rollback and nested/deferred transaction behavior also passed. Reproduce with `node --conditions=@difm/source --import tsx development/scripts/check-storage-migration-fixture.mts`. It creates its own fixtures and cannot target a profile.
- The emitted browser host on loopback port 5243 opened a separate synthetic fixture copy. Its setup, chart and activity RPCs worked, the copied database had exactly three ledger rows, and integrity passed. The Cloud network denied the Playwright Chromium download, so this was a transport hand-check without the graphical renderer. No existing app profile was used.
- A frozen install with pnpm 10.33.2 passed. Electron Builder staged a Linux x64 directory with publishing disabled. From its ASAR, the packaged Electron binary resolved `@difm/storage/transaction` without workspace links and applied all three migrations on an in-memory SQLite database. The separately packed storage module also resolved and ran in isolation.
No guard was loosened, and no automated test suites, evals or journeys ran.

## Owner Mac checks

Open the built app on a copy of an existing profile. Confirm settings and chat-history visibility, saved charts, and older Activity rows still appear. Quit and reopen the same profile copy and confirm they persist. On that profile, issue each request separately through real-engine chat and confirm the visible result (including Trash after deletion).

1. “Create a to-do named R3a storage check task.”
2. “Rename R3a storage check task to R3a storage check task edited.”
3. “Delete R3a storage check task edited. Only remove that test task.”
4. “Create a note called R3a storage check note with the text ‘First fixture line’.”
5. “Open R3a storage check note and append ‘Second fixture line’ without replacing the first line.”
6. “Delete R3a storage check note. Only remove that test note.”

Approve the requested deletion if prompted. Close and reopen once more to confirm both fixture records remain in Trash and unrelated records are unchanged. Real-engine chat, Mac UI, and signed Mac/Windows packages were not verified in Cloud.

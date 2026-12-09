# Headed evals in one browser window

- Branch start `55610f9c75556d1a2a2f9e3b7cb620d7c3a75473` on `codex/evals-one-window`
- Guard base `70849242abdab034cac7a2bdf31d80267305fba7`
- Owner failure reference `2279ab1d1f1709889718af778588b6b92e2ef9d4` (main)

## Browser lifecycle

Ordinary headed cases now reuse one context and page. The runner parks that page before stopping a case host, then clears cookies and permission overrides and wipes the app origin and loopback alias before navigating to the next host. Script-free probes verify that local and session storage, IndexedDB, Cache Storage, and service worker registration and control are empty before the app runs. Each case still gets its own server-side data directory by default. The per-case renderer civil clock and timezone are replaced (or removed), and `--keep-open` pauses on the finished case before continuing in the same window. Inbox still opens its short-lived evidence tab without replacing the watch page. Pass `--new-window-per-case` to restore the previous headed lifecycle.

Dedicated contexts are unchanged for these cases and modes.

- Video/trace capture (`--cloud-fixture`) for all selected cases, including any auxiliary captures.
- AINSEP and extension fixtures, namely the entire `--suite ainsep` (including its `browser-*` and cross-app entries), plus `demo-script-chrome-share` and `demo-script-chrome-cancel`.
- `demo-script-plate-main` and `demo-script-plate-dock`, which use a separate Calendar-disabled comparison host/context in addition to the primary app.
- Ordinary headless runs retain fresh contexts with the original explicit `--shared-data` behavior.

## Owner setup failures

- **Calendar main/dock.** On `2279ab1d`, `evals/scenarios/demo-script-01-calendar.json:17` and `:103` call `commands.invoke` with `calendar.create`. The renderer IPC parses this at `apps/desktop/src/main/composition/transport/renderer-invocation.ts:17` against the allowlisted enum in `packages/contracts/src/renderer-command.ts:151` and `:266`. Calendar's command is not on that renderer allowlist, so the RPC returns the invalid-input error that `apps/desktop/src/renderer/web/browser-rpc.ts:16` decodes. The fixture now uses `calendar.request` with `action: create`. That existing IPC invokes the same command registry as a user (`apps/desktop/src/main/composition/slices/calendar.ts:52`–`:55`), as the Cloud-only workaround already did. The setup preflight uses this bridge for the Calendar read too, because `calendar.read` and `calendar.today` were also excluded from generic renderer IPC (`evals/lib/demo-fixture.mjs:73`). The Agenda Dashboard assertions still check today’s rows and tomorrow’s decoys.
- **Docs main/dock.** On `2279ab1d`, the import in `evals/run.mjs:239` admits each DOCX into the Office catalog, but only the Cloud path at `:240` opens the editor. The Office catalog's Library path (`features/notes-office/src/adapters/office.ts:104` and `:155`) updates the catalog, not the editor. The editor row is materialized lazily at `features/views-design/src/adapters/views/embedded.ts:236`–`:245`. The `doc-decoys` snapshot joins that row at `evals/lib/state-checks.mjs:15`, so two catalog entries alone gave zero snapshot rows. The non-Cloud Docs fixture now explicitly opens and verifies each imported editor at `evals/lib/drop-files.mjs:35` before the existing baseline. The minimum remains two and the Cloud capture path is unchanged.

No app code or Jini packages changed. Three obsolete ignored-error entries were removed from the shrink-only ledger after their call sites stopped swallowing errors. No allowances were added or increased, and no baselines were recaptured.

## Verification

- `DIFM_CLOUD_CHROMIUM=/usr/bin/chromium node --test evals/lib/watch-window.test.mjs` passed both tests. Three headless, engine-free fixture passes (Calendar, Docs, Reminders) used the same context and page. The first two wrote HTTP-only cookies, granted notifications, populated local and session storage, created IndexedDB and Cache Storage entries, and registered active service workers on both loopback names. The next pass started clean each time. The test also checked a different clock zone for the second case, no clock in the third, popup retirement, history reset and the dedicated-window selection rules.
- A separate setup-only browser probe ran three disposable app hosts on the same port, one at a time, with that same page. The old Calendar call returned `The action received invalid input`. The revised call created both fixture IDs, verified through the Calendar read bridge and in SQLite. The old Docs setup returned `Expected at least 2 rows, got 0`. The revised setup returned `Captured 2 docs records`.
- `DIFM_GUARD_BASE=70849242 pnpm run gates` passed through the playbook check (538 fixture names). The first pass flagged the three obsolete entries in the ignored-error ledger. The rerun after their removal passed.
- `pnpm run guards:fixtures` passed, including the 30-case demo metadata and selector checks. `pnpm test` passed all 59 reported tests (6 demo regression tests, 1 workbook regression test, and 52 desktop tests).

No demo-script cases, AI evals, journeys, real engines or headed/Mac runs were launched in Cloud. The owner still needs to run the full headed demo suite on the Mac to verify the live watching experience and real-engine outcomes.

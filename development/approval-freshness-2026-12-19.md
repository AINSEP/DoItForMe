# Files approval freshness

On `origin/main` at `8c075948`, the sidebar move, unrelated edit, and new registration cases already passed. Commit `6729bfbb` removed the global revision from approval checks. Four changed-target cases still applied with stale approval, and two accepted multi-file deletes interleaved.

The Files readers use catalog identities, versions, and metadata, folder membership and destination resolution, and filesystem identity and timestamps for import paths. Files mutations share a queue in the store. The registry requests consent before entering the queue and revalidates at the start of the queued effect.

The eight new regressions went from **3 passed / 5 failed** on the base to **8 passed / 0 failed** on the fix. The focused run with the existing approval, command-surface, and download cases passed **24 of 24**. The gate inventories registry-managed approvals, including bundled plugin actions. Commands that manage consent entirely in their own handlers keep their existing review paths.

## R2b contract handoff

On `origin/main` at `d0eab15c`, `prepareCommand` still defaulted a missing revision to an empty string. On the R2 branch at `44b57bfa`, the check ran only when prompting, so a gated command without a binding still registered successfully.

`packages/commands/src/freshness.ts` owns the binding, registration validation, immutable target triples, post-acceptance comparison, and coverage check for plain command specs. The desktop gate checked 76 approval-gated registrations. Files and quote-backed actions expose target triples directly. Existing feature readers with composite snapshots use the same binding through the command adapter. The existing approval queue consumes each answered proposal. A changed binding fails its operation and permits a fresh invocation, including for once-per-turn commands.

The missing-binding regression went from **0 passed / 1 failed** before R2b to **1 passed / 0 failed** after it. The focused desktop run passed **64 of 64**. It covered registration, sorted and deduplicated targets, definition drift, retry after a changed target, read failures, Files approval, downloads, approval interruption, route aliases, and PDF approval cards.

Jini follow-up scope includes an atomic recheck inside the same transaction as the write and undo receipts.

## R2c CI regressions

`origin/main` at `d0eab15c` predates the binding snapshot introduced in `8a40402d`. That snapshot runs before the approval card exists. It wraps reader errors as `ApprovalChanged`, so the registry reported `CHANGED` when a command deliberately refused its original request. The registry now preserves typed command refusals and Jini's `ToolInputError` during the first snapshot. Revalidation still reports `CHANGED` for any read failure or fingerprint mismatch after acceptance. An unexpected error while building the review still blocks execution.

The reminder regression used a schedule service fixture that exposed the delivery retry but omitted the new revision reader. The fixture now supplies both from the production delivery adapter. Its decline, receipt and scheduler assertions are unchanged.

At `8a40402d`, GitHub CI reported **117 passed / 7 failed** in tool coverage and **14 passed / 1 failed** in `pnpm test` before it stopped in the first regression group. Gates passed. The new synthetic regression went from **0 passed / 1 failed** to **1 passed / 0 failed**. It uses the same refusal before review and after acceptance to check both outcomes.

Cloud `pnpm test` passed **376 of 376**, including **294 desktop tests**. `pnpm run gates` and `pnpm run check:quick` passed. The browser checks use the installed Chromium because the pinned browser download was blocked in Cloud. The tool-coverage run passed the transcription, PDF autofill, and desktop-background cases before the signing group's browser host hit the fixture startup timeout. The PR's CI run supplies the full tool-coverage result.

## Signing draft conflict after approval

On `origin/main` at `77ac28e3`, editing the draft while the approval card was open made the signing revision reader refuse the original request with reload guidance. The snapshot wrapped that refusal as `ApprovalChanged` to invalidate consent. The registry replaced the refusal's reason with the wrapper's generic message as it mapped the error to `CHANGED`. The registry now carries an explicit command refusal reason into that translation and keeps the `CHANGED` code so a once-per-turn invocation can request fresh approval.

The signing autofill and desktop agent and Files approval suites went from 56 passed and 1 failed to 57 passed and 0 failed. The strengthened existing signing assertion failed against the base build and passed with the fix. `pnpm run check:quick` passed. `pnpm run gates` stopped on both revisions at the stale `packages/sortable-nav` app-local allowlist entry.

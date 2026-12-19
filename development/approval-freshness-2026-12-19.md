# Files approval freshness

On `origin/main` at `8c075948`, the sidebar move, unrelated edit, and new registration cases already passed. Commit `6729bfbb` removed the global revision from approval checks. Four changed-target cases still applied with stale approval, and two accepted multi-file deletes interleaved.

The Files readers use catalog identities, versions, and metadata, folder membership and destination resolution, and filesystem identity and timestamps for import paths. Files mutations share a queue in the store. The registry requests consent before entering the queue and revalidates at the start of the queued effect.

The eight new regressions went from **3 passed / 5 failed** on the base to **8 passed / 0 failed** on the fix. The focused run with the existing approval, command-surface, and download cases passed **24 of 24**. The gate inventories registry-managed approvals, including bundled plugin actions. Commands that manage consent entirely in their own handlers keep their existing review paths.

## R2b contract handoff

On `origin/main` at `d0eab15c`, `prepareCommand` still defaulted a missing revision to an empty string. On the R2 branch at `44b57bfa`, the check ran only when prompting, so a gated command without a binding still registered successfully.

`packages/commands/src/freshness.ts` owns the binding, registration validation, immutable target triples, post-acceptance comparison, and coverage check for plain command specs. The desktop gate checked 76 approval-gated registrations. Files and quote-backed actions expose target triples directly. Existing feature readers with composite snapshots use the same binding through the command adapter. The existing approval queue consumes each answered proposal. A changed binding fails its operation and permits a fresh invocation, including for once-per-turn commands.

The missing-binding regression went from **0 passed / 1 failed** before R2b to **1 passed / 0 failed** after it. The focused desktop run passed **64 of 64**. It covered registration, sorted and deduplicated targets, definition drift, retry after a changed target, read failures, Files approval, downloads, approval interruption, route aliases, and PDF approval cards.

Jini follow-up scope includes an atomic recheck inside the same transaction as the write and undo receipts.

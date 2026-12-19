# Files approval freshness

On `origin/main` at `8c075948`, the sidebar move, unrelated edit, and new registration cases already passed. Commit `6729bfbb` removed the global revision from approval checks. Four changed-target cases still applied with stale approval, and two accepted multi-file deletes interleaved.

The Files readers use catalog identities, versions, and metadata, folder membership and destination resolution, and filesystem identity and timestamps for import paths. Files mutations share a queue in the store. The registry requests consent before entering the queue and revalidates at the start of the queued effect.

The eight new regressions went from **3 passed / 5 failed** on the base to **8 passed / 0 failed** on the fix. The focused run with the existing approval, command-surface, and download cases passed **24 of 24**. The gate inventories registry-managed approvals, including bundled plugin actions. Commands that manage consent entirely in their own handlers keep their existing review paths.

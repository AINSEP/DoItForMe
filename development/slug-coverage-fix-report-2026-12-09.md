# Readable slug tool coverage — 2026-12-09

Used the brief at `6ac84abb` on `codex/slug-coverage-fix`, with `611a9339` as the guard base. Tests only, no change to product routing.

| Case | Intended product behavior and updated assertion |
| --- | --- |
| To-do and untouched neighbor | The loaded spare record now includes the slug. Compare the full record and resolve the command-returned link to the spare's exact ID, separate from the task that is edited and trashed. |
| Reviewed tracker import and existing neighbor | The loaded preexisting task now includes the slug. Compare the full untouched task and resolve its open link to that exact preexisting ID. |
| Chat history search | The readable link preserves both the exact conversation and the exact message target. Translate the returned hash using persisted slug mappings and compare both IDs. |
| Inbox pending proposal | The review link preserves the exact proposal. Translate the returned hash to its stored ID and retain the assertions that the neighboring proposal was not returned and the decision was not applied. |

## Five Whys

1. Four tests expected earlier record or URL shapes.
2. Readable slugs intentionally added a field and stopped embedding UUIDs in canonical links.
3. The original branch ran targeted suites that did not catch all stale expectations.
4. The written report was used without checking the branch's full tool-coverage result.
5. The prior job brief and merge process did not enforce a green full suite on the candidate revision.

Root + Layer: App test expectations and merge verification did not account for intentional canonical route shape changes. The fix uses persistence-backed resolution to the exact record instead of substring matching.

## Fixture write contention

The focused run passed both task cases and the chat case. It failed before the inbox test's first command on SQLite error code 5. The five whys are: the proposal insert could not get a write lock, another live connection can hold that lock, the direct fixture connection had no busy timeout, that helper omitted the timeout used by neighboring group A/C/G fixtures, and independent fixture connections did not share a common setup path. Root + Layer: the app's synthetic coverage helper did not wait for concurrent fixture writes. Applied the existing five-second timeout convention and reran the inbox case successfully.

## Verification

Gates with the requested base, guard fixtures, and the full `pnpm test` command passed. All four focused cases passed after the inbox retry. The first full synthetic tool-coverage run also passed all four slug cases, with three distinct Jini 0.7.11 discovery failures in group G. See the Jini report for the fix and subsequent verification.

The final full coverage rerun passed after the Jini discovery fix. All four slug assertions passed and 420 of 420 executable commands were covered, with zero gate failures.

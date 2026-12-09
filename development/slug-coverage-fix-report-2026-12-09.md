# Tool coverage after readable slugs (2026-12-09)

Starting revision `6ac84abb9b2b86d3cec23739440768d9ae039e24`. Trusted guard base `611a933988e7381a98ead43c83c2f44a55be814f`. The verification below applies to the changes in this report's commit.

| Failing case | Decision and change |
| --- | --- |
| Find, open, edit, undo and trash a specific to-do | Intended. Compare the full neighbor record with the creation response plus `slug: 'coverage-print-pickup-backup'` both after the edit and after trashing the target. |
| Save scoped answers and a domain note, then import only a reviewed tracker row | Intended. Compare the full pre-existing task with the creation response plus `slug: 'coverage-tracker-existing'` after import. |
| Live chat returns its user message, search link and only its granted reference | Intended. Resolve the readable link against the fixture's persisted slug mappings and require both the exact conversation ID and the exact user message ID. |
| Inbox reads the exact saved proposal and returns a review link without deciding | Intended. Resolve the readable review link to the chosen proposal ID, not the backup, and retain the pending-state check. This case lives in `behavior.test.mjs`. |

No product, Jini, parity or guard-baseline changes. `task.get` adds a slug to the agent-facing read result while `task.create` still returns the base record. The link serializer changes the addresses, not the target selectors. The existing `expectRecordHref` helper requires a readable URL and translates it back to stable IDs via the persisted SQLite mappings, independently of the application's lookup implementation.

## 5 Whys

1. The four cases failed because their expectations predated slug-aware `task.get`, `chat.search` and `actionItems.pending` output (`apps/desktop/src/main/commands/route-addresses.ts`).
2. The stale assertions shipped because the readable-slugs job reported targeted coverage instead of the full suite (`development/readable-slugs-report-2026-12-08.md`).
3. That job's brief didn't require the full CI-equivalent set, and the report used the work commit, not its base, for the guard comparison.
4. The coordinator merged from the report without requiring the failed branch CI to turn green, as documented in this job's brief.
5. **Root + layer:** The app's brief and merge process did not require full CI-equivalent verification or green branch CI. The brief records the separate process fix in the common brief rules and coordinator check.

## Verification

Before the fix, the workflow's tool-coverage command reproduced both `deepStrictEqual` failures in `behavior-b.test.mjs`. The differences were the added `coverage-print-pickup-backup` and `coverage-tracker-existing` slugs. I stopped that baseline run after the two failures and ran each link case on its own with `node --test --test-name-pattern` under `xvfb-run`. Both exited 1 at the old UUID assertion. Chat returned `#/chat?conversation=<conversation-slug>&message=untitled-message` and Inbox returned `#/action-items?item=book-the-venue`.

Verification used Node 24.22.3, pinned pnpm 10.33.2 and `pnpm install --frozen-lockfile`. The Playwright Chromium install failed with HTTP 403 because the Cloud network forbids the download host. The existing test-runner fallbacks selected system Chromium 156.0.8078.79 headlessly instead of the CI-pinned Chromium 159.0.8154.6. The suite commands and test selection were unchanged. FFmpeg and Xvfb were available. Pinned-browser verification remains for GitHub Actions.

The first post-fix full run passed all four slug cases but found a separate notification test race in `behavior-g.test.mjs`. Its decoy event gained `inboxOnly: true` between the initial and final reads. The test failed because it compared the complete event before and after the asynchronous delivery worker wrote the fallback flag. `notification.test` enqueues and wakes the worker without awaiting delivery, and the inbox exposes the pending event immediately. The browser adapter intentionally falls back to inbox-only delivery when a native alert is unavailable. The app-layer root was a fixture synchronization gap dating to `c3710d08`, not a slug or product regression. The test now verifies quiet hours and then clears them before sending synthetic notifications, so runner-local time cannot defer delivery. It waits for both deliveries to settle before taking the initial snapshot and still checks the entire decoy event and unread state.

| Final command | Result |
| --- | --- |
| `DIFM_GUARD_BASE=611a9339 pnpm run gates` | Exit 0. Route parity classified 696 routes and IPC actions with zero errors. Error and storage guard counts stayed within the trusted base, and the playbook checked 538 fixture names. |
| `pnpm run guards:fixtures` | Exit 0. Negative guard diagnostics confirmed. |
| `pnpm test` | Exit 0. All 108 tests passed (14 demo regression tests, 1 workbook selection regression and 93 desktop tests). |
| `xvfb-run -a pnpm run tool-coverage` | Exit 0. All 100 tests passed across all behavior suites and `gate.test.mjs`. Catalog 569, executable and covered 420, unavailable 149, grandfathered 0, failures 0. |

The coverage runner still reports one non-blocking demo capability gap out of 85 claims, for shared-tab inspection. No demo-script cases, AI evals, journeys or headed runs were executed.

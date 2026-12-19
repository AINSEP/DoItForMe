# F116 approval merge

Checked `origin/main` before merging. It already recorded approval decisions separately from the initiating actor and used the command's target revision plus canonical input for approval freshness. PR #116 still conflicted with main and carried desktop approval and goal regression tests that main did not have. The merge kept those tests and added a regression for logging consent before the write while allowing an unrelated write during review.

## Conflict resolutions

- `apps/desktop/src/main/commands/service.ts` uses main's explicit-column SQLite upsert. It preserves the PR's migration for existing databases and records `approval_decision` separately from the initiating actor.
- `features/tasks/src/tools/drafts.ts` preserves local-reversible risk, agent consent, and the draft revision check. The tool description explains that approving the draft has no send or publish side effect and that agents need a person's confirmation. The task port keeps the three methods used by draft commands so the PR's focused fixture remains type-safe.
- `packages/commands/src/index.ts` preserves main's decision log before application and compares the per-command target revision and canonical input. The PR's approval outcomes remain available on the operation record. Unrelated writes do not invalidate pending consent.

Main advanced from `8c075948` to `d0eab15c` during verification. A second merge integrated the new tip without conflicts.

## Test declarations

Counts cover `test`, `it`, and `specify` declarations in tracked test and spec files.

| Scope | PR branch before | Main at `d0eab15c` | After merge |
| --- | ---: | ---: | ---: |
| Repository | 509 | 561 | 567 |
| Desktop | 171 | 215 | 220 |
| Tasks | 34 | 33 | 34 |
| Commands | 0 | 0 | 0 |
| Approval and goal-engine test files | 24 | 19 | 25 |

The three conflicted source files each had zero test declarations before and after. The commands package is exercised by the desktop and task suites.

## Cloud verification

- Full `pnpm run gates` passed with `d0eab15c` as the trusted base. `pnpm run check:quick` passed.
- Desktop passed 284 tests. Tasks passed 50 tests.
- The new approval regression failed against the pre-merge registry because the decision was missing inside `apply`. It passed after the merge.
- Main's newly added document-image test fixture failed during teardown under concurrent runs. Tiptap destroys the editor on a timer after unmount, so the fixture now waits for that timer before removing jsdom globals. The full desktop suite passed after the test-only correction.

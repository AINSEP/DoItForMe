# Tests that no runner picked up

The Mac signing test, `apps/desktop/scripts/sign-local-mac.test.cjs`, was already run by `pnpm test`. The `test` job log for `main` at 23cd8bb8 lists "ad-hoc signs only unsigned local Mac bundles after builder signing" as passed. That a signed local build shows a notification on a real Mac is not verified: it needs a Mac.

## Gaps found and closed

- `evals/lib/chat-check.selftest.mjs` matched no discovery pattern. `selftest` is now part of the pattern. It needs no engine.
- 15 shared contract suites under `features/*/src/testing` were exported and never called. New `*.contract.test.ts` files and `apps/desktop/src/main/contract-suites.test.ts` call them.
- One real failure: the SQLite phone run store returned `node:sqlite` rows (no prototype) where the port and its memory double return plain records. Fixed in the adapter. No user-visible effect is known.

## Not wired: dated one-off hand checks

These are assertion scripts from earlier refactors, not test files.

- `development/scripts/check-storage-migration-fixture.mts` fails on current `main`: it still expects the migration history as of its date.
- `development/scripts/check-eval-approval-dom.mjs` passes.
- `development/scripts/check-wave4-delete-fixture.mts` compares with a fixed old commit and was not run.

The private lessons tracker is not reachable from this environment, so no row was added.

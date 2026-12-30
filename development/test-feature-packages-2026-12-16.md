# Feature and package test files now run in CI (2026-12-16)

Root cause: root `pnpm test` only ran `test:demo-regressions`, `test:goals` and the
desktop glob (`apps/desktop/src/**/*.test.ts`). Nothing ran the feature or package
test files, and a `.test.ts`-only glob also missed the `.tsx` and `.mjs` files.

Change: `test:features` now runs `development/scripts/run-feature-tests.mjs`. It
discovers tests with the same `git ls-files` + `\.test\.[cm]?[jt]sx?$` matcher as
`development/coverage/run.mjs` (shared through `development/scripts/lib/test-suites.mjs`),
so `.ts`, `.tsx`, `.mjs`, `.mts`, `.cjs` and `.cts` are all included. It also reuses
the coverage runner's renderer flags (`tsx` + `apps/desktop/scripts/register-test-renderer.mjs`
with `development/coverage/tsconfig.json`) and its native-loader rule (plain Node for
`packages/pdf/` and the workbook regression). `test:goals` was folded into this run:
the same four goals files are still executed, once, by the shared discovery. No test
file was changed, skipped or excluded.

## What ran

In this CI checkout (Node 24.24.0) after `pnpm install --frozen-lockfile --ignore-scripts`
and building only the packages these tests import:

- `node development/scripts/run-feature-tests.mjs`: 40 files (31 `.ts`, 4 `.tsx`,
  5 `.mjs`), 306 tests, 306 pass, 0 fail, 0 skipped. The native group
  (`packages/pdf/fixtures/pdf.test.mjs`, plain Node) ran 138 tests; the renderer group
  (39 files, `tsx` + renderer hook) ran 168.
- `oxlint` on the three changed/new `.mjs` files: clean.
- `node --check` on the changed/new `.mjs` files: clean.

## Not verified

The full `pnpm test` chain, cloud CI and the coverage workflow were not rerun from
this checkout; the coverage runner was changed only to import the shared helpers,
and it was syntax/lint checked, not executed (it runs the whole suite).

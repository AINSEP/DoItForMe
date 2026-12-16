# Feature and package test files now run in CI (2026-12-16)

Root cause: root `pnpm test` only ran `test:demo-regressions`, `test:goals` and the
desktop glob (`apps/desktop/src/**/*.test.ts`). Nothing ran `features/**/*.test.ts`
(31 files) or `packages/**/*.test.ts`, so those tests had no CI path.

Change: added the root script `test:features`
(`node --conditions=@difm/source --import tsx --disable-warning=ExperimentalWarning --test "features/**/*.test.ts" "packages/**/*.test.ts"`,
the same runner as `test:goals`) and called it from `pnpm test` after `test:goals`.
No test file was changed, skipped or excluded.

## What ran

In this CI checkout with Node 24.22.3, after `pnpm install --frozen-lockfile` and
building the workspace packages the tests import (the same `build:workspaces`
step `pnpm test` runs first):

- `pnpm run test:features`: 141 tests, 141 pass, 0 fail, 0 skipped.
- All 31 `features/**/*.test.ts` files ran; there are currently no
  `packages/**/*.test.ts` files, and the glob tolerates that.
- The four goals files already covered by `test:goals` pass again under the new
  glob; they were left as they are.

## Not verified

Cloud CI itself (cannot be run from this checkout). The desktop suite and the
rest of `pnpm test` were not rerun; only the new script was.

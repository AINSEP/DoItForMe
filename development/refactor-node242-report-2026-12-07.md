# Wave 4 — browser startup on Node 24.2.0

Started from `origin/codex/refactor` at `4c94a688`. No files moved. The only runtime change is in `apps/desktop/scripts/launch-dev.ts`.

## Cause and fix

- On Linux x64 with Node 24.2.0 and pnpm 10.33.2, the original `DIFM_DEV_PORT=15242 pnpm run dev` from `apps/desktop` built the app but exited before listening with `SyntaxError: The requested module '@univerjs/core' does not provide an export named 'CellValueType'`. It failed during module linking in `packages/sheets/dist/adapters/workbook.js`.
- `@univerjs/core@1.6.2` routes its `import` condition to `lib/es/index.js` without declaring `type: module`. With `tsx@4.23.0` preloaded, Node 24.2.0 exposed `CellValueType` on the default wrapper instead of as a named export. Plain Node exposed the named export and loaded the emitted host. Keeping just `@difm/source` without `tsx` also failed because native Node does not rewrite source `.js` specifiers to `.ts`.
- Browser dev now starts the emitted web host and workspace packages with plain Node after `build:web`, like the existing direct web-host launch. Vite still resolves live renderer sources with `@difm/source`. The Electron launch, source-based tools, spreadsheet adapters, data and profile handling, package versions, lockfile, and Node engines field are unchanged. No Jini or frozen files changed.

## Similar dependencies

The installed-package scan found 30 package/version candidates with explicit `import` branches pointing to `.js` files that use ESM syntax without a module declaration. They include the Univer family, `@wendellhu/redi`, `@peculiar/webcrypto`, and `webcrypto-core`. A manifest match alone does not establish a startup failure. Runtime probes on 24.2.0 showed the same named-export failure for `@univerjs/core/facade`, `@univerjs/engine-formula`, `@univerjs/sheets` and `@univerjs/sheets-formula`. All five probed Univer entry points exposed the expected named exports under plain Node. `pptxgenjs` also has this manifest pattern. Plain Node exposed the constructor directly and the existing DIFM Slides adapter already accepts the wrapper seen under `tsx`. The Node import of `fflate` selects `esm/index.mjs`, so it does not use that package's untyped browser `.js` entry. The fix removes the loader from the whole emitted host rather than patching these imports individually.

## Verification

- With pnpm 10.33.2, ran the real `pnpm run dev` from `apps/desktop` on Node 24.2.0 and 24.22.3, on separate loopback ports (42099 and 46433 respectively), each with a fresh `DIFM_USER_DATA_DIR`. Checked the running host executable's version and confirmed both launched `dist/web/web-host/index.js` without `tsx`. On both, the normal browser-navigation request to `GET /` returned HTML with status 200, the Vite renderer entry returned 200, and the bare document request remained blocked with 403. Both hosts shut down cleanly.
- An in-memory workbook hand-check under both versions preserved a leading-zero string, both boolean values, a number and a formula, and evaluated `=2+3` to `5`. No owner profile, signed-in engine, automated test suite, eval or journey was used. This was a Linux loopback check, not an interactive macOS run.
- Both required gates passed on Node 24.22.3 and pnpm 10.33.2 with `DIFM_GUARD_BASE=bc7baabc`, including the rerun after `git pull --rebase origin codex/refactor`. The commands were `pnpm run gates` and `pnpm run guards:fixtures`.
- Relative to the starting branch, the primary guard stayed at 611 findings and R1d stayed at 342 (255 ignored errors, 14 specific-copy findings and 73 catch-reporter copy findings). Storage stayed at 55 store sites, 114 unledgered schema entries, and zero raw transaction sites or statements. No allowance, exemption or frozen file changed, so no ratchet preparation was needed.

## Owner Mac check

Use Node 24.2.0, an unused port other than 5176, and a disposable profile. From `apps/desktop`, run `DIFM_DEV_PORT=15242 DIFM_USER_DATA_DIR="$(mktemp -d)" pnpm run dev`. Confirm the printed `http://localhost:15242/` opens. In a disposable sheet, put the text `0012` in A1 and `=2+3` in B1. Confirm A1 retains the leading zeros and B1 displays `5`. If checking the existing chat path, ask “What values are in A1 and B1 on this sheet? Do not edit anything.” No new UI controls or chat commands were added.

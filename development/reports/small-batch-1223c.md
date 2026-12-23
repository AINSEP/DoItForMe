# Small batch 2026-12-23 (branch fix/small-batch-1223c)

Built on `fix/small-batch-1223b`, with origin/main merged in before finishing.

## Part 1: small screen issues

Items 1 to 7 were fixed. Items 1, 2, 5 (tabs and Save field), 6 and 7 were reproduced or confirmed in the built app or by a test failing without the fix. Each new or extended check for these items failed with the source change removed and passed with it.

| Item | Cause | Now |
|---|---|---|
| 1. Typed rename lost | The draft lived in a component that unmounted | Kept per item for as long as the app page is loaded, also after opening another folder or item. Cancel, Escape, saving or closing the folder panel discards it |
| 2. Raw "Failed to fetch" | Rename, deck and signing errors bypassed `operationError` | All three use it |
| 3. Raw ISO due date | The field showed the stored text | Shows a localized date (with time, in this computer's time zone, if one is stored). While the field has focus it shows the stored text, so typing and the kept offset are unchanged |
| 4. Rename error over next row | Fixed row height | The row grows while the error shows |
| 5. PDF sheet | Short sheet; tab bar scrolled sideways | Save field's row stays at the bottom of the sheet. Sheet tabs have less padding and wrap if they still do not fit |
| 6. Audio icon | Only PDF had its own icon | Audio uses the music icon |
| 7. Deck toolbar | Title form with two text buttons was too wide | In the toolbar, Save title and Cancel are icon buttons with the same names, and only the text field shrinks. The new-deck dialog is unchanged |

Screens checked in Chromium at 960 and 760 px, light and dark, before the later merges of origin/main. No screenshots are committed. Before the change the audio icon, deck title form and PDF sheet were looked at; items 1 to 4 were confirmed by the tests failing without the fix rather than by a screen.

## Part 2: type checks with tsrs

- `scripts/tsrs.mjs` is the one place that runs tsrs with `--noEmit --noUncheckedSideEffectImports false`. The desktop `typecheck` script, the package `typecheck` scripts, `typecheck:quick` and `typecheck:tsrs` use it.
- Builds that write JavaScript or declarations still use `tsc`. The TypeScript package stays.
- `typecheck:tsrs` skips three configs that are not projects and that `tsc` rejects too: the two `tsconfig.base.json` files and `development/coverage/tsconfig.json`.
- The trial CI step, its script and its test are removed. Its Oxlint pass was clean and repeats ESLint rules the gates already run, so no Oxlint step was added. Job names, ESLint rules, ratchets and baselines are unchanged.

### Proof the gate fails

One type error was added at a time, then reverted (the script passed again).

| Where | `pnpm --filter difm-desktop run typecheck` | tsrs on the five desktop configs |
|---|---|---|
| Feature (`features/tasks`) | failed, TS2322 (the workspace `tsc -b` build stops it first) | failed, TS2322 |
| Renderer (`App.tsx`) | failed, TS2322 | failed, TS2322 |
| Desktop main (`app-update-check.ts`) | failed, TS2322 | failed, TS2322 |

### Time

Measured on the same 4-core cloud container with workspaces already built, two runs each.

| What | Before (tsc) | After (tsrs) |
|---|---:|---:|
| Five desktop configs | 77 s, 76 s | 2.2 s |
| Whole desktop `typecheck` script, including its builds | 80 s, 79 s | 19 s, 19 s |

The effect on the CI job itself has not been measured.

## Full check

Run after merging origin/main at f1506af6. Every command exited 0.

| Step | Exit | Result |
|---|---:|---|
| `pnpm install --frozen-lockfile` | 0 | no package-age exception |
| `pnpm run gates` | 0 | |
| `pnpm run guards` | 0 | |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm run features:check` | 0 | |
| `pnpm run typecheck:tsrs` | 0 | |
| `pnpm test` | 0 | 1495 tests, 1495 pass, 0 fail, 0 skipped |
| `pnpm run tool-coverage` (all files) | 0 | 177 tests, 177 pass; 527 of 527 executable tools covered, 0 failures |

origin/main then moved to 2f0d0d3c (icon files and one design note). That was merged and `pnpm run gates` passed again; the other steps were not repeated.

## Not done

- No AI evaluation, model run or sign-in. No control was exercised by asking the in-app AI.
- Electron, macOS and Windows were not tested.
- The private lessons tracker is not reachable from the cloud, so these bugs are not recorded in it.

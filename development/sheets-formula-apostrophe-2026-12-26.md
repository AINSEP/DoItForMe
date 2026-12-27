# Sheets: apostrophe in the formula bar (2026-12-26)

Every string was written to the grid as Univer's `FORCE_STRING`, and Univer core puts `'` before that
type in the formula bar and cell editor. No comment or test said why the type was chosen.

Strings are now `STRING`. Grids saved earlier are converted when restored.

## What differs from `FORCE_STRING`

- Text starting with `=` keeps `FORCE_STRING`, so it still shows `'`. As `STRING`, opening it in the
  cell editor and pressing Enter made it a live formula.
- Typing over a number-like text cell (`007` to `008`) in the General format now stores a number, as
  typing into an empty cell does. Text-formatted (`@`) cells stay text.
- By reading Univer's code, not run: setting a number format on such a cell converts it too.

## Checks

The tests are in `features/views-design/src/testing/sheet-export-format.test.ts`. The three new ones
failed before the change. Browser mode with a throwaway data directory: a CSV opened in Sheets shows
`Category` and `007` without `'` in the formula bar and editor. CI step results are in the PR.

## Jini

`@jini-ai/office` 0.7.57 (`dist/spreadsheets/workbook.js`) also writes strings as type 4, so it likely
shows the same apostrophe. Not run in Jini. The app copy was fixed because Sheets still uses it.

## Lessons tracker (not reachable from this run; add the row there)

- root_cause: strings were typed `FORCE_STRING` to stop re-typing, and Univer shows that type as `'`.
- fix: `STRING` except text starting with `=`, in `packages/sheets/src/adapters/workbook.ts`.
- verified_how: tests above and a headless browser check.

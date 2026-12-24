# Jini slides swap (feat/jini-slides-1223)

Built on the published `@jini-ai/office` 0.7.50; nothing is laid over the installed packages.

## What changed for users

The slide screens, saved decks and `deck.*` command ids, inputs and risk levels stay. The engine underneath is Jini's.

- A capture step now times out after 30 s in Electron (was 15 s), with Jini's message. Browser-dev mode has no
  per-step limit now.
- `deck.export` refuses a deck that changed while it was rendering.
- The assistant's PowerPoint export result also counts editable and picture slides.

10 source files (878 lines) are deleted; non-test app code is +302 / −1044 lines. Kept in the app: the command
adapter, plain error messages with the old codes, the 60-slide and 64 MB limits, PowerPoint import, our sanitizer,
slide builder, structured exporter and table persistence. `deck.delete` is left unregistered.

## Saved decks

`slide-saved-decks.test.ts` opens a made-up database twice and compares the schema and every row. A second test runs
every editing command and checks that the schema is unchanged and each stored version fits `main`'s strict format.
The fixture gained the route-alias index and migration row that `main` added.

Going back works. Two one-off checks, not committed, against `main` at `eed1c23a`:
its store code read and rendered all 6 test decks, edited each and undid 42 steps with the schema unchanged; its built
app opened a profile this branch's app had written, listed both decks' slides, saved an edit and undid it.

## Jini 0.7.50 slide rules

`authorize` is connected and runs for each new Library reference the assistant adds. Slides-page requests arrive as
`user`. Undo keeps 20 versions, matching ours. `ownsDraft` and `imageSource.readLink` belong to Jini's document editor,
not slides; `main` already connects both, and its web-image limit (2 MB) is below Jini's 10 MB.

## JINI GAPs, all still open in 0.7.50 (paths under `packages/office/src` in Jini)

1. `slides/static-html.ts:6`, `:18`: the sanitizer empties `<tfoot>`, drops text in SVG links and strips `<abbr>`,
   `<kbd>` and others (probed on the installed package). Our sanitizer and `html.ts` stay.
2. `slides/tools.ts:244`: `deck.delete` is always registered. It deletes for good.
3. `slides/schema.ts:80`, `slides/pptx.ts:90`: no slide-count or export size limit.
4. `slides/reference-access.ts:22`: a layout change does not re-check a reused reference. We check it.
5. `slides/chart.ts:22`: no 24-row limit. We check it.
6. `slides/react/slide-design.ts:126`: chart value labels sit 6px higher than ours. Our exporter and painter stay.
7. `slides.ts`: does not export `OfficeError`; we import it from `./storage`.
8. `slides/tools.ts:26` names `chartType`, which this app does not offer; `:236` reads "style fields are invalid,;".

## Desktop app check

Built Electron app under `xvfb-run`, throwaway profile, save paths set by the test. Passed: create, edit text, change
layout, add an image and a CSV chart, undo, restart and reopen, import a .pptx, export PPTX (4 slides with their text
and chart values) and PDF (4 pages), and Trash a used image (the slide says it is unavailable) and restore it.
Screens at 960 and 760 px, light and dark, showed no overflow or clipping.

Seen, the same on `main`, not changed here:

- Slides has no Redo, only Undo, so redo was not checked.
- Decks cannot be deleted or trashed; the Trash check used a Library image.
- A newly chosen spreadsheet defaults to `A1:B8`; a shorter sheet shows "The range extends outside the worksheet"
  until the range is edited.

## Not checked

macOS and Windows builds, AI evaluation, real engine sign-ins, the system Save dialog, and Jini's own slide tests.

## Checks

Node 24. The installed Chromium build differs from the one Playwright expects, so `PLAYWRIGHT_BROWSERS_PATH` pointed
at a scratch folder mapping the expected name to the installed one.

| Command (on the branch head) | Exit | Counts |
| --- | --- | --- |
| `pnpm run gates` | 0 | |
| `pnpm run guards` | 0 | |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm run features:check` | 0 | |
| `pnpm test` | 0 | 1576 passed, 0 failed, 0 skipped |
| `xvfb-run -a pnpm run tool-coverage` | 0 | 177 passed; 527 of 527 executable commands covered |

# Jini slides swap (feat/jini-slides-1223)

Built on the published `@jini-ai/office` 0.7.57, the version `main` pins; nothing is laid over the installed packages.

## What changes for users

Slide screens, saved decks and `deck.*` command ids, inputs and risk levels stay. The engine underneath is Jini's.

- A capture step times out after 30 s in Electron (was 15 s). Browser-dev mode has no per-step limit.
- `deck.export` refuses a deck that changed while it was rendering.
- The assistant's PowerPoint export result also counts editable and picture slides.
- Three limit messages are now Jini's wording (the limits are unchanged):
  - "A deck can have at most 60 slides. This change would make 61."
  - "The PDF export is N bytes. The limit is M bytes." (now an input refusal)
  - "A slide chart can plot at most 24 rows. The range has 25." (23 when the range has a header row)

## Removed after 0.7.57 covered them

| App copy | Jini entry now used |
| --- | --- |
| 60-slide wrapper | deck store `maxSlides` |
| 64 MB wrapper | `maxExportBytes` on the renderer and commands |
| layout-change reference re-check | built into the engine |
| chart row check | `pointsFrom(…, { maxRows })` |
| `deck.delete` skip | `deckDelete: false` |
| capture-check sentence in the guidance | engine guidance |

From `main`, carried onto the new structure: the `deck.format_html` command, and loading the PowerPoint writer at
first use instead of at startup.

## Needs Jini (paths under `packages/office/src`)

What the app already had is kept for each; no new app version of anything was written.

1. `slides/static-html.ts`: the sanitizer now keeps `<tfoot>`, `<abbr>`, `<kbd>` and SVG link text, but still
   removes the `<address>`, `<cite>`, `<q>`, `<samp>`, `<var>` and `<wbr>` elements (and their classes and styles).
   Our sanitizer and `html.ts` stay.
2. `slides/import-presentation.ts`: not yet equal to the app's importer. On the same file, text with no stated size
   comes out at 16px instead of 24px, text outside placeholders loses the theme font, and a slide without a title
   gets an empty one instead of "Slide N". Its command also takes no chat preview. Our importer stays.
3. `slides/react/slide-design.ts`: chart value labels sit 6px higher than ours. Our exporter and painter stay.
4. `slides/tools.ts`: the `deck.update_slide` description names `chartType`, which this app does not offer (we edit
   the text).

## Saved decks

`slide-saved-decks.test.ts` opens a made-up database twice and compares the schema and every row; runs every editing
command and checks the schema is unchanged; and checks the stored slide and style schemas equal a snapshot generated
from `main`'s code (`test-fixtures/saved-deck-format.json`).

One-off, not committed, against `main` at `e9958d33`: a database edited on this branch was read by `main`'s code:
6 decks, 11 slides rendered, 6 edited, 42 undo steps, schema unchanged.

## Desktop app check

Built Electron app under `xvfb-run`, throwaway profile, light theme: create a deck, designed HTML slide with the
source formatter, save, add slide, undo, export PDF, PPTX (editable text present) and PNG, import a .pptx; 1200 and
760 px. Charts, images, Trash and restart were not clicked through again.

UI: in the slide rail, an unselected white thumbnail has no visible edge (same styles as `main`).

## Not checked

macOS and Windows builds, AI evaluation, real engine sign-ins, the chat hand-check, dark theme, Jini's own slide
tests, and `savant-task.yml` (a paid external job, dispatched only by hand).

## Checks

Node 24. The installed Chromium build differs from the one Playwright expects, so `PLAYWRIGHT_BROWSERS_PATH` pointed
at a scratch folder mapping the expected name to the installed one. `DIFM_GUARD_BASE` was `main` at `e9958d33`.

| Workflow step (on the branch head) | Exit | Counts |
| --- | --- | --- |
| `pnpm run check:quick` | 0 | |
| `pnpm run gates` | 0 | |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm test` | 0 | 1968 passed, 0 failed, 0 skipped |
| `xvfb-run -a pnpm run tool-coverage` | 0 | 562 of 562 executable commands covered |
| Package smoke: unpacked build, asar dependency check, boot | 0 | |
| `xvfb-run -a pnpm run coverage` (manual workflow) | 0 | lines 46.13% |

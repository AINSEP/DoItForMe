# Jini slides swap (feat/jini-slides-1223)

**Do not merge until a Jini version with the slide protections is on npm.** The work was built and tested with
`@jini-ai/office` packed from `AINSEP/Jini`, branch `fix/office-protections`, commit `3c8d57c863`, laid over the
installed 0.7.49. Nothing about that overlay is committed. npm 0.7.49 alone does not have these protections.

## What moved to Jini

The deck store, chart reader, markup and slide ports, PDF/PNG/PowerPoint renderer, Tailwind compiler, slide schema,
slide HTML helpers, route helpers, chat deck spec and every `deck.*` command except `deck.import`.
10 source files (878 lines) are deleted. Non-test app code is +302 / −1044 lines.

Kept in the app, as thin additions in `features/documents/src/tools/slides`: the adapter to our command registry, plain
error messages with the old codes, the 60-slide and 64 MB limits, PowerPoint import (it hands its slides to Jini's
`deck.create`), and `deck.delete` left unregistered. Command ids, input schemas and risk levels are identical to before
(compared one by one). Descriptions differ only by Jini's new note about editable PowerPoint text.

## Saved decks

`apps/desktop/src/main/slide-saved-decks.test.ts` loads a made-up database written by the old code, opens it twice through
the new wiring and compares the schema and every row. It passes on Node 24.24.0 and on Electron 45.8.2's Node.
`@jini-ai/office/slides/sqlite` is not imported. A one-off check (not committed) showed `origin/main`'s store code reads
the 6 decks the new wiring wrote and undoes each one. Draft and history JSON have the same shape.

## JINI GAPs (paths are under `packages/office/src` at 3c8d57c863)

1. `slides/static-html.ts:6` and `:18`: the sanitizer removes `<tfoot>` with its rows and text inside SVG links, and
   strips `<abbr>`, `<kbd>` and others. **Not swapped:** our `adapters/slides/static-html.ts` (the sanitizer) and
   `html.ts` (the builder that calls it) stay, and are listed in `jini-queued.json`.
2. `slides/tools.ts:267`: `deck.delete` is always registered. It deletes for good.
3. `slides/schema.ts:78`, `:82`: no slide-count limit. `slides/pptx.ts:90`: no export size limit.
4. `slides/reference-access.ts:36`: a layout change does not re-check a reference the slide already had. We check it.
5. `slides/chart.ts:26`: no 24-row limit. We check it before calling.
6. `slides/react/slide-design.ts:126`: chart value labels sit 6px higher than ours, so our structured exporter
   (`react/slides/export.ts`) and preview painter stay.
7. `slides.ts`: does not export `OfficeError`; we import it from `./storage`.
8. `slides/tools.ts:26`: guidance names `chartType`, which this app does not offer. `:236`: the `deck.set_style`
   description reads "style fields are invalid,;".

## Behaviour that changed

- A capture step now times out after Jini's 30 s in Electron (was 15 s), with Jini's message. Browser-dev mode has no
  per-step limit now.
- `deck.export` refuses if the deck changed while it was rendering.
- The assistant's PowerPoint export result also counts editable and picture slides.

## Jini's own slide tests

With only `@jini-ai/office` and its dependencies built, 6 of 106 fail, all in `tests/slides-editor.test.ts`
(first: `Cannot find package '@jini-ai/ui/sortable' imported from .../packages/agent-plugins/office/slides/mount.tsx`).
After also building `@jini-ai/ui`, 106 of 106 pass. One passing test prints
`ReferenceError: requestAnimationFrame is not defined` from `packages/ui/src/features/sortable/react/announce.ts:52`.

## Screens

Before and after, at 960 and 760 px, light and dark, in browser mode: list, open, edit, rename, style guide, chart
slide, HTML slide, reorder, present, markup, PowerPoint import, and PDF, PPTX and PNG export. 52 screen states each side.
Differences: the random Library id shown under a chart, and 1 intensity level on 2–3 markup pixels. Exported PNG pixels,
PDF pages and PPTX entries are identical. A separate Electron run exported PDF, PNG and PowerPoint with editable text.
Not run: macOS and Windows builds, AI evaluation, real engine sign-ins.

## Checks

Run with the overlay in place, on the branch with `main` merged in. All exit 0.

| Command | Result |
| --- | --- |
| `pnpm run gates` | exit 0 |
| `pnpm run guards`, `guards:fixtures`, `features:check` | exit 0 |
| `pnpm test` | exit 0, 1479 passed, 0 failed, 0 skipped |
| `pnpm run tool-coverage` | exit 0, 177 tests passed, 527 of 527 executable commands covered |

The last merge added only a report file, so tests and tool coverage were not run again after it.

Tests: none deleted as a file and none skipped. The three PowerPoint timeout tests now drive Jini's Electron capture,
with its message. New: `slide-commands.test.ts` (8) and `slide-saved-decks.test.ts` (4).

Parity: `check-route-tool-parity.ts` now reads the deck command ids by registering them, since their source is in Jini.
`tools:check` and tool coverage needed no changed entries.

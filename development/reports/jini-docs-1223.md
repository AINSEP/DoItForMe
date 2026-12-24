# Jini's document editor, notes screen and Word and PDF writers (2026-12-23)

Branch `feat/jini-docs-1223`. **Do not merge until a Jini version with the fixes in
`AINSEP/Jini` branch `fix/office-protections` (commit `7e24ac8dc5`) is on npm.** Every check below ran with
`@jini-ai/office` and `@jini-ai/file-processor` packed from that commit copied over the installed 0.7.49
files. Nothing about that overlay is committed. CI installs the published 0.7.49, so it does not check what
was checked here.

## What changed

| Part | Now from Jini | Deleted |
| --- | --- | --- |
| Editor | `@jini-ai/office/docs/tiptap`, `@jini-ai/canvas/document-editor` | `packages/editor` |
| Writers, reader | `@jini-ai/office/docs`, `docs/docx`, `docs/print`, `@jini-ai/file-processor` | app Word and PDF writers, `word-worker` |
| Notes screen | `@jini-ai/office/notes/react` | seven app components and `notes.css` |

Deleted files: 30, 2,462 lines. Product code overall (no tests, lockfile or `development/`): about +770, -2,800.
Removed direct dependencies of views-design: `sanitize-html`, `turndown` and four `@types` packages.
`mammoth`, `html-to-docx`, `html-to-pdfmake` and `pdfmake` stay: they are peers Jini needs.

Saved documents: no table or migration changed. `apps/desktop/test/editor/saved-documents.test.ts` was written
and passed against the old editor first, then against Jini's: opening writes nothing, saving unchanged writes
nothing, undo restores the exact bytes, and a pending suggestion and its history are kept.

## Jini's own tests at `7e24ac8dc5`

Office docs files: 7 files, 20 tests passed. File-processor Word, PDF, reader and page setup files: 6 files,
84 tests passed. No failures.

## Jini gaps (file and line at `7e24ac8dc5`)

1. `office/src/docs/editor/document.tsx:101` `ImageUpload` has no size limit. The app keeps 2 MB with a capture handler.
2. `office/src/notes/react/NotesPage.tsx:22` never shows that a search result was cut, and has no empty-list hint. Added through app ports.
3. `office/src/notes/react/QuickNoteDetails.tsx:35` typed tags replace a tag the assistant added meanwhile. The app adds it back.
4. `office/src/notes/react/QuickNoteDetails.tsx:65` "Note details saved." is not translated. **Spanish shows English here; not fixed.**
5. `file-processor/src/read/docx-html.ts:5` the writers drop `section` and `nav` with their text. The app unwraps them first.
6. `office/src/docs/word-page.ts:58` imports header and footer lines as paragraphs, which `word-extensions.ts:64` moves into the body. The app joins them.
7. `file-processor/src/write/pdf-html.ts:22` the PDF font has no checklist glyphs, so ticks are blank in PDF. The old writer showed no tick state either.
8. `office/src/docs/editor/images.tsx:19` the image placeholder text is never translated or filled in (`Loading {label}…`). Same as before.

### English editor text that cannot be translated

Link form (Link URL, Apply link, Remove link, its error), Find and replace fields and messages, word and
character count, Font and size fields, alignment names, line spacing names, colour names, table of contents,
footnote and comment forms, Page setup fields, Zoom, Spellcheck, the slash menu, "Emoji", "Special characters",
"Choose image" and upload errors, "Page break". The old editor did not translate these either. Toolbar buttons,
menus and the image address form are translated, and have Spanish now.

## Behaviour to know about

- **The Notes page cannot be reached in the app: `#/notes` redirects to Docs, on `main` too.** It is replaced
  and tested, but no one sees it. Its "Open unsaved draft" is therefore out of reach as well. A failed save
  from the Library's note editor shows a notice with "Copy draft text".
- `suggestAgentEdits` and `ownsDraft` are options of `createDocCommands`, which this task said not to adopt.
  The app's command layer already does both. As before, an assistant edit to an **open** document changes the
  unsaved text rather than filing a suggestion, and `doc.undo` takes back a pending suggestion instead of
  refusing. Jini's commands treat an open document the same way.
- A changed note now saves when left or when the window closes. Quit closes the window first, so the save runs
  while the services are up. If the save fails, the first quit is held and a second one quits.
- Print preview starts the first line a few pixels higher than before.

## Tests moved or deleted

- Deleted with `packages/editor`: `toolbar.test.ts` (Jini: `canvas/src/document-editor/document-editor.test.tsx`
  for `menuShift`, `core` `template-i18n.unit.test.ts` for interpolation) and `typeface.test.ts`
  (Jini: `office/tests/docs-editor.test.ts`).
- `legacy-word.test.ts`: the reader no longer takes a host process, so the assertion that `.doc` never forks
  one is gone. The four behaviour assertions are unchanged.
- `document-images`, `quick-note-details`, `theme-roles`, `jini-core-dependencies`: moved to the new names.
  The long-tag refusal is now checked where it is made, in `notes-screen.test.ts` too.

## Checks

Run on the branch with `main` at `1bea7d5f` merged in, with the overlay.

| Command | Exit | Count |
| --- | --- | --- |
| `pnpm run gates` | 0 | lint, typecheck, build, parity, guards, playbook |
| `pnpm run guards` | 0 | no new or raised findings; allowances for deleted files lowered |
| `pnpm run guards:fixtures` | 0 | |
| `pnpm run features:check` | 0 | |
| `pnpm test` | 0 | 1,527 tests (151 + 680 + 696), 0 failed |
| `pnpm run tool-coverage` | 0 | 177 tests, 0 failed; catalog 647, covered 527, unavailable 120, failures 0 |

`embedded-limits.test.ts` (2 tests) was added after the `pnpm test` run and passed on its own.

## Not done

- No screenshot of the task draft or the Library note editor: both need data only the assistant or an older
  library makes. The Notes page cannot be opened. These three are covered by DOM tests only.
- Looked at, before and after, at 960 and 760 px, light and dark: open, type, format, table, image menu, link
  menu, suggestion bar, export menu, print, quick-note panel. Word and PDF exports downloaded from both.
- No Electron run, AI evaluation or sign-in.

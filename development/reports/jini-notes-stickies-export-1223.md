# Jini notes storage, stickies and export (2026-12-23)

Notes and sticky storage and logic, the sticky screens and the `office.export` action now come from
`@jini-ai/office` 0.7.49. No Jini change, no package-age exception, no AI evaluation, no sign-ins.

## Saved data

Jini's notes schema and `sticky` column migration match ours statement for statement. There is no data
move and no table rewrite, and no app migration id or checksum changed.
`apps/desktop/src/main/notes-saved-data.test.ts` builds a database from a frozen copy of the old schema
with made-up rows, opens it twice through the new wiring, and compares every row and reads every note,
link, search hit, sticky and Trash entry. It passed against the old stores before they were replaced.

## Deleted

13 files, 749 lines:

| File under `features/notes-office/src` | Lines |
| --- | --- |
| `core/notes.ts`, `core/stickies.ts`, `core/storage.ts` | 60, 109, 9 |
| `adapters/sqlite.ts`, `adapters/stickies.ts`, `adapters/notes-migration.ts` | 62, 36, 33 |
| `react/stickies/StickiesBoard.tsx`, `StickyEditor.tsx`, `StickyWindow.tsx` | 137, 85, 15 |
| `react/stickies/ports.ts`, `stickies.css` | 45, 99 |
| `testing/memory.ts`, `testing/sqlite.ts` | 37, 22 |

`tools/office-export.ts` was rewritten around Jini's action, and the unused note storage contract helper
left `testing/contracts.ts`; its assertions are now in `notes-jini.test.ts`, which runs.
`embedded-exports.ts` holds only the PDF, Word, Markdown and HTML writers, so nothing was removed from it.
`development/jini-queued.json` listed none of these modules, so it is unchanged.

## What Jini lacked, and the small piece kept

- Field limits, the 120,000 character append limit and the 50 result cap on list, search and backlinks.
- A cap of twelve search words (Jini searches them all).
- To-do type, shortened text and the 40 link limit when a sticky is converted.
- A length cap in the sticky text box, and the drag area of the frameless pinned window.
- Styling hooks: a stylesheet maps Jini's tokens and classes, and the app's button maps Jini's button classes.
- A sticky entry without side effects: importing it loads `react-dom`. One test now imports after its DOM exists.
- Writers that keep web links (the app's writers are plugged into Jini's export ports).

## Behaviour notes

- A person's `office.export` now returns the accepted text while suggestions are pending. Before, the
  command refused the person too. The export buttons are still disabled then, and the assistant is still refused.
- Only the pinning refusal was a `CommandRefusal` among the note and sticky errors, and it still is. The other
  Jini errors carry the same texts as before and stay plain errors, so their codes did not change either.
- The notes screen stays the app's own; only its note types come from Jini.

## What ran

| Check | Result |
| --- | --- |
| `pnpm run gates` | exit 0 |
| `pnpm run guards` | exit 0 |
| `pnpm run guards:fixtures` | exit 0 |
| `pnpm run features:check` | exit 0 |
| `pnpm test` | exit 0: 151, 672 and 663 tests passed |
| Tool coverage (all files) | exit 0: 527 of 527 executable tools covered, 0 failures |

Screenshots of the sticky board, a draft, the Trash confirmation and the pinned window at 960 and 760 px,
light and dark, matched the old screens pixel for pixel (taken before the base branch's brighter yellow,
which was then carried into the new stylesheet and checked in both themes).

By hand in the built browser app: create, edit, tag, link, search, trash and restore a quick note; create,
colour, move, convert, trash and restore a sticky; export a document to PDF and Word and a spreadsheet to
Excel, and open the files (web links kept). Pinning was checked in the built desktop app under a virtual display.

## Not run

- Chat with a real engine, and AI evaluations.
- macOS and Windows windows, packaging and signing.
- The notes page component has no entry in the browser app's navigation, so notes were exercised as quick notes in Docs.

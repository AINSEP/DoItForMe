# Jini slides swap

Built on the published `@jini-ai/office` 0.7.60, the version `main` pins; nothing is laid over the installed packages.

## What changes for users

Slide screens, saved deck tables and `deck.*` command ids, inputs, approval cards and risk levels stay. The engine
underneath is Jini's. `deck.delete` is not registered.

Saved decks are not rewritten or converted. They open as they are.

- A 4:3 PowerPoint file now keeps its proportions, with bands at the sides. It used to be stretched to 16:9.
- An imported slide without a title is named from its first text, then "Slide N".
- Tables in an imported file still become plain paragraphs.
- The slide sanitizer now keeps the words inside more passive wrappers (`font`, `details`, `label` and similar),
  dropping only the wrapper. Scripts, frames, forms' fields and links are removed as before.
- Browser-dev mode can now keep PowerPoint text editable, as the desktop app does.
- The slide frame's class is now `jini-office-slide` (was `difm-slide`). No app style selects either.
- Three commands arrive with 0.7.60: `deck.find`, `deck.replace_text` and `deck.duplicate`. The assistant's Library
  file checks apply to them, and `deck.undo` reverts a replacement.
- `deck.export` refuses a deck that changed while it was rendering.
- Messages for the 60-slide, 64 MB, 24-row, oversized imported slide and capture time limits use Jini's wording.
  The oversized-slide message no longer names the slide number.

## Now from Jini

| App copy removed | Jini entry used |
| --- | --- |
| deck store, commands, renderer, exporter, Tailwind compile | `@jini-ai/office/slides`, `/slides/tools`, `/slides/pptx` |
| sanitizer and slide document builder | `/slides/html` `sanitizeSlide`, `sanitizeStyle`, `createSlideDocuments` |
| PowerPoint importer | `/slides` `importPresentation` through the `deckImport` port |
| structured PDF, PPTX and PNG exporter | `/slides/react` `renderDeck` |
| browser capture and screenshot port | `/slides/capture` `createBrowserSlideCapture` |

Each capture step keeps `main`'s 15-second limit (`timeoutMs`).

`deck.import` keeps `main`'s replies (the deck or its outline, with a notice), built from Jini's `deck.import` and
`deck.get`.

## Still in the app

- `react/slides/slide-design.ts` draws the on-screen preview. Jini does not export `themes`, `makeScene` or
  `drawScene`, or a preview component that works without its own editor. The two drawings are the same today for
  every layout this app can make.
- JINI GAP: export the structured slide preview (`makeScene`, `drawScene`, `themes`) from `@jini-ai/office/slides/react`.

## Saved decks

`slide-saved-decks.test.ts` opens a made-up database twice and compares the schema and every row, runs every editing
command and checks the schema is unchanged, and checks the stored slide and style schemas equal a snapshot generated
from `main`'s code (`test-fixtures/saved-deck-format.json`).

`saved-decks-from-main.json` is a second database, written by `main`'s own store, review markup and address
migrations with every layout. The branch opens and draws it twice without changing a row.

One-off, against `main` at `18b6ab25`: every slide of that database drew the same HTML on `main` and on the branch,
apart from the frame class. The branch then edited it and added a deck, and `main`'s code read and drew all of it.

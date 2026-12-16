# PDF signing panel: narrow rail and zoom scrolling (2026-12-16)

Item 14 of the Savant overnight fix list (repeat of owner request #175). Base: `main` (`eef05dae`).

## What changed

- `features/library-media/src/react/files/ViewerSheet.tsx` + `viewer-sheet.css`: new opt-in
  `variant="rail"`. The rail floats over the viewer's inline end instead of stacking under it, so the
  document keeps its full size. It is collapsible from its own handle (a slim 52 px strip remains
  when closed) and the Sign toolbar button toggles it. Styles use the existing theme tokens
  (`--surface`, `--border`, `--shadow-md`, `--space-*`, `--jini-space-*`); no literal colors.
- `features/documents/src/react/pdf/PdfFile.tsx` + `ports.ts`: the signing PDF sheet uses the rail;
  read-only PDFs and the non-PDF Files inspector keep the bottom sheet.
- `features/documents/src/react/pdf/pdf.css`:
  - The rail reserves its width in the PDF toolbar so the Sign/toolbar controls are never covered.
  - The page stage is a column flex container and pages are `flex: none`. Auto margins centre a
    page that fits and resolve to zero once it is wider than the stage, so a zoomed page overflows
    to the inline end and is reachable by scrolling instead of being clipped by a negative margin.

## Five Whys

1. Why did the panel still take half the Viewer? It was an in-flow bottom sheet sized as a
   percentage of the viewer height (40% initial, up to 75%), so opening Fields/Signers/Sign shrank
   the PDF area.
2. Why a bottom sheet? The 12-09 "one bottom sheet" pass unified the signing panels and file
   details into a single in-flow sheet to avoid two panels.
3. Why is that wrong for a PDF? A PDF page is portrait and the viewer is landscape, so height is the
   scarce dimension for the page; a narrow rail on the inline end costs far less.
4. Why did the earlier fix not settle it? The audit marked #175 LIKELY DONE from a browser pass with
   no before/after screenshots, and no test asserted the panel's footprint or zoom scroll reach.
5. Why could zoom clip? The stage was a block scroll container; a page wider than the stage with
   `margin-inline: auto` gets a negative inline-end margin, which can be excluded from the
   scrollable overflow, leaving the right edge unreachable.

**Root + Layer: App.** The Viewer's tool panel was laid out as an in-flow, height-percentage sheet,
and the PDF stage centred an over-wide page with auto margins, so the document was resized by the
panel and its zoomed width was not fully scrollable.

## Verification

- `features/library-media/src/testing/ViewerSheet.test.tsx`: existing sheet test plus a new rail
  test (open, collapse from the handle, remount restores the persisted collapsed state, reopen). 2 passed.
- `features/documents/src/testing/PdfSigningWorkspace.test.tsx` (new): the Sign toolbar toggle
  opens and closes the panel, writes `panelOpen` to the persisted view, and a remount restores both
  the open and closed states. 1 passed.
- `pnpm run check:quick` (Oxlint, tsrs on both changed feature packages, changed-file guards): passed.
- Chromium layout probe (local, not committed) for the stage at 100/125/150%: at 125/150% both
  margins are 0 and the page's right edge is reachable at max scroll; the rail measures 270 px wide
  at a 900 px viewer, 52 px collapsed, full height, and keeps toolbar controls clear.

## Not verified

- Before/after screenshots at 125% and 150% are still needed: a Claude hand-check in the running app.
- Full Electron layout, the real Jini TabBar inside the rail, and every rail tab (Details/Labels/
  Actions) were not hand-checked in a browser run.

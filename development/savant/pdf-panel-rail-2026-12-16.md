# PDF signing panel: narrow rail and zoom scrolling (2026-12-16)

Item 14 of the Savant overnight fix list (repeat of owner request #175). Base: `main` (`eef05dae`).
Review follow-up: the first rail draft still covered the document's inline end (even collapsed) and
its test simulated persistence.

## What changed

- `features/library-media/src/react/files/ViewerSheet.tsx` + `viewer-sheet.css`: new opt-in
  `variant="rail"`. The rail sits at the viewer's inline end instead of stacking under it, so the
  document keeps its height. It is collapsible from its own handle (a slim 52 px strip remains when
  closed) and the Sign toolbar button toggles it. The layout now **reserves the rail's footprint**
  (`padding-inline-end`: the collapsed strip or the open panel width) so the document and its
  scrollbar are never underneath it; the toolbar no longer needs its own inset. Styles use the
  existing theme tokens (`--surface`, `--border`, `--shadow-md`, `--space-*`, `--jini-space-*`); no
  literal colors.
- `features/documents/src/react/pdf/PdfFile.tsx` + `ports.ts`: the signing PDF sheet uses the rail;
  read-only PDFs and the non-PDF Files inspector keep the bottom sheet.
- `features/documents/src/react/pdf/pdf.css`: the page stage is a column flex container and pages
  are `flex: none`. Auto margins centre a page that fits and resolve to zero once it is wider than
  the stage, so a zoomed page overflows to the inline end and is reachable by scrolling instead of
  being clipped by a negative margin.

## Five Whys

1. Why did the panel still take half the Viewer? It was an in-flow bottom sheet sized as a
   percentage of the viewer height (40% initial, up to 75%), so opening Fields/Signers/Sign shrank
   the PDF area.
2. Why a bottom sheet? The 12-09 "one bottom sheet" pass unified the signing panels and file
   details into a single in-flow sheet to avoid two panels.
3. Why is that wrong for a PDF? A PDF page is portrait and the viewer is landscape, so height is the
   scarce dimension for the page; a narrow rail on the inline end costs far less.
4. Why did the first rail draft still obscure the document? It only reserved the open rail's width,
   and only in the toolbar; the stage and the collapsed 52 px strip still sat under the panel.
5. Why could zoom clip? The stage was a block scroll container; a page wider than the stage with
   `margin-inline: auto` gets a negative inline-end margin, which can be excluded from the
   scrollable overflow, leaving the right edge unreachable.

**Root + Layer: App.** The Viewer's tool panel was laid out as an in-flow, height-percentage sheet,
and the PDF stage centred an over-wide page with auto margins, so the document was resized by the
panel and its zoomed width was not fully scrollable.

## Verification

- `features/library-media/src/testing/ViewerSheet.test.tsx`: existing sheet test, the rail test
  (open, collapse from the handle, remount restores the persisted collapsed state, reopen) and a new
  CSS contract test (the layout reserves the rail inset; the collapsed strip is reserved too; the
  open panel reserves its full width; the collapsed rail is exactly that strip). 3 passed.
- `features/documents/src/testing/PdfSigningWorkspace.test.tsx` (new): renders the signing workspace
  against the **real view store** behind `pdf.set_view` (`createViews`) through `usePdfView`, with a
  real `PdfViewer`. The panel toggle writes to and remounts from that store; zoom in/out/fit writes
  zoom and drives the stage's `--pdf-scale`, and the pdf.css contract keeps the stage a scroll
  container and the page `flex: none` with auto margins that collapse on overflow. 2 passed.
- `pnpm run lint:quick` (Oxlint on changed files): passed.
- Chromium layout probe (local, not committed) at 900 px viewer, 150% zoom: open rail 270 px,
  collapsed 52 px; the rail's left edge equals the stage's right edge in both states (630/848 px),
  and at maximum scroll the page's right edge stays clear of it (599/817 px). The stage scrollbar
  is left of the rail, not under it.

## Not verified

- Before/after screenshots at 125% and 150% are still needed: a Claude hand-check in the running app.
- Full Electron layout, the real Jini TabBar inside the rail, and every rail tab (Details/Labels/
  Actions) were not hand-checked in a browser run.

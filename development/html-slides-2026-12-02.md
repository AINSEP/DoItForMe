# HTML slides (Slides › Designed layout) — handoff, 2026-12-02

Branch `claude/html-slides` (worktree `DoItForMe-slides`). Status: **core built, partly hand-checked; stopped at the context limit.** A fresh agent continues from "Remaining".

## Done (commits on claude/html-slides)
- `reveal.js` 6.0.2 (MIT), pinned exactly in apps/desktop. npm re-sorted the dependency list in package.json; nothing else in it changed.
- Contracts (`contracts/slides.ts`): new layout `html` {html, section, footnote, chrome}; deck `style` = Design `styleGuide` + `header`/`footer` HTML (`deckStyle`, `defaultDeckStyle`, `deckStylePatch`); `deck.create` takes `style` (an empty deck is allowed when a style is given); add_slide `index`; new edits `move_to`, `duplicate_slide`, `set_style`; UI request types `markup_save`, `capture`, `render_export` routed to `slides.*` (`slidesCommandIds`).
- `contracts/slide-html.ts` (shared by main and renderer): slide composition (header + body + footer, `{{page}} {{total}} {{deck}} {{title}} {{section}} {{source}}`, `data-section` → `data-current="true"`, `LIB:<uuid>` images inlined), the offline slide CSP, and the print document (one page per slide). Older layouts inside an HTML deck render as a plain title and text page.
- Main (`main/slides/`):
  - `store.ts` sanitizes every HTML slide and header/footer with the Design sanitizer, whatever path writes them.
  - `html.ts` compiles Tailwind v4 for the deck (Design `compileScreenCss`, style tokens and fonts), caches inlined Library images, and exports PDF/PPTX into Library (`source: slides-export`).
  - `render.ts` + `render-hosts.ts`: rendering over the Chrome DevTools Protocol. Electron uses a hidden offscreen window in its own partition plus `webContents.debugger`. Browser mode uses Playwright's bundled `chrome-headless-shell` (or `DIFM_CHROMIUM_PATH`, never Google Chrome). It is one shared process that closes after 60 s idle; sends time out after 60 s. PDF: `Page.printToPDF`, vector with selectable text, 960×540 **pt** pages (13.33×7.5 in), one page per slide. PPTX: 2× slide PNGs plus speaker notes, through pptxgenjs in main.
  - `html-tools.ts` commands: `slides.html.add` (position), `slides.html.update`, `slides.style.set`, `slides.capture` (MCP image; `markup: true` returns the owner's markup and note), `slides.slide.arrange` (move/duplicate/remove), `slides.export` (pdf/pptx → Library). UI-only: `slides.capture.image`, `slides.markup.save` (SQLite `office_slide_markups`).
  - `guidance.ts`: deck craft guidance (returned by deck.create/deck.get for HTML decks) plus a pointer added to `deckGuidance`. `deck.create` with a style opens `slides/<id>` in the app.
  - `ipc.ts` adds `render` (compiled CSS and images) to owner-facing deck replies.
- Parity: `ipc difm:decks:request` lists the six AI `slides.*` commands. `npm run parity` reports 0 errors.
- Renderer (`pages/slides/`): `HtmlSlide.tsx` (`<iframe sandbox="">` srcdoc scaled to fit) for the stage, filmstrip thumbnails, chat embed and presenter. Inspector fields: section, source line, header/footer toggle, HTML. `HtmlDeckTools.tsx` adds a **Style guide** dialog (Design colour/shape fields plus header/footer HTML) and **Mark up slide** (Jini `AnnotationCanvas`; the snapshot comes from main's render; Send saves the markup and puts a revision request in the assistant composer). Filmstrip has a new **Duplicate slide** button. The Theme picker is hidden for HTML decks. Empty decks show a "being built" state. Export for HTML decks goes through main (`downloadRendered`). `RevealPresenter.tsx` + `reveal-document.ts` + `reveal-frame.js` run reveal.js in a `sandbox="allow-scripts"` srcdoc frame. Each slide is a nested script-free frame. Control uses reveal's postMessage API, with buttons, keys, Presenter view (next slide, notes, timer), audience view and Full screen (`requestFullscreen` on the frame). Spanish strings added.
- CSP: the inherited app policy allows only the two presentation scripts, by sha256, in both `vite.config.mts` (build policy) and `web-host/vite-renderer.ts` (the browser-mode header). `optimizeDeps.exclude: ['difm-reveal-umd']` stops Vite's dev optimizer from rewriting the raw script, which changed its hash.

## Gates
`npm run gates` passed (exit 0) on commit 3d69a49 (before the late fixes below). The last edits (PDF pt size, Chromium reuse, CSP hashes, optimizeDeps exclude, web-host header) passed main/renderer `tsc` and eslint, but the full gates were **not re-run**. Run `npm run gates` first.

## Hand-check so far (browser mode, port 5213, throwaway data dir in the session scratchpad, headed bundled Chromium 1228 via CDP 9333)

| Check | Result | Evidence |
|---|---|---|
| Codex 6.2 Sol: "make a 6-slide investor update deck for a matcha café chain with revenue numbers, a chart and a timeline" | **Pass.** About 3 min. deck.create(style) → 6× slides.html.add → 6× slides.capture → slides.export(pdf). Quality is high: serif display type, KPI cards, bar chart with values, a 4-step timeline, consistent header/footer. The one failed tool was Jini `check_messages`, not a slides command | `development/html-slides-2026-12-02/codex-contact.png`, `10-codex-deck-editor.png` |
| Editor: thumbnails as rendered HTML, stage, inspector, chat embed | Pass | `10-codex-deck-editor.png` |
| PDF via agent export (Library) | Pass: 6 pages, selectable text. The page size was then 720×405 pt; it is now fixed to 960×540 pt, **re-verify** | `codex-contact.png` (rendered with PyMuPDF) |
| reveal.js presenting | **FAIL before the CSP fix; not re-tested.** The inherited policy blocked the inline scripts. Fixed in code (hashes plus the web-host header plus the optimizeDeps exclude); needs a dev-server restart and a re-run | — |
| Claude Code Tovu recreation (13 slides) | NOT RUN. Note: the Tovu PDF is **image-only** (13 full-page 3840×2160 PNGs, no text). The AI needs the page images: attach `tovu/page-XX.jpg` (1280×720) to the chat or import them into Library | — |
| Markup → revision, style guide restyle, PPTX export, UI PDF/PPTX buttons, duplicate/move/remove | NOT RUN | — |
| Electron (`npm run desktop`) render path: offscreen window plus debugger, file:// CSP for the presenter | NOT RUN | — |

## Remaining (next agent)
1. `npm run gates`; commit any fixes.
2. Restart the browser-mode server. Stop the processes by exact PID: npm, then launch-dev, then `dist/web/web-host/index.js`. Re-run the presenter check: next/prev, keys, reveal controls, notes, Presenter view toggle, Full screen. Expect no CSP errors.
3. Claude Code: switch the composer engine, attach the 13 page JPGs (or import them to Library), and prompt "Recreate my Tovu pitch deck from /Users/la/Desktop/tovu-pitch-deck.pdf as a 13-slide deck". Then render both decks and build side-by-side images (original vs recreated) into `development/html-slides-2026-12-02/`.
4. Markup → revision, Style guide restyle (all slides change), UI Export PDF (check pages with PyMuPDF: 960×540 pt, text selectable) and PPTX (open it with python-pptx or unzip and check the notes), Duplicate/Move/Remove.
5. Electron smoke test: `xvfb`-free on macOS. Run `npm run desktop` with a temp `--user-data-dir` and DIFM data dir, then check that slides.capture and export work through the offscreen window.

## Decisions
- Rendering for capture/export lives in main over CDP, not html2canvas: the export matches Chromium exactly, and the AI can capture without the deck being open.
- Old-layout decks keep their canvas renderer, Presenter and pdf-lib/pptxgenjs exports untouched.
- Images in HTML slides are `LIB:<uuid>` Library images, authorized per chat like image slides.

## Warnings
- Main and browser-mode `chrome-headless-shell` processes leaked in the first run, because the old code used one process per render with SIGTERM. That is fixed (shared process, SIGKILL, exit hook). Check with `pgrep -fl chrome-headless-shell` after a run.
- The packaged app (file://) path for the presenter is untested. It relies on hash-allowed inline scripts, so it does not depend on the origin.
- Text buttons were used to match the existing Slides toolbar. The owner prefers icon buttons with tooltips; consider converting the toolbar as a whole.

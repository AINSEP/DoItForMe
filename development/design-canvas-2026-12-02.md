# Design canvas (Studio › Design) — handoff, 2026-12-02

Status: PARTIAL. Backend and renderer UI are built, and `npm run gates` passes. The hand-check is half done: the Codex runs pass, and the Claude Code runs and several owner flows have not been run. The second agent stopped at its context budget. See "Pass 2" below.

## Done (committed on claude/design-canvas)
- Deps in apps/desktop (exact): @excalidraw/excalidraw 0.18.1, tailwindcss 4.3.5, html2canvas-pro 2.6.6, fflate 0.8.2 (all MIT; new transitive licenses MIT/ISC/Apache/BSD only).
- `src/contracts/design.ts`: schemas, frame sizes (phone 393×852, tablet 834×1194, desktop 1440×900), style guide, `designRequest` union (type `screen-add` → command `design.screen.add`), `DesignBridge`.
- `src/main/design/`:
  - `store.ts` SQLite (design_boards/screens/assets/markups), shared Trash collection `designBoard` (marker rows, children purged on purge).
  - `tailwind.ts` compiles Tailwind v4 locally (`compile()` + index.css, no CDN); style guide → `@theme` tokens (bg-primary, text-ink, border-line, bg-canvas, bg-surface, font-display/body, rounded-card/control/pill, --spacing); DM Sans / Space Grotesk inlined as data-URI woff2.
  - `html.ts` sanitizer: fragments only; strips scripts/frames/link/meta/handlers/javascript: URLs; remote img/css → blocked with warnings; remote hrefs → `#`; `asset:<uuid>` tokens for placed images.
  - `layout.ts` auto-placement (row per device), sketch item resolution (arrows keep screenId refs).
  - `capture.ts` design.screen.capture returns MCP image content (`{content:[{type:'image',...},{type:'text'}]}`); waits up to 30 s for the open board to render a fresh thumbnail; `markup: true` returns the owner's latest markup image + notes.
  - `images.ts`/`place-image.ts` image place from LIB: ref (authorized per chat), https URL (fetched in main, 8 MB cap), screen capture or data URL; normalized with sharp; stored as data URLs.
  - `export.ts`/`jsx.ts` zip (fflate) of standalone HTML pages or one React component per screen (parse5 HTML→JSX) + compiled Tailwind; saved to Library (`source: design-export`); user callers also get zipBase64.
  - `guidance.ts` short pointer (all turns) + full "beautiful design" craft guidance (board reads, Design page turns).
  - `tools.ts` commands: design.board.create/list/open/get(ui)/rename/delete, design.style.set, design.screen.add/update/duplicate/remove/capture, design.sketch.add, design.image.place, design.annotate, design.export, ui-only design.layout.save/thumbnail.save/markup.save. `ipc.ts` + wiring in `local-services.ts` (navigate to `design/<id>` on create/open by the agent).
- Contracts/policy: `workspace-context` page `design` (record id from `#/design/<id>`), assistant object kind `design` {id,title,screens[]}, turn policy editor target `design` (craft guidance), `desktop-chat-main` pointer guidance, preload + browser bridge `design`.
- Parity: `ipc difm:design:request` (all AI commands) and `ipc difm:design:changed`. `npm run parity` = 0 errors. `tsc -p tsconfig.main.json` clean.
- Renderer helpers started in `src/renderer/pages/design/`: routes.ts (panel, not yet in DIFM_PANELS), live-design.ts, screen-store.ts, screen-document.ts, capture.ts (html2canvas in hidden `sandbox="allow-same-origin"` frame).

## Remaining (next agent)
1. Add `designPanel` to `DIFM_PANELS` (renderer/nav/panels.ts) and a `route /design` parity entry; App.tsx `renderDesignPage` like `renderSlidesPage` (lazy DesignPage, bridge.design).
2. DesignPage: board list (create/rename dialogs, delete → Trash) and BoardView.
3. BoardView plan (decided): Jini `SketchEditor` with a custom `dependencies.engine` that wraps `realSketchEditorEngine.Excalidraw` to add `validateEmbeddable` (accept `https://screen.difm.invalid/<id>`), `renderEmbeddable` (ScreenFrame: `<iframe sandbox="" srcDoc={screenDocument(...)}>` scaled to element width + SVG overlay for `screen.marks`), intercept `excalidrawAPI` and `onChange` (selection → `selectAssistantObject({kind:'design',...})`). Screens = embeddable elements (id = screen id; build from a rectangle skeleton via `convertToExcalidrawElements` then set `type:'embeddable'`, `link`, transparent stroke) + grouped title text. AI marks (`board.marks`) converted to Excalidraw elements only when their id is not in the scene (notes = yellow rectangle with label, fontFamily 2; arrows computed edge-to-edge with startBinding/endBinding to screen ids and boundElements on screens; images via `api.addFiles` from board.assets). Push updates with `api.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER })`; re-apply DB position only when a screen's revision changed. Debounced `layout-save` (positions of embeddables + all non-screen elements as `sketch`). Auto-capture stale screens (thumbnailRevision !== revision) with `capture.ts` → `thumbnail-save`. Why embeddables: Excalidraw gives pan/zoom/select/drag/arrow binding for free; canvas marks render under embeddable DOM, so per-screen AI marks are an SVG overlay inside ScreenFrame.
4. Toolbar icon buttons with t() tooltips: back, rename, style guide dialog (design.style.set), add image (file → image-place dataUrl), mark up selected screen (MarkupDialog with Jini `AnnotationCanvas`, port.captureSnapshot = capture.ts, onSubmit → markup-save then insert "Update screen … using my markup (design.screen.capture with markup true)" into the dock), export HTML / React (download zipBase64), open assistant (`window.dispatchEvent(new Event('difm:office-assist'))`).
5. ChatPanel: listen for a window event (e.g. `difm:assistant-compose`) and call `composer.current?.insertText(text)`.
6. vite.config.mts CSP: add `font-src 'self' data:` (srcdoc inherits the renderer CSP; data: fonts are blocked otherwise). Optional: set `window.EXCALIDRAW_ASSET_PATH` to locally served fonts (Excalidraw otherwise tries unpkg, blocked by CSP).
7. `npm run gates`, then the browser-mode hand-check described in the brief (port ≠ 5176, throwaway data dir, bundled Chromium), screenshots in development/design-canvas-2026-12-02/, pass/fail table here.

## Warnings
- Lint limits: complexity 10, 50 lines/function. `editorFromRoute` in desktop-agent-turn-policy.ts gained a branch; run eslint.
- The design commands live in core like Slides (first-party Studio page); guidance strings are in `main/design/guidance.ts`.
- React Native (Expo) export and react-native-web preview: v2. Plan: reuse jsx.ts walk, map div/span/p/img/button to View/Text/Image/Pressable, translate Tailwind classes with NativeWind (MIT) using the same `@theme` tokens, export an Expo Router project (one route per screen); preview by rendering the exported components through react-native-web in a sandboxed frame.
- Jini requests: none so far (SketchEditor's engine port was enough).

## Pass 2 (UI agent, 2026-12-02)

### What was built
- Nav: `designPanel` in `DIFM_PANELS` (Studio), lazy `DesignPage` in App.tsx, `route /design` parity entry.
- `pages/design/`: `DesignPage` (board tiles with cover, rename, move to Trash, New board), `BoardView` (toolbar icon buttons with t() tooltips: All boards, Rename, Style guide, Add image, Mark up selected screen, Export HTML/React to Library, Ask the assistant), `BoardCanvas` (Jini `SketchEditor` + `engine.tsx` wrapper: embeddables `https://screen.difm.invalid/<id>`, `renderEmbeddable` → `ScreenFrame` = `<iframe sandbox="">` + SVG marks; link opens blocked), `scene.ts`/`reconcile.ts` (screens, titles, AI marks → Excalidraw elements, arrows bound to screens; repositions only when a screen revision changes), `board-sync.ts` (live `updateScene` with `CaptureUpdateAction.NEVER`, 700 ms debounced `layout-save`, auto thumbnail capture, fit-to-content on open and when a screen is added), `DesignDialogs.tsx` (title + style guide), `MarkupDialog.tsx` (Jini `AnnotationCanvas`; submit → `markup-save` → opens the dock and inserts the request), `design-i18n.ts` (es).
- ChatPanel listens for `difm:assistant-compose` and inserts the text in the composer.
- vite.config.mts: `font-src 'self' data:`; plugin serving Excalidraw fonts (not the 12 MB Xiaolai CJK set) at `excalidraw/fonts/`, emitted in the build. `EXCALIDRAW_ASSET_PATH` is set first thing in `main.tsx`.
- Fixes: board list SQL used alias `b` with a `design_boards.id` Trash filter (startup crash); `buildBrowserBridge` was 51 lines (gates).
- Parity JSON: the cosmetic re-sort is undone. The file matches the parent commit plus the two `ipc difm:design:*` entries and `route /design`. `editorFromRoute` lints clean.

### Gates
`npm run gates` exit 0 (parity 0 errors, i18n check, eslint, all tsc projects, build). No automated test suites were run.

### Hand-check (browser mode, port 5198, throwaway data dir in the session scratchpad, headless bundled Chromium 1228)

| Check | Result | Evidence |
|---|---|---|
| Design in Studio nav, board list, New board dialog | Pass | 01, 02 |
| Screens, arrows (bound), notes, per-screen AI marks render live | Pass | 03, 05 |
| Reload keeps the layout, screens and marks; fits to content | Pass | 05 |
| Select screen → Mark up → draw a box and add a note → Send → dock opens with the request | Pass | 06, 07, 08 |
| Codex (GPT-6.2 Sol): "design a 4-screen mobile app for a matcha café…" | Pass. Took 219 s; screens appeared progressively (0→1→3→4) with arrows and notes, and they look good | codex-mobile-progress-*, 10, 11 |
| Codex: "make a desktop landing page for it" | Pass. Took 175 s; a 1440 desktop frame with arrows to the mobile screens. The chat reported "13 tools · 1 failed" (cause not checked) | codex-desktop-* |
| Dark theme (DIFM picker) | Pass. The canvas inverts and the screens keep their own colors | 12, 13 |
| Claude Code runs (both prompts) | NOT RUN | |
| Markup → AI revision of the screen | NOT RUN (only the hand-off to the composer was checked) | |
| Style guide dialog → restyle | NOT RUN | |
| Export HTML/React → Library | NOT RUN | |
| Rename dialog, delete → Trash → restore, Add image | NOT RUN | |

### Remaining for the next agent
1. Run the NOT RUN rows above with Claude Code and Codex, in light and dark, and click each remaining toolbar button and dialog. The driver scripts were in the session scratchpad. They used playwright-core `connectOverCDP` to a headless bundled Chromium with `--remote-debugging-port`.
2. Find the failed tool in the Codex desktop run (open the "Used 13 tools" disclosure).
3. Open issues:
   - Excalidraw still asks esm.sh for about 230 fonts. The CSP blocks these, so they are console noise only, and the local fonts load. Its font loader seems to try every source.
   - Excalidraw draws an "open link" icon on unselected screens. Opening the link is blocked, but the icon still shows.
   - Images the owner adds with Excalidraw's own image tool are not saved, because `layout-save` has no files. The toolbar's Add image uses `image-place` and is saved.
   - The AnnotationCanvas dock overlaps the bottom of the screen in the markup dialog.
   - "Clear canvas" in the Excalidraw menu clears the owner's drawings, then the screens come back.

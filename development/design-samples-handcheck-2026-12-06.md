# Studio Design samples browser hand-check — 2026-12-06

Branch `codex/design-samples`. Merged `main` at `8d8f8bbd` without conflicts in `e4d5d4e0`. Checked with separate throwaway profiles for the visual and live-chat passes.

| Step | Grade | Result |
| --- | --- | --- |
| Empty Design | A | The empty state showed exactly one **Add sample designs** action. It created and opened one **Samples** board with 12 screens. The Spanish empty-state action also worked. |
| Editorial Mono | A | Onboarding, Home feed, Article, and Saved matched Jenzi’s Folio screens. The ruled layout, sans type, and stair-step illustrations were present. |
| Quiet Luxury | A | Boutique home, Product detail, Bag, and Order confirmation matched Jenzi’s Maison Varenne screens. The serif type, warm paper, watch drawings, and totals were present. |
| Technical Mono | A | Dashboard, Transactions, Card detail, and Settings matched Jenzi’s Ledger screens. The balance chart, tabular figures, card artwork, and dark theme were present. |
| Phone frame and clipping | A | All 12 used DIFM’s 393 × 852 phone frame, compared with the 390 × 844 Jenzi originals. All 12 matched the reference body font, background, and text length. Each fit within its viewport, with the 9:41 status bar and bottom home indicator visible. No zero-size SVGs or broken image elements. |
| Populated header, two clicks | A after fix | Each click still creates and opens an independent board. Before the fix, the three tiles all said **Samples** and had identical covers. After the fix, the tiles were **Samples**, **Samples 2**, and **Samples 3**, with distinct routes and 12 screens apiece. The names persisted after reload. |
| Rename and delete | A | Renamed a board using its tile, moved it to Trash, and confirmed the renamed item appeared there as a Design board. The other samples stayed listed. |
| Light, dark, English, Spanish | A | The shell changed theme without recoloring the samples. Verified **Add sample designs** and **Añadir diseños de ejemplo** in both empty and populated states, with translated empty copy, counts, and controls. Sample titles and screen copy are fixture content and remain English. |
| Narrow layout | C | The populated list wrapped at 390 px without page overflow, and the board fit when opened at 540 px. Shrinking an already-open 1250 px board to 540 px left it offset: only the first column and part of the second were visible without panning. Reopening at 540 px restored the fit. |

## Live chat

Used the real Codex CLI with GPT-6.2-Sol. Before the first prompt, I confirmed the fresh profile’s Design list was empty without clicking its add button.

| Surface | Grade | Exact prompt | Result |
| --- | --- | --- | --- |
| Main chat | A | add some sample designs so I can see how Design works | The expanded trace showed `design.board.addSamples` followed by `design.board.open` with the returned ID. The app opened that same board, and the canvas contained all 12 screens. The assistant’s board link matched the opened route. |
| Main chat | A | Open the Samples board and describe what’s on it. | Used `design.board.open` on the same ID and took the browser back to that board. Correctly described the three app concepts and named all four screens in each row. |
| Board side panel | A | What watch and price appear on the Product detail screen on this board? Don’t change anything. | Read the screen with `design.board.open` and `navigate: false`. Reported the Meridian 36 (ivory dial, steel) at $2,450. The rendered screen agreed, the board stayed open, and the trace contained no writes. |

## Fix and owner follow-up

- `2f13bb47` gives each new sample copy a distinct default name among active boards. The command still creates a fresh board and returns its route without navigating on its own. Existing boards are not renamed.
- The resize issue belongs in the frozen canvas path. `BoardCanvas.tsx` fits on open and screen-count growth, but the observed viewport shrink did not refit or recenter. Left all 13 frozen files unchanged. Compare the [resized board](handchecks/design-samples-2026-12-06/06-board-es-dark-narrow.jpg) and [board reopened at the same width](handchecks/design-samples-2026-12-06/08-board-es-dark-narrow-reopen.jpg).

## What ran

- `npm ci` installed dependencies in this checkout after unlinking its dependency symlink. `npm run dev` served `http://localhost:5194` with throwaway app data under `$TMPDIR`. A temporary source-only launcher skipped the normal build, linked workspace sources, and loaded the real browser host. Packaging was not verified.
- Drove the already-installed Playwright Chromium 149 headless shell with a temporary script. Reviewed [Editorial Mono](handchecks/design-samples-2026-12-06/compare-editorial-mono.jpg), [Quiet Luxury](handchecks/design-samples-2026-12-06/compare-quiet-luxury.jpg), and [Technical Mono](handchecks/design-samples-2026-12-06/compare-technical-mono.jpg) against Jenzi in the same browser. Saved 15 small JPEGs, including the [main chat tool trace](handchecks/design-samples-2026-12-06/11-main-chat-tool-trace.jpg) and [side-panel reply](handchecks/design-samples-2026-12-06/12-side-panel.jpg).
- `node --check` passed on the changed TypeScript file and temporary Node harnesses. No evals, journeys, test suites, gates, lint, typecheck, build, or browser download ran. No renderer page errors were observed. Closed Chromium and stopped the dev server.

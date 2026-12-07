# Job: sample designs in Studio Design (copied from Jenzi)

New users don't know how Studio Design works. Add an "Add sample designs" action, like Jenzi's, that creates a new board of finished sample screens.

## Source (read only; same owner, Apache-2.0)
- `/Users/la/Programming/Jenzi/apps/shell/server/design/samples/`: three directions (editorial-mono, quiet-luxury, technical-mono). Each has 4 screen `.html` files and a `style.css`. There is also a shared `phone.css`, `status.html` and a `README.md`.
- `/Users/la/Programming/Jenzi/apps/shell/server/design/samples.ts`: inlines the CSS and device chrome into standalone HTML per screen, and lays them out in 3 rows × 4 with a section-heading note per row.
- AI tool `design.board.add_sample` in `apps/shell/server/design/tools.ts` (lines 23 and 180). It creates a new board and returns its id and route; it never replaces or opens a board.
- The UI calls it from `src/features/design/hooks.ts`.

## Do
1. Copy the sample assets into DIFM under `apps/desktop/src/main/design/samples/`. Keep a README noting the source (Jenzi, Apache-2.0).
2. Write a loader that builds a board with DIFM's own design store and layout (`apps/desktop/src/main/design/{store,layout,tools}.ts`). Map Jenzi's `Screen` and `SketchMark` to DIFM's board model. If DIFM has no note or section mark, use whatever DIFM boards already have for labels.
3. Add a registry command `design.board.addSamples` (or match DIFM's existing design command naming). It creates a NEW board named "Samples", returns its id and route, and never overwrites a board. Add the parity entry in `development/parity/route-tool-parity.json`. Teach the design guidance (`main/design/guidance.ts`) that the AI can offer samples to a new user.
4. In the renderer, add an "Add sample designs" button where boards are created or listed. Use an icon plus a translated label or tooltip in all DIFM locales, and Jini UI classes.
   - Show a short empty-state hint ("Not sure where to start? Add sample designs") when the user has no boards.
   - The button calls the same command.

## Rules
- **Frozen files, do not edit.** Under `renderer/pages/design/`: BoardCanvas.tsx, scene.ts, reconcile.ts, grow.ts, board-sync.ts, canvas-guards.ts, screen-store.ts, engine.tsx, capture.ts. Under `renderer/views/`: ViewCanvas.tsx, CanvasEditor.tsx, canvas-draft.ts, rebase-canvas.ts. Don't change their relative imports either. If the button can only live in a frozen file, stop and report where it should go.
- **Samples are self-contained:** inline SVG, system fonts, no network requests.
- **Checks:** no local gates, lint, typecheck, build or tests. Use `node --check` only.
- **Port and data:** never use port 5176 or the owner's userData.
- **Commit and report:** commit with explicit `git add`. Don't push. Write a short report to `development/design-samples-report-2026-12-06.md`.

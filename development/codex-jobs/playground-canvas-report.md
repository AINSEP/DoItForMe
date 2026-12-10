# Playground: Canvas | Manual | Saved (2026-12-09)

Branch `opus/playground-canvas` (worktree `DoItForMe-playground`). Local commits only, not pushed.

## What changed
- **Tabs Canvas | Manual | Saved.** Canvas is the default. Old `tab=new` links land on Manual; `chart=` links land on Saved.
- **Canvas.** A free 24-column board. Cards drag by a grip and snap to the grid (40px rows). Keyboard works too: arrows move, Shift+arrows resize. A corner handle resizes. A card dropped on another one slides down until it is clear, so cards never overlap. Positions persist in the new `playground_canvas` table (migration `0005_playground_canvas`). The board reloads live on `chartsChanged`, so AI changes show up right away.
- **Hover icons on each card.** Save (bookmark) opens a dialog with Name (required), Description and Notes; after the first save it reads "Update saved chart". Trash removes the card, with an Undo toast. Both are IconButtons with translated labels; on touch screens they are always visible.
- **Saved tab.** A thin list with a search box that matches every word across name, description, notes and chart title. Row icons: Open on canvas, Edit name and notes, Duplicate, Pin as View, Move to Trash (with Undo). The detail page shows the description and notes and has an "Open on canvas" button.
- **Manual.** "Add to canvas" replaces "Save". The chart then goes to the canvas, where you name it with the save icon.
- **Chat chart button.** It now reads "Add to canvas" and calls `playground.canvas.add`.
- **Developer playground.** Folded, collapsed, at the bottom of Canvas. Why: it is a developer tool, not something a first-time user needs, but removing it would break the existing dev flow.
- **Default card size.** Now 12×10 cells (was 12×8), so a bar chart's axis labels are not clipped. The card body hides the chart's duplicate caption.

## AI parity (iron rule)
New registry commands, each with a parity entry in `development/parity/route-tool-parity.json` and an example that passes its own schema: `playground.canvas.list/add/move/remove/restore`, `visualization.saveCard/search/open`. The existing `visualization.change` gained an `edit` action for name, description and notes. `visualization.save` is kept as the legacy unnamed save. The playbook (`plugins/agent/difm-playbook/.../playground.json`) describes the canvas.

## Commands run
- `node --conditions=@difm/source --import tsx --disable-warning=ExperimentalWarning --test apps/desktop/src/main/playground-canvas.test.ts`: 4/4 pass (free-slot placement; move, remove, restore and save lifecycle; multi-word search; grid snap, clamp, keyboard and slide-off-overlap).
- `development/scripts/check-storage-migration-fixture.mts`: pass.
- `node --check` on `development/tool-coverage/behavior-d.test.mjs` and `journeys/sections.mjs` (updated; neither was run, per the rules).
- No typecheck, lint, build or gates on the Mac (rule). Lint rules (complexity, function length, icon-button names, theme values) were followed by inspection.

## Hand-check (browser mode, port 5197, throwaway `$TMPDIR/difm-pg-seed3`, bundled Chromium)
Scripted clicks, all PASS: canvas is the default and empty; Manual adds to canvas; a second chart; drag snaps to the grid; keyboard move and resize; corner resize; hover save dialog; trash with Undo; Saved list and search; edit name and notes; open on canvas; Saved duplicate and trash with Undo; Developer playground present.

Real chat prompts (Codex CLI, GPT-6.2 Sol). Each was checked in the database afterwards:
1. "What charts are on my playground canvas…?" It listed 3 cards with their grid positions.
2. "Add a bar chart 'Pier tickets'… move it to the top-right corner." The card was at (12, 0).
3. "Save the Pier tickets card as 'Pier tickets week 1' with description… and notes…" Saved with both fields.
4. "Find my saved chart whose notes mention the harbor gate, rename it… and open it on the canvas." It searched by the notes, renamed the chart and opened it as a new card.
5. "Remove the Monthly spend chart from the canvas." `removed_at` was set.

During prompt 2 the page hot-reloaded, because I edited i18n files while the run was going. That caused one `removeChild` error and two `page.context` / `navigation.observe` incidents. This is a dev-server artifact, not an app bug. The prompts were rerun from the side panel with no edits in flight.

Screenshots are in `development/handchecks/playground-canvas/`: `before-new.png` and `before-saved.png` (old UI), plus the `after-*.png` shots (canvas empty, two cards, dragging, hover, save dialog, saved toast, saved list, saved search, reopened, manual preview, and after-chat-4/5 with the AI's work).

## Notes
- `seed-demo.mjs --force` over a directory the dev server had already created failed with "column index out of range". Seeding a fresh directory works. Not investigated; it may predate this work.

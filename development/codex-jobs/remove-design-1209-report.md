# Design removal report | 2026-12-09

Removed the Design page, sidebar entry, `/design` and `/design/:key` navigation, the workspace context and Files integration, and the `difm:design:request` and `difm:design:changed` bridges. Views, Playground, and Slides remain. The HTML slide CSS compiler, style fields, Spanish labels, and markup styling now live with Slides. Shared Excalidraw font setup stays in the desktop renderer.

## Files removed

- `apps/desktop/src/renderer/pages/design/` (entire directory), `shared/DesignModal.tsx`, and `composition/design-{board,dialogs,page,reads}` under the desktop renderer. The font setup was moved out of the old page directory.
- `apps/desktop/src/contracts/design.ts`, `apps/desktop/src/main/composition/bridges/views-design-assets.ts`, and `packages/contracts/src/{design.ts,nav/design.ts}`.
- `features/views-design/src/{adapters,core,react,tools}/design/` (entire directories), including the sample HTML/CSS, license and guidance, and `features/views-design/src/core/design-i18n.ts`. The Slide CSS compiler was moved out of the old adapter directory.
- `plugins/agent/difm-playbook/skills/difm-playbook/references/design.json` and the standalone `evals/scenarios/{design,stress-area-design-canvas}.json` files.

Removed Design examples, parity and guard entries, three Design tool-coverage behavior tests, and Design cases from the mixed nav, first-call, workflow, and stress coverage. The remaining Trash and Activity checks use a retired folder and a completed Views command. The wrong-page memory case now starts from Playground.

## Removed registry IDs

- Boards: `design.board.addSamples`, `design.board.create`, `design.board.delete`, `design.board.get`, `design.board.list`, `design.board.open`, `design.board.rename`
- Screens: `design.screen.add`, `design.screen.capture`, `design.screen.duplicate`, `design.screen.remove`, `design.screen.update`
- Other: `design.annotate`, `design.export`, `design.image.place`, `design.layout.save`, `design.markup.save`, `design.sketch.add`, `design.style.set`, `design.thumbnail.save`

## Saved data and startup

No data or schema was migrated or dropped. Existing databases retain `design_boards`, `design_screens`, `design_assets`, and `design_markups`, including the `design_screens_board` index. A later cleanup can also account for board-related rows in shared Trash, Files placement/label, and route-slug tables and for route-slug triggers on existing board tables.

Design's table creation and its `content_height` migration ran inside the removed store constructor, not the app's startup migration ledger. Files and route slugs no longer query the board tables. Without the former Trash registration, overdue board entries would otherwise be offered for purge and reported as unavailable. Trash now skips entries from unregistered stores in its list and maintenance sweep without modifying those entries or their audits.

## Verification and limits

`rg` found no remaining Design page commands, active routes, or imports in app code, plugin guidance, executable fixtures, or current parity inventories. Dated reports and captured evidence were left intact. Checked JSON/JSONC syntax, JavaScript and non-JSX TypeScript syntax, relative import paths, workspace manifest/lockfile specifiers, and `git diff --check`.

No dependencies were installed. Gates, typecheck, lint, build, tests, journeys, and evals were not run, so the desktop/browser startup and legacy-profile behavior are unverified at runtime. The Sanaa Studio repository was not touched.

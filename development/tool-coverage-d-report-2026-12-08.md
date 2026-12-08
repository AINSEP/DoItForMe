# Tool coverage paydown — Group d (2026-12-08)

Branch `codex/rf-cov-d` started at `1819cb6b`. Trusted guard base `910aa887`.

## Coverage

Group d exceptions: **51 → 0**. Overall exceptions on this branch: **409 → 358**. Only the 51 Group d lines were deleted from the allowlist. Nine headless behavior flows use the real AI MCP/command-registry path. The runner discovers all `behavior*.test.mjs` files and combines their evidence without concurrent writes to the same result file.

- Slides (19): `deck.add_slide`, `deck.apply_theme`, `deck.capture`, `deck.create`, `deck.duplicate_slide`, `deck.export`, `deck.get`, `deck.list`, `deck.move_slide`, `deck.move_to`, `deck.open`, `deck.present`, `deck.remove_slide`, `deck.rename`, `deck.save`, `deck.save_markup`, `deck.set_style`, `deck.undo`, `deck.update_slide`. The tests read stable slide IDs and saved revision/order, check editor and audience routes, inspect real PPTX XML, and compare returned markup images and notes against two different saved slides.
- Design (16): `design.annotate`, `design.board.addSamples`, `design.board.create`, `design.board.delete`, `design.board.list`, `design.board.open`, `design.board.rename`, `design.export`, `design.image.place`, `design.screen.add`, `design.screen.capture`, `design.screen.duplicate`, `design.screen.remove`, `design.screen.update`, `design.sketch.add`, `design.style.set`. The tests check persistence, stable IDs, edit isolation, compiled CSS, fresh browser-generated capture bytes and standalone HTML export with its embedded asset.
- Views and widgets (11): `view.catalog`, `view.delete`, `view.get`, `view.inspect`, `view.list`, `view.pin`, `view.place`, `view.templateUpgrade`, `view.undo`, `view.update`, `widget.search`. The tests check view specs, live binding results, exact saved-page effects and approval, widget schemas, and a template preview/apply that preserves a local edit and a decoy view.
- Playground charts (3): `visualization.change`, `visualization.list`, `visualization.save`. The tests check saved chart data, rename and copy, and a pinned view containing the original series.
- Media generation (2): `image.generate`, `video.generate`. Both call their real local quote before refusing with `DIFM_HUMAN_REQUIRED` in the credential-free fixture. The command descriptions point to API Keys. The tests verify no Library item is created. No provider request or credential is used.

Remaining Group d exceptions: none. Removed tools: none.

## Bugs found and fixed

1. The agent transport redacted the returned `token` from image placement and board reads as a credential. The AI now receives the same board-local image reference as `src` and can use it in HTML. The renderer placement contract still returns `token`. `features/views-design/src/tools/design/tools.ts:38`, `features/views-design/src/tools/design/tools.ts:161`.
2. Adding Samples returned the full board including all the sample HTML. The reply was sent to the large-result store, leaving the agent without the promised inline board ID or route. The command now returns a compact agent receipt after persisting the same editable board. `features/views-design/src/tools/design/tools.ts:79`.
3. Missing image/video provider credentials surfaced as generic tool incidents. Both commands now return the existing typed human-step refusal, and their descriptions explain how to connect the provider. `features/extensions/src/adapters/plugins/actions.ts:55`, `features/extensions/src/adapters/plugins/actions.ts:83`.

## Verification

- Baseline `DIFM_GUARD_BASE=910aa887 pnpm run tool-coverage` at `1819cb6b`: 577 catalog entries, 427 executable, 18 covered, 150 unavailable, 409 grandfathered, 0 failures. One pre-existing demo capability gap remains (shared Chrome tab snapshot).
- Final `DIFM_GUARD_BASE=910aa887 pnpm run tool-coverage`: 577 catalog entries, 427 executable, 69 covered, 150 unavailable, 358 grandfathered, 0 failures. All 18 tests passed, and all 51 Group d IDs are present in the live behavior evidence. The demo capability gap is unchanged.
- `DIFM_GUARD_BASE=910aa887 pnpm run gates`: passed, including the shrink-only check (358 vs 409).
- `pnpm run guards:fixtures`: passed. No demo cases, evals, journeys, headed runs, or Mac runs.

# R2 Views–Design — 2026-12-06

Wave 2, batch 3. Started from `b82da4f8` on `codex/refactor` and rebased first onto `5d9794a8`, then onto the landed Admin report at `f930918e`. This slice keeps the existing Views, Design and Playground behavior, wires and profile data. It does not adopt the Jini canvas engine, change the Admin slice or replace the Documents exporters.

## Moved

| Old ownership | New ownership |
| --- | --- |
| `main/design` | `@difm/views-design` owns board storage, style compilation, image preparation and placement, thumbnail/markup capture coordination, HTML/React ZIP rendering, layout and Design commands. Desktop composition supplies Library image and export I/O, chat-scoped navigation, and the Trash contribution. |
| `main/views` | Feature adapters own saved drafts and revisions, templates, bundle transfer, contribution discovery, widget/plugin frame documents and grants, view binding resolution, simulated effect receipts, and embedded editor storage/format adapters. Feature tools own saved Views, scoped chat/preview, page access, effect and renderer actions. |
| `main/views/embedded-exports.ts` | Still Views-owned, under `./adapters`. The app supplies the existing Library/Notes image reader and Office DOCX validation. The same `html-to-docx` and `pdfmake` adapters produce exports. No second vendor adapter or new Documents export port. |
| Renderer Views and Design | Saved Views page and controls, form/display components, transfer/review dialogs, Design list and board/style dialogs in `./react`. App composition supplies hooks and shell/canvas components as props. |
| Renderer Playground | New/Saved pages, chart source and preview logic, actions, routes and relative CSS in `./react`. The app supplies existing Library, local Sheets and Admin chart actions, chart rendering, and the Jini developer Playground slot. Spanish catalogs moved to feature core with the original dictionary merge positions. |
| Shared wire contracts | Views, Design, embedded editor, frame/effect, page transfer and inspection schemas in `@difm/contracts`. Legacy app contract paths forward to the same schemas. |

The five-export workspace came from the Library–Media scaffolder. No feature imports the app or a sibling feature. `bindViewsDesign` is listed in the composition manifest, with `wireViews` the compatibility alias for the existing startup/Settings callers. The app's checked IPC and authenticated HTTP paths invoke the same Zod catalog that the registry projects to MCP. The 15 typed renderer projections have parity entries and retain the matching AI action or existing owner/transport distinction. `page.manage` can save an existing page, and the local JSON download remains renderer-owned. Legacy wires and the existing parity gap baseline remain unchanged. R1d still wraps routed pages and the command dispatcher. The app reporter receives adapter failures with fixed operation names, including a lost simulated response, rather than embedding payloads in log copy.

The app bridges use the published `ChatScopeReader`, `ChatRunCaller` and `chatRun` for Chat, `OfficeSession` and `OfficeDocumentsPort` for Office/Documents, existing `SheetsBridge` and Library DTOs for charts, `TaskQuery` and Records DTOs for bound data, and the Extensions plugin contribution contracts for templates, pages and widgets. After the Admin rebase, the app composes Admin’s Records and Trash adapters and uses the shared `TrashActor`, `SavedChart` and `ChartChange` contracts. Docs/Sheets export and chart changes still pass through their existing app bridges. Vault and Messaging are not read directly by Views. `./testing` exports memory and SQLite effect repository fixtures plus `runPageEffectRepositoryContractTests(factory)`. Production never imports these fixtures.

## Compatibility and frozen paths

- All 13 frozen files are byte-identical at their original paths. The Design board engine, `ScreenFrame`, `screen-document` and capture entry stay together on the existing Excalidraw/Jini path. `BoardView` and `MarkupDialog` stay host-side because they connect the renderer canvas, screenshot capture and assistant selection. The legacy Design CSS entry stays in the app because Slides also imports it.
- Frozen `ViewCanvas` still imports `EffectApproval`, `ViewForm` and `ViewDisplay` at the original paths. Those entries forward to app composition and feature views without a cycle. Canvas/edit-draft dependencies `ViewEditor`, `EmbeddedSource`, `PageDialog`, `live-data`, `ViewTable`, `CollectionView` and `PluginWidget` remain host-side, along with the Documents `DeckEmbed` shim and shared Views/editor CSS.
- `EmbeddedEditor`/`EmbeddedSheet`, the host `embedded.ts`, `embedded-tools.ts` and `live-document.ts` bridges, Custom page route and the full-page sandbox/message-port bridge remain in the app. The feature supplies the frame document/CSP and revisions/grants. Electron and the browser host still own frame serving and link policy. The Office renderer claim, effect review and provider uncertainty semantics are unchanged.
- Legacy storage and font-compiler entries keep Admin, Documents and demo callers on their existing paths. Signatures, route aliases, channel names, change publications and SQLite tables are preserved. No screen/engine implementation or preload file was edited.

## Ratchets

Trusted base `bc7baabc`. `guards:prepare` only deleted allowances. No exact finding transfer was needed, and no guard, exemption or frozen file changed.

| Finding | At `b82da4f8` | Views–Design |
| --- | ---: | ---: |
| Exact general findings | 784 | 691 |
| Boundary findings including directed cycles | 114 | 99 |
| Runtime directed cycle edges | 2 | 2 |
| Additional type-cycle edges | 68 | 55 |
| Dependency-cruiser circular diagnostics | 35 | 28 |
| Hook injection | 400 | 345 |
| Renderer effects | 104 | 86 |
| Cognitive complexity | 22 | 18 |
| Excess depth | 7 | 6 |
| R1d errors total | 408 | 384 |
| Catches not using the error | 302 | 285 |
| Uncataloged catch copy | 92 | 85 |
| Vague error copy | 14 | 14 |

The 93 general drops are 55 hook calls, 18 direct renderer effects, 13 type-cycle edges, one impure contract edge, one variable module resolution, four complexity findings and one depth finding. The 24 R1d drops cover source/connector denial, the font and frame adapters, page template merge, effect/provider failures, live preview delivery, file transfer and chart input/save/load. When Admin landed, the shared baseline merge kept the intersection of the two allowances. On the combined branch, the general allowance falls from Admin’s 710 to 617 and the error allowance from 371 to 347.

## Cloud verification

- Node 24.22.3 and pinned pnpm 10.33.2. Frozen dependency install passed. The combined branch classified 667 routes and IPC actions with zero errors. The transport check explicitly verifies Design and Views against both sandboxed preload and browser RPC.
- Emitted Node browser host on `localhost:5264`, `localhost:5265` and, after the Admin rebase, `localhost:5266`, each with a separate disposable profile. Verified authenticated versus denied requests, schema rejection, board create/read, HTML sanitization, compiled styles, revision-tagged thumbnail and markup reply, Library export, saved View editing and JSON transfer, and chart save/rename/pin. The simulated receipt paths returned Declined, Applied and Unknown as expected. Approving a terminal receipt again did not rerun it, and a fresh request with the identical Unknown payload returned the original receipt. Design, Views and chart change events arrived, and Vite served the moved Playground TSX and CSS. The combined hand-check additionally imported a page with a new Admin-owned collection, wrote and resolved a row, then verified stale-revision rejection and a successful page Trash/restore using the current revision.
- Electron Builder 26.18.0 staged the combined branch as a Linux x64 directory artifact from an isolated frozen install using the pinned Electron 43.8.13 distribution. The packaged executable in Node mode resolved all five exports from emitted files in ASAR, with no feature source or workspace links. The staged renderer contained the Playground stylesheet and lazy Design bundle. The staged adapters read the WOFF2 fonts, compiled Tailwind and generated a PDF and DOCX from ASAR.
- After `git pull --rebase origin codex/refactor`, both `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. The final run covered turn-one MCP, typechecks, Electron main and sandboxed preload, Vite’s production renderer, all ten feature packages, both ratchets and the 538-name playbook fixture gate.

No automated test suites, AI evals, journeys or real-engine sessions ran. Browser verification used the emitted host's local HTTP and event transports with throwaway data. The Playwright Chromium download was refused by the Cloud network, so no interactive browser or Electron renderer check is claimed.

## Owner Mac UI and chat hand-check

Use disposable data and a separate Electron profile. In browser mode, use a free port other than 5176. Repeat chat checks in full Chat and the docked assistant, and verify context after going back to the original page. Check labels and dialogs once in English and once in Spanish.

| UI check | Exact chat prompt and expected boundary |
| --- | --- |
| Open Studio → Design. Create and rename a board, open the style guide, change a color, drag and resize a screen, and add an annotation. Keep the canvas open as a new thumbnail is captured. Download HTML and React ZIPs. Move a disposable board to Trash and restore it. | “Open the Design board named Phone review. Add a phone screen titled Overview with a primary button labeled Continue. Capture the latest revision while this board is open, then show me the captured image and the current screen ID.” Follow with “Read the owner markup on Overview and summarize it without changing the board.” Confirm that closing the canvas does not mislabel a stale capture as current. |
| Create a saved View with a task table, form and draft text. Edit/undo, pin/unpin, and confirm the live table updates and the assistant selection follows the current tab. Review and import an exported JSON copy. Open an embedded Doc, Sheets grid and deck. Export a Doc with a Library image to PDF and DOCX. | “Inspect the saved View named Review workspace. Tell me the current page ID, revision and visible task count. Rename its heading to Review queue, leaving its task binding and embedded documents unchanged.” Then “Read the selected paragraph in the embedded document and prepare a PDF export of the accepted revision only.” |
| In a saved page, use the simulator with acknowledged response. Decline once, then approve a fresh receipt once. Use the lost-response option and confirm Unknown blocks resubmission of the same payload. Repeat in a reviewed plugin page, then revoke access and verify the old frame can no longer operate. | “Create a page named Effect review with a Button labeled Send demo and a simulated effect with destination Local demo, message Review only, and an acknowledged response. Preview it in chat without sending or approving anything.” Then “Review access for the installed plugin page I have open. Tell me its exact page and permissions, and ask me before changing the grant.” The chat preview must not execute the real page action, and the final decision belongs to the operator. |
| In Playground, preview pasted CSV, a sheet range and a Library-tag collection. Save, rename, duplicate, pin, trash and undo. Open the developer Playground and check tab navigation. | “Chart Books 45 and Travel 30 as a donut chart titled Travel and books. Show it in chat, then tell me how to save it in Playground.” Then “Find the saved chart titled Travel and books, duplicate it, and pin the duplicate as a View.” |
| In the installed Mac app, open Design directly and from Files and Slides. Inspect the first-render styles, thumbnails, downloads, modal focus and the embedded PDF/DOCX font paths. Verify one invoke and one change event through the staged preload. | “What page or item is active? Show me the current Design board and its screen revisions, then return to the same workspace page.” |

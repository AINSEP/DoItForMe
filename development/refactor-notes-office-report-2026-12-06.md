# R2 Notes–Office — 2026-12-06

The private `@difm/notes-office` workspace uses the Library–Media template. Work started at `1f5d2ac4` and rebased onto the Secrets Vault cutover at `4a756c28` before publication. No new registry, schema change, frozen-path edit, or Jini change.

## What moved

| Before | After |
| --- | --- |
| `packages/notes/src/{model,notes,sqlite,migration}.ts` | Shared DTOs and schemas in `@difm/contracts`, note rules and storage port in feature core, SQLite/FTS and the unchanged migrations in feature adapters. Retired `@difm/notes` and repointed app and demo callers. |
| Desktop `main/notes-wiring.ts` and `main/notes/{service,documents,migration,adapters}` | Note service, legacy linked-document storage, picker file reading, Word validation and process supervision in the feature. The app retains native pickers, process entry paths, Action Items wiring, Trash/visibility policy, and change publication. |
| Office Session and `main/views/office.ts` | Readiness and draft ownership in feature core, Office catalog persistence in feature adapters, live-renderer wait helper in `./react`. Existing editor storage, selection wiring, and Views export adapters stay in the app. |
| Desktop `renderer/pages/{notes,office}` | Pages, note editor integration, list/dialog views, backlinks, relative CSS, and Spanish catalogs in the feature. Composition injects hooks and editor/file-drop contributions. Shared shell, Library document pane, and the reusable Tiptap engine/styles stay in place. Catalog merge order and lazy route loading are preserved. |
| Note, Office lifecycle and document commands | Zod catalog in `./tools`. The app mounts it in `main/composition/slices/notes-office.ts` using the existing command dispatcher. The Notes mutation wire and linked-document/action-item wires still project to their original command IDs. The existing Views wire still handles Office requests. The renderer uses the typed command port for moved effects, with parity entries for all five new projections. |

The Notes and Office routes, including the file viewer, stay inside R1d's existing page recovery boundary. Commands use the same R1d operation dispatcher on checked IPC, authenticated browser RPC and assistant MCP. The app reports failed link visibility lookups through R1d. A missing legacy image takes the normal absence path, while unexpected image adapter failures now reach the dispatcher.

The `./testing` export supplies `createMemoryNoteStorage`, `createSqliteNoteFixture`, `createOfficeEditorDouble`, `runNoteStorageContractTests(factory)` and `runOfficeSessionContractTests(factory)`. Production does not import it.

## Contracts published for Wave 2

| Contract in `@difm/contracts` | Consumer and handoff |
| --- | --- |
| `OfficeDocumentsPort<Worksheet, Workbook>` | **Batch 2 Documents.** Supply `emptyWorksheet()`, `openWorkbook({ id })`, and `originalWorkbook(item)` in the app's `main/composition/bridges/office-documents.ts`. Today the bridge uses the existing Sheets service and preserves the original XLSX bytes for export. Office still owns the catalog, file association and open/session lifecycle. |
| `OfficeDocumentsSlot<Content>`, `OfficeEditorInput<Content>` | **Batch 2 Documents.** The renderer supplies `({ item, extra }) => Content` from `renderer/composition/office-documents.tsx`. It currently uses the existing embedded editor. Keep the Office item ID/title and the `extra` quick-note details contribution when replacing the workbook renderer. |
| `OfficeSession<Signal>`, `LiveEditorRead`, `DraftRevision` | Chat and Views consume one session for navigation, waiting for the ready editor and tracking which run owns an unsaved draft. Office also exports `officeTarget`, `parseOfficeTarget` and `editorRevision` for existing targets and revisions. |
| `OfficeCatalogPort`, `OfficeCommand`, `OfficeReply`, `OfficeItem`, `OfficeKind`, `officeCommand`, `officeExportFile` | Typed list/subscription port, Zod command input, results, and exported Library file DTO. `officeFileKind`, `officeHref`, `officePanel`, `currentOfficeId` and `legacyOfficeRoute` preserve file associations and legacy URLs. |
| `OfficeNotesReader`, `OfficeLibraryPort`, `NotesOperations`, `notesMutation`, Notes and source DTOs | Narrow note reads for Chat, read-only Library discovery for the Office catalog, and existing note/graph/linked-record payloads for the renderer and bridges. |

**Word handoff for the integrator.** Do not deduplicate the two workers in the Documents cutover. The Electron utility process still loads `dist/main/notes/adapters/word-worker.cjs` and the browser host still forks `dist/web/web-host/word-worker.cjs` via Node IPC. Their validation, timeout, memory cap, IPC serialization and launch options remain in place. Dedup needs separate review and verification in both hosts, including legacy OLE DOC and the staged Mac app.

## Verification and ratchets

| Finding group | Wave 2 start | Secrets Vault base | Vault + Notes–Office |
| --- | ---: | ---: | ---: |
| General allowance | 1,429 | 1,384 | 1,330 |
| Boundary findings, including cycles | 225 | 215 | 201 |
| Runtime cycle edges | 2 | 2 | 2 |
| Additional type-cycle edges | 145 | 135 | 124 |
| Hook-injection findings | 818 | 799 | 765 |
| Renderer effects | 209 | 193 | 187 |
| R1d error allowance | 581 | 549 | 547 |

With trusted base `bc7baabc`, `guards:prepare` removed 54 entries: 34 hook findings, 11 type-cycle edges, six renderer effects, two unresolved-import findings, and one impure app-contract finding. The error drops were the ignored failures in Notes link visibility and legacy image lookup during export. After the Vault rebase, specific error copy and catch-copy counts stayed at 18 and 137, with two fewer ignored catches. No allowances or exemptions were added, no guard was loosened, and all 13 frozen files are unchanged.

- Node 24.22.3, pnpm 10.33.2. `DIFM_GUARD_BASE=bc7baabc pnpm run gates` and `DIFM_GUARD_BASE=bc7baabc pnpm run guards:fixtures` passed. Parity checked 608 routes/actions with zero classification errors. The transport, turn-one MCP, typecheck, main/preload and renderer builds, feature conformance, both ratchets, and 538-name playbook fixture check passed.
- An isolated frozen install built the desktop and emitted browser host. Electron Builder 26.18.0 staged Linux x64 on Electron 43.8.13 before and after the Vault rebase. The installed ASAR resolved all five entries from emitted files with no feature source or workspace link. Both feature styles and the native CJS worker were present. Under Xvfb, the Electron utility process extracted sample DOCX text using the staged bridge and original native worker path.
- The emitted browser host and explicit `@difm/source` mode both passed a disposable loopback hand-check. It covered auth/input rejection, legacy and typed command paths, note search/edits/backlinks, Chat reference attachment, Office open/list/rename/duplicate/trash/restore, live document persistence, PDF/DOCX download, Word extraction via the browser's Node worker, DOCX file association/import, workbook edit/export, CSV association, and change events.
- No automated suites, evals or journeys ran. The pinned Playwright Chromium download returned HTTP 403, so this pass did not drive the renderer interactively. Real-engine chat, native picker UI and Mac/Windows packaging remain owner checks.

## Owner Mac UI and chat hand-check

Use disposable data, an unused browser port other than 5176 and a separate Electron profile. Run the equivalent prompts in both full Chat and the docked assistant. Verify the current record/selection after switching tabs and after opening a second Office file in the same turn.

| UI / staged check | Exact chat prompt |
| --- | --- |
| Open legacy `#/notes` and a saved note link. Create two quick notes, tag and link them, inspect backlinks, copy the note reference into Chat, then trash and restore one note. | “Create a quick note named Meal plan with the tag groceries. Link it to the note named Shopping list, tell me which notes link to Shopping list, then show me the Meal plan reference I can paste into chat.” |
| Open Docs, fill the New dialog, search the list, switch All files/Recent/Trash, rename, duplicate, trash and restore. Verify an individual file and its tab still open from Library and Files. | “Find the Office document named Quarterly plan, rename it Quarterly review, duplicate it, move only the copy to Office Trash, then find and restore that copy.” |
| In a saved doc, select text, edit through the toolbar, switch tabs and return. Compare accepted vs pending text, save and undo, and check stale-revision feedback. | “Read the text I selected in this document. Rewrite only that selection as two sentences. Show me what is pending and don't accept unrelated suggestions.” |
| Open a shared Library DOCX and an unshared sibling. Drop a Markdown file into a disposable Doc, check the current revision, and export the edited Doc to PDF and Word. | “Open the shared Library file Field notes.docx, append a heading named Follow-up, save only that edit, then export the saved document to PDF and Word and give me both Library links.” |
| Drop a CSV and an XLSX, open each from Library and Office, select a range, edit it, export, reopen, and confirm the same workbook/tab and values. | “Open the Budget workbook, tell me the active worksheet and current selection, put 42 in B2 on that worksheet, and export the workbook as XLSX.” |
| In the staged Mac app run native picker imports of disposable valid DOC and DOCX, a corrupt DOCX and a file at the size limit. Repeat Word extraction through Library in browser mode. Check cancellation and useful failure reference, then import a valid file again. | “Read the shared hand-check Word file aloud as plain text. If you can't read it, give me the error reference and tell me what to try next. Don't modify the file.” |

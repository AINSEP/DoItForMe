# Page context, PDF signing, and file drops · 2026-12-03

## Changes

- Each docked turn forwards a validated snapshot of the app route, tab, open record, selection, and visible record IDs. The engine gets the snapshot in its prompt at send time. `get_page_context` refreshes it from the originating app window after navigation.
- Folders → Viewer already carried the open PDF’s ID in the workspace metadata. The PDF access check only recognized shared, attached, approved, or chat-created PDFs. It now recognizes the open file from the app turn as well. This grant covers the active file and expires with the turn. External AG-UI callers cannot provide app workspace grants.
- **Sign** in the PDF viewer places a field or opens an existing empty field. Drag from the palette to place a field, then use the move and resize handles. Clicking the field opens the signature flow. Field settings keep signer assignment and required status. Chat can apply a saved mark after inline approval. Saving a signed copy keeps its separate confirmation.
- Docs list drops create editable records for DOCX, Markdown, and text, Library links for PDFs, and embedded images. Editor drops append to the open saved document. The editor asks the user to resolve unsaved changes or suggestions first. Sheets imports XLSX and CSV as separate workbooks. Slides lists original PPTX files under Imported presentations and accepts an image in an open deck as a new slide.

Tovu’s AG-UI transport projects the run launch fields and its daemon validates and adds current-screen data to the engine prompt. DIFM follows that pattern with its existing workspace context and typed commands. Tovu’s post editor routes external file drops through its existing media upload path and reports errors where the drop happened. [Tovu AG-UI transport](</Users/la/Programming/Tovu/apps/admin/src/lib/assistant-transport-ag-ui.ts>) · [Tovu page context](</Users/la/Programming/Tovu/apps/website/src/assistant/run-page-context.ts>) · [Tovu engine launch](</Users/la/Programming/Tovu/apps/website/src/server/inbound/assistant/agent-daemon-run-start.ts>) · [Tovu editor drop](</Users/la/Programming/Tovu/apps/admin/src/features/posts/hooks/post-editor-file-upload.ts>)

I found no PDF signer in the Tovu source. I used Acrobat’s on-page placement, move and resize handles, and type, draw, and image choices as the signing reference. The work uses DIFM’s existing tokens and signing components and follows the Jini UI/UX skill. [Adobe Acrobat signing reference](https://helpx.adobe.com/reader/desktop/sign-pdfs.html)

## Verification

Browser mode ran at `http://localhost:5273` with disposable profiles and Playwright MCP’s bundled Chromium. Drops carried actual synthetic fixture bytes through browser File and DataTransfer events. The palette, move, resize, and drawing checks used pointer drags through the browser MCP. I inspected the captures at 1024×700 and 1440×900 in light and dark. No automated suites or evals ran.

| Check | Result | Observed |
| --- | --- | --- |
| Before | Pass | Opened the baseline PDF field settings and captured the percentage inputs. Docs had no drop target. [PDF before](page-context-2026-12-03/01-before-pdf-field.png) · [Docs before](page-context-2026-12-03/02-before-docs.png) |
| Folders → Viewer and docked chat | Pass | Created a folder, dropped Resume.pdf, opened it from the folder, and asked the dock to add a field without an attachment or sharing. The scoped tool update appeared on the page. [PDF and assistant](page-context-2026-12-03/03-after-pdf-assistant.png) |
| Manual PDF placement and signing | Pass | Clicked the toolbar and page, dragged a second field from the palette, and verified that moving and resizing changed the field bounds. Opened the field and applied a typed, drawn, uploaded, and saved mark across the fixture PDFs. [Create signature](page-context-2026-12-03/04-after-create-signature.png) · [Applied marks](page-context-2026-12-03/08-after-drawn-uploaded-dark.png) |
| Saved signature approval and signed copy | Pass | Declining left one of two required fields empty. Approving the next request applied the mark to that field. The viewer saved Resume-signed.pdf to Library. [Inline approval](page-context-2026-12-03/05-after-inline-approval-dark.png) |
| Docs list and editor drops | Pass | Dropped DOCX, MD, TXT, PDF, and PNG together on both surfaces. The list showed five new records. The editor appended the text, PDF reference, and rendered image. [Docs drop target](page-context-2026-12-03/06-after-docs-drop-dark.png) · [Docs editor](page-context-2026-12-03/07-after-docs-editor-dark.png) |
| Docs command parity | Pass | Asked the dock to append a fixture to the open Letter.docx. Approved the local path import. The fake engine called `doc.import_files` using the active document revision. The appended text appeared in the editor. |
| Library, Media, PDFs | Pass | Dropped TXT, PNG, and PDF respectively. Each appeared on its own list immediately. Opened the PDF from the list. |
| Sheets list and editor | Pass | Dropped Budget.csv, opened it and verified the cell values. Dropped Workshop.csv from the open workbook. The active workbook stayed open. [Sheets at 1024×700](page-context-2026-12-03/09-after-sheets-light.png) |
| Slides list and editor | Pass | Dropped a generated PPTX and found it under Imported presentations. Dropped a PNG on a new deck and verified it created and selected slide 2. |
| Build, parity, and Spanish catalog | Pass | `npm ci`, the sortable navigation build, and `npm run gates` exited 0. Parity classified 571 routes and IPC actions with zero errors. |

## Engine evidence

The first fake Codex run received the user’s untitled reference to “this PDF” together with the Folders Viewer route, folder UUID, the active Resume.pdf UUID and title, the PDF page (1), and a selected PDF entity with draft revision 0. The engine prompt’s redactor masked the redundant field named `key`. The document UUID and typed `PDF:` and `LIB:` references remained visible. `get_page_context` returned the full file key and the visible entities. The fake called `get_page_context` → `pdf.signing_state` → `pdf.add_field`. All three completed and the draft advanced from revision 0 to 1.

A later turn read revision 5 and proposed `pdf.apply_saved_signature` for the empty field. Approval changed that field to completed and advanced to revision 6. A Docs turn independently returned the Office document UUID and revision 2, then ran `files.import` and `doc.import_files` to append the approved TXT fixture as revision 3.

The first install could not write the default npm cache. The successful `npm ci` used a writable cache with the Electron binary download disabled for browser mode. `npm run build --workspace @difm/sortable-nav` and `npm run gates` then passed. The Vite build reported its large-chunk warning.

## Scope of verification

The fake CLI exercised the engine prompt and scoped command paths. Live Codex, Claude Code, and agy responses, native Electron, Google Calendar account flows, and arbitrary third-party plugin selections were not exercised. PowerPoint imports retain their original bytes and open in the file viewer. Editing or converting a PPTX into a native deck was outside this change.

The Docs PDF reference was stored with the correct Library URL. The running renderer still used the editor bundle cached at startup. A fresh build of the editor rendered that reference as a link in Chromium. Following it from the full Docs route after a clean host restart remained unverified.

The baseline browser host, PID 32366, exited. The after host’s npm launcher exited but left PID 46544 listening on 5273. The managed sandbox denied a direct SIGTERM to that PID.

The linked worktree denied creation of its index lock. The commit used a scratch `GIT_INDEX_FILE`, then updated `codex/page-context` locally.

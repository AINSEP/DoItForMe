# Move the Office suite into Jini

Baseline is DIFM origin/main at `3a25fae8f9ef227f9a6f079739b4bf3060a94f29`, with Jini pinned to 0.7.39. The extraction is still needed. The desktop registers DIFM slide, sheet and PDF commands at `apps/desktop/src/main/composition/slices/documents.ts:47` and `apps/desktop/src/main/composition/slices/documents.ts:58` and binds the DIFM document editor and export command at `apps/desktop/src/main/composition/bridges/views-documents.ts:9`. In contrast, Library excerpt reads already delegate to Jini for PDF, DOCX and XLSX at `features/library-media/src/adapters/file-reader.ts:19`. A reader swap leaves editing, navigation, persistence, tools and artifact publication in the app.

## What ships today

The checkout started without installed dependencies. This audit unpacked the pinned npm releases and inspected their READMEs, export maps, shipped manifests and declarations. The inspected tarballs expose the capability inventory through their package READMEs and export maps. The corresponding DIFM queue and allowlist record the existing spreadsheet and PDF boundaries and the separate memory note-store swap. Follow the additive adapter approach in `development/jini-swap-s1-data-2026-12-18.md`. Keep the original reader or storage adapter whenever the published replacement has a smaller contract.

- `@jini-ai/agent-plugins/calendar` ships `plugin.json`, `rpc.mjs`, an HTML fragment and its declared CSS and JS assets. Use its `extensions.jini.page.html` pattern, `@jini-ai/http-kit/agent-plugin-pages` and the existing `@jini-ai/agent-plugins/html-fragment` and `/plugin-ui` entries. Ship one Office plugin with its own page entry and bundled editor, presenter, viewer and notes pages reachable from it. Keep the app's normal user session and use the existing plugin tool transport. Use existing client assets and tool registrations for embeds and chat. The reusable host can mount a single fragment and load subpages from its declared assets.
- `@jini-ai/agent-plugins/spreadsheets` already owns attachment analysis and a page. Its `/analysis` and `/duckdb` entries are reusable with a compatibility adapter. Its MCP process keeps temporary tables and returns its own recipes and paged results. The Office workbook still needs saved revisions, editing and a grid. `@jini-ai/agent-plugins/slide-design` supplies design guidance. Use existing Jini chart renderers such as `@jini-ai/ui/charts/react` where their results match the deck contract.
- The file processors are published under `@jini-ai/file-processor`. The 0.7.39 `@jini-ai/integrations` export map supplies screenshot and desktop capture integrations. It has no Office reader or writer subpaths. Use the processor's per-format entries for rich DOCX input, XLSX reads and new writes, PDF reads/raster/forms/signing and PDF/DOCX/PPTX/XLSX writes where fidelity tests pass.
- `@jini-ai/platform/object-store` supplies a local filesystem object store and provider interface. Reuse it for blob bytes. Its site artifact provider resolves a deploy/share store. It does not supply the Office Library's item metadata, chat links, revision validation or tombstones. Use `@jini-ai/db/kernel/sqlite` and `@jini-ai/db/sqlite` for transaction and driver boundaries. `@jini-ai/node-adapters/revisions` supplies revision runtime utilities, including ID and hashing helpers. Office still needs the compare-and-swap row contract.

## Contracts and order

All package names below under `@jini-ai/office` and `@jini-ai/agent-plugins/office` are proposed. Keep each core subpath importable without a browser, Electron, native modules or the heavy adapters. Each page loads the host-selected adapter only when it mounts. Each component receives hooks as props and handles absent injection at the mount boundary. Keep functions at complexity 10 or under.

The method lists below describe the Jini-facing shape. Named payloads denote extracted domain or wire types from the cited code. Retain the exact DIFM tool schemas separately from these ports. Each operation that can fail returns or throws a specific code and readable message. Carry existing codes through compatibility shims and map legacy uncoded errors explicitly, including stale revisions, invalid ranges, cancellation, bad formats, missing host capabilities and I/O failures.

```ts
interface RevisionedStore<Row> {
  list(query: RowQuery): Promise<Page<Row>>
  read(key: string): Promise<Versioned<Row> | undefined>
  transact<T>(work: (tx: RevisionedTransaction<Row>) => Promise<T>): Promise<T>
}
interface RevisionedTransaction<Row> {
  read(key: string): Promise<Versioned<Row> | undefined>
  create(key: string, row: Row): Promise<Versioned<Row>>
  compareAndSwap(key: string, expected: number, row: Row): Promise<Versioned<Row>>
  appendHistory(key: string, entry: HistoryEntry): Promise<void>
  readHistory(key: string): Promise<HistoryEntry[]>
  setTrash(key: string, expected: number, trashed: boolean): Promise<Versioned<Row>>
}
interface OfficeBlobStore {
  read(ref: BlobRef, signal?: AbortSignal): Promise<Uint8Array>
  stage(bytes: Uint8Array, signal?: AbortSignal): Promise<StagedBlob>
  publish(staged: StagedBlob): Promise<BlobRef>
  discard(staged: StagedBlob): Promise<void>
}
interface OfficeArtifacts {
  list(query: ArtifactQuery): Promise<ArtifactPage>
  get(ref: ArtifactRef): Promise<Artifact | undefined>
  read(ref: ArtifactRef, signal?: AbortSignal): Promise<Uint8Array>
  save(input: ArtifactWrite, validate: () => void): Promise<Artifact>
  saveBatch(inputs: readonly ArtifactWrite[], validate: () => void): Promise<Artifact[]>
  rename(input: ArtifactRename): Promise<Artifact>
  setShared(input: ArtifactShare): Promise<void>
  setTrash(input: ArtifactTrash): Promise<Artifact>
  download(file: OfficeFile, signal?: AbortSignal): Promise<void>
}
```

U1 adds these storage, artifact, file, chart-image and revision contracts with a memory fixture adapter and an optional SQLite/object-store adapter. Reuse `DocumentLibrary` and `FileExporter` concepts at `features/documents/src/core/library-ports.ts:7`, the checked write pattern in `features/views-design/src/adapters/views/embedded-store.ts:65` and the Jini storage entries above. A write and its history entry commit together. Stage bytes first, check the live revision and source/destination inside publication, publish metadata and links as one logical operation, clean up unreferenced bytes after failure, and preserve the original state on retry. Reuse DIFM's blob cleanup at `features/library-media/src/adapters/trash.ts:9` while its Library owns the bytes.

U2 adds the Office manifest, plugin page routing, existing Jini tool registration integration, locale/token injection and empty host fixture. Expose tools through the same plugin runtime, without new allowlists, refusal policies, small caps or verification gates. Keep spend, post, send and delete as the only approval-card actions. A required signer gesture belongs in the signing UI, and a pending suggestion stays a document state that can be reviewed. Preserve format integrity, host session security and existing on-disk data. See the explicit policy reconciliation under PDF and notes.

Dependencies are release order. Each unit is one Jini PR with focused compatibility fixtures. Parallel lines can land independently.

- U1 → U2 → U5, U7, U9, U12, U14.
- U1 → U3 → U4 → U5 (docs).
- U1 → U6 → U7 (decks).
- U1 → U8 → U9 (workbooks).
- U1 → U10 → U11 → U12 (PDF).
- U4 + U6 + U8 + U10 → U13 (exports).
- U1 + U2 + U5 → U14 → U15 (notes and stickies).
- U5 + U7 + U9 + U12 + U13 + U15 → U16 (Open Marketing composition fixture).

U16 uses a chat table and chart with stable series labels and values to create a deck, document and XLSX. It exercises creation, edit, reopen and export through Office tools with the in-memory host and no DIFM imports. Render the table as editable cells in XLSX and an editable table in the document. Insert the chart using the deck chart model and use the existing document image path where the doc codec needs an image. Compare the workbook values and chart points to the chat source. Test each host with its selected adapters. DIFM can switch a complete piece after its corresponding release. Avoid splitting writes to two implementations during rollout.

## Measurement

`git ls-files features/documents features/notes-office packages/pdf packages/editor packages/sheets | xargs wc -l` returned **35,106** newline counts. This includes **16,648** newline bytes in binary PDF fixtures and TTF fonts, so the five roots have **18,458 text lines**, including tests, config, CSS, licenses and READMEs. The six rows below allocate 17,009 text lines once. The remaining 1,449 are shared catalog, session, UI ports, testing support, package metadata and other shared files. This measurement uses path ownership. It does not count registrations based on the rough tool estimate. Counts are for those five roots. There are **4,466 additional tracked text lines** in the named Office-family wiring inventory below. Shared wiring that serves several pieces would inflate per-piece counts if counted in each row.

For the six counts, assign `packages/editor` and the notes-office document adapter, migration, import, Word adapter, document port and document tools to docs. Assign documents files under `slides/`, its `core/slide-*` and `core/deck-store.ts` to deck, except the slide export file. Assign documents files under `sheets/` and `core/sheets-service.ts`, plus `packages/sheets`, to sheets. Assign documents files under `pdf/` and `pdfs/`, `core/pdf-*`, and the PDF page, layout, field, viewer and scroll tests, plus text under `packages/pdf`, to PDF. Export owns `tools/office-export.ts` and `react/slides/export.ts`. Notes owns the note and sticky stores, migration, services, catalogs, edit/search tools, note/link/backlink/quick-note/task-draft components, sticky components and SQLite test helper. Shared Office catalog and UI files are counted once in the shared subtotal.

The supplemental count is a filename inventory for embedded editor and Office integration files, excluding tests, fixtures and navigation definitions. Cross-feature files such as chat transport and trash are identified at their integration points below. Their unrelated code is outside the totals.

```sh
git ls-files features/views-design/src/{adapters/views,react/views,tools/views} \
  apps/desktop/src/{main,renderer,preload,contracts,web-host} \
  features/library-media/src/adapters packages/contracts/src |
  rg '(/embedded[^/]*|/Embedded(Editor|Sheet).tsx|/editor-ports.ts|/live-document.ts|/office[^/]*|/documents[^/]*|/(.*deck.*|.*Deck.*|.*Workbook.*|.*workbook.*|.*sheet.*|.*slides?.*|.*pdf.*|.*sticky.*|.*stickies.*|.*notes?.*|.*word.*))$' |
  rg -v '(fixture|test|/nav/)' | xargs wc -l
```

## Docs editor and tools

**2,304 lines. Hard.** TipTap wraps ProseMirror. `packages/editor/src/document.tsx:2` uses its history and schema, and `packages/editor/src/word-extensions.ts:1` defines document-specific marks and nodes. The agent operates on HTML blocks with a separate editor engine at `features/views-design/src/adapters/views/embedded-documents.ts:21`. Both must agree on serialization, IDs, marks, selection and undo boundaries.

- Storage couples the Office record and quick-note metadata in `features/notes-office/src/adapters/office.ts:22` to `embedded_editors` and `embedded_editor_log` in `features/views-design/src/adapters/views/embedded-store.ts:17`. Note-source writeback and expected source revision are in `features/views-design/src/adapters/views/embedded.ts:258`. The older `desktop_library_documents` table and references are in `features/notes-office/src/adapters/documents-migration.ts:2`; Office resolves `NOTE:`, `DOC:`, `LIB:` and `OFFICE:` at `features/views-design/src/adapters/views/embedded.ts:88`.
- The renderer injects desktop navigation, selection, asset picking, chat focus and hooks at `apps/desktop/src/renderer/composition/embedded-editor.tsx:51` and `apps/desktop/src/renderer/composition/notes-office.tsx:90`. Keep the live request/response bridge at `packages/contracts/src/live-document.ts:17` and the checked chat IPC at `apps/desktop/src/main/composition/transport/chat.ts:75`. Decouple the legacy Word worker via the process port at `features/notes-office/src/core/word-process.ts:1` and desktop binding at `apps/desktop/src/main/composition/bridges/notes-word.ts:2`. Map feature copy and tokens from `features/notes-office/src/core/office-i18n.ts:1`, `features/views-design/src/core/views-i18n.ts:1` and `packages/editor/src/editor.css:1` through host locale and appearance.
- Registry and live edit ownership are coupled at `apps/desktop/src/main/composition/bridges/views-embedded-tools.ts:43` and `features/views-design/src/tools/views/embedded-tools.ts:231`. Suggestions and per-editor undo are persisted at `features/views-design/src/adapters/views/embedded-store.ts:32`. Office trash has its own flag, revision and registry inverse at `features/notes-office/src/tools/office.ts:109`. Legacy document trash and linked Library visibility are wired at `apps/desktop/src/main/composition/bridges/admin-trash-workspace.ts:15` and `apps/desktop/src/main/composition/bridges/notes-office.ts:39`. Keep suggestion review in the editor. Route actual deletion through the host delete action.

**Home.** `@jini-ai/office/docs`, optional `@jini-ai/office/docs/styles.css`, optional `/docs/tiptap`, `/docs/docx` and `/docs/print`. The docs HTML page lives under `@jini-ai/agent-plugins/office/docs`. Reuse Jini file-processor `readDocxHtml` with a fidelity-tested converter, `docxExporter`, and the existing plugin and UI ports.

```ts
interface DocPort {
  create(input: DocCreate): Promise<DocSnapshot>
  open(target: EditorTarget): Promise<DocSnapshot>
  read(target: EditorTarget, selection?: DocSelection): Promise<DocRead>
  edit(input: DocEdit): Promise<DocSnapshot>
  accept(target: RevisionTarget): Promise<DocSnapshot>
  undo(target: RevisionTarget): Promise<DocSnapshot>
  save(input: DocSave): Promise<DocSnapshot>
  importFile(file: OfficeFile): Promise<DocSnapshot>
  export(input: DocExport): Promise<OfficeFile>
}
```

**Units.** U3 extracts HTML/Markdown transforms, block patches and selection/revision fixtures. U4 ports rich import and headless exports behind adapters. U5 ports the TipTap page, live editor bridge, suggestion controls and doc tools. Share catalog/address plumbing with sheets through U1/U2.

**DIFM swap.** Replace `packages/editor`, `features/views-design/src/adapters/views/embedded-documents.ts`, the document branch of `EmbeddedEditor.tsx` and `features/notes-office/src/tools/document.ts` with imports from `@jini-ai/office/docs` and its TipTap, DOCX and print adapters. Keep the shared Views host and thin catalog/transport binding. Freeze the tool definitions at `features/notes-office/src/tools/document.ts:51`, `features/notes-office/src/tools/office.ts:34` and the patch union at `packages/contracts/src/embedded-editors.ts:33`. Preserve doc catalog, read/edit/save/import/export IDs, optional active record/node selectors, accepted and draft revisions, pending counts and owner-scoped suggestion review. Keep stored HTML, Markdown note sources, DOCX and legacy .doc ingestion, DOCX/PDF export and HTML/Markdown downloads where exposed. Back tests with real document fixtures containing embedded images, formatting, page sections and headers/footers. Keep existing row and history keys with a DIFM storage adapter, so no data migration is needed.

**UNSURE.** Keep chat focus, view-node resolution, task backlinks and OS print delivery in DIFM. They name DIFM resources or a desktop window and can delegate the editor and render work to Jini.

## Slides engine, presenter and tools

**2,606 lines. Hard.** The deck supports structured slides and designed HTML with shared style and chrome. Port both with their existing fidelity and navigation.

- `office_slide_decks` stores draft/history JSON and the revision CAS at `features/documents/src/adapters/slides/store.ts:8` and `:24`. `office_slide_review_markups` lives at `features/documents/src/adapters/slides/markups.ts:7`. Host slug migration and route compatibility are in `apps/desktop/src/main/slide-slug-migration.ts:1` and `apps/desktop/src/renderer/hooks/use-slide-route.ts:1`.
- `difm:decks:request` and `difm:decks:changed` and the `DifmSlideDeck` chat ID are at `packages/contracts/src/slides.ts:4`. The main bridge converts requests into registry calls at `apps/desktop/src/main/composition/slices/documents.ts:61`. Open/present routes and chat preview are registry/host effects at `features/documents/src/tools/slides/tools.ts:117`. Host binds asset resolution to Library sheet ranges and image bytes at `apps/desktop/src/main/slides/assets.ts:1`, and export publication at `apps/desktop/src/main/composition/slices/documents.ts:68`.
- Capture uses Electron `printToPDF` at `apps/desktop/src/main/slides/electron-capture.ts:80` and browser capture at `apps/desktop/src/main/slides/render.ts:48`. Host-specific fullscreen stays behind the presenter binding at `features/documents/src/react/slides/fullscreen.ts:1`. Translate from `features/documents/src/react/slides/slides-i18n.ts:1` and inject tokens/icons currently provided by `apps/desktop/src/renderer/composition/documents.tsx:23`. Keep deck themes, authored HTML/CSS and render isolation through `features/documents/src/adapters/slides/html.ts:1` and `features/documents/src/adapters/slides/tailwind.ts:1`.
- Reuse deck history at `features/documents/src/core/deck-store.ts:1` and turn undo at `features/documents/src/tools/slides/tools.ts:243`. Slide removal at `features/documents/src/tools/slides/tools.ts:252` is an existing reversible edit. If the host presents it as delete, use the host delete approval action without adding an Office approval subsystem. Export files remain subject to Library trash and cleanup independently of the source deck.

**Home.** `@jini-ai/office/slides`, optional `@jini-ai/office/slides/styles.css`, optional `/slides/html`, `/slides/pptx` and `/slides/capture`; editor and presenter under `@jini-ai/agent-plugins/office/slides`. Reuse `SlideCapture` and Jini's agentic DOM screenshot contract at `features/documents/src/core/slide-ports.ts:1`, `@jini-ai/integrations/web-screenshot/desktop-page-capture`, the Jini chart path and the file processor PPTX/PDF writers where fixtures show parity. Keep the existing HTML raster-to-PPTX path available if structured codec output differs.

```ts
interface DeckPort {
  list(query: DeckList): Promise<DeckPage>
  get(target: DeckTarget): Promise<DeckSnapshot>
  create(input: DeckCreate): Promise<DeckSnapshot>
  edit(input: DeckEdit): Promise<DeckSnapshot>
  undo(target: RevisionTarget): Promise<DeckSnapshot>
  present(input: DeckPresent): Promise<PresentationState>
  preview(input: DeckPreview): Promise<SlidePreview>
  capture(input: DeckCapture): Promise<SlideImage>
  saveMarkup(input: DeckMarkup): Promise<DeckMarkupResult>
  export(input: DeckExport): Promise<OfficeFile>
}
```

**Units.** U6 ports deck schema, history, slug/ID compatibility, HTML isolation, markup types and rendering/export adapters. U7 ports Slides, presenter/audience pages, chat embed and deck tools, with the host capture port injected.

**DIFM swap.** Replace the `slides/` adapters, React and tool folders under `features/documents/src`, `core/deck-store.ts` and generic render logic in `apps/desktop/src/main/slides/render.ts` with imports from `@jini-ai/office/slides` and its HTML, PPTX and capture adapters. Keep namespaced IPC, chat embed ID and route aliases at the host edge. Use `packages/contracts/src/slides.ts:79` and `features/documents/src/tools/slides/tools.ts:117` as the wire fixtures for every `deck.*` registration, including aliases, optional revision, one-based slide moves and target return types. Preserve full desktop snapshots and compact agent projections, one revision bump per actual change, historical snapshots, saved slugs and ID deep links, markup overlays, presenter clock/notes/fullscreen, and PDF, PNG and PPTX outputs. The DIFM adapter reads and writes current rows unchanged, including older records without slugs. No new data migration.

**UNSURE.** Keep desktop capture lifecycle and app navigation tokens in DIFM initially. Existing Electron and browser capture need environment-specific ownership and cleanup.

## Spreadsheets, Univer and tools

**1,320 lines. Hard.** This includes the portable sheet package and the documents sheet layer. The shared Views workbook tools and grid are in the supplemental inventory.

- Workbook lists and files are bound to Library at `apps/desktop/src/main/composition/bridges/sheet-library.ts:6`. Office catalog rows and editor CAS/history are shared with docs at `features/notes-office/src/adapters/office.ts:22` and `features/views-design/src/adapters/views/embedded-store.ts:17`. Preserve the detached Library copy from `sheet.setRange` at `features/documents/src/tools/sheets/local.ts:31` and saved Office edits from `features/views-design/src/adapters/views/embedded-sheets.ts:124`.
- Node/headless formula and browser Univer are separate dependencies at `packages/sheets/src/adapters/calculate.ts:1` and `packages/sheets/src/adapters/univer.ts:1`. Keep full and embedded layouts, selection/reveal, snapshots and disposal in `features/views-design/src/react/views/EmbeddedSheet.tsx:134`. Inject locale, size, host palette and grid tokens from `features/documents/src/react/sheets/sheets-i18n.ts:1`, `features/views-design/src/core/views-i18n.ts:217` and `apps/desktop/src/renderer/styles/difm-theme.css:49`.
- The `SHEETS_CHANNEL` binding and command registry route are at `apps/desktop/src/main/composition/slices/documents.ts:47`; the Office read/edit tools resolve chat selection and target IDs at `features/views-design/src/tools/views/embedded-tools.ts:165`. Keep the desktop file/drag boundary in `apps/desktop/src/renderer/composition/office-drop.ts:1` and the Library save/download port. Use shared Office trash/inverses at `features/notes-office/src/tools/office.ts:109`; preserve pending-suggestion undo and avoid extra cards for range edits or queries.

**Home.** `@jini-ai/office/spreadsheets`, optional `@jini-ai/office/spreadsheets/styles.css`, optional `/spreadsheets/univer`, `/spreadsheets/univer-calc` and `/spreadsheets/xlsx`. Page under `@jini-ai/agent-plugins/office/spreadsheets`. Reuse Jini `spreadsheets/analysis` and optional `spreadsheets/duckdb` behind the existing SQL/result adapter, and Jini `read/xlsx`, `write/xlsx` and `csv-dialect` where fixtures prove match. Reuse the charts API for chat/deck content.

```ts
interface WorkbookPort {
  create(input: WorkbookCreate): Promise<WorkbookSnapshot>
  open(target: EditorTarget): Promise<WorkbookSnapshot>
  readRange(input: WorkbookRange): Promise<RangeResult>
  edit(input: WorkbookEdit): Promise<WorkbookSnapshot>
  accept(target: RevisionTarget): Promise<WorkbookSnapshot>
  undo(target: RevisionTarget): Promise<WorkbookSnapshot>
  inspect(input: SheetInspect): Promise<SheetDescription>
  query(input: SheetQuery): Promise<SheetQueryResult>
  importFile(file: OfficeFile): Promise<WorkbookSnapshot>
  export(input: WorkbookExport): Promise<OfficeFile>
}
```

**Units.** U8 ports snapshot model, range operations, formulas and read/write adapters with format fixtures, including original-workbook preservation. U9 ports the optional Univer page, reveal/suggestion UI, sheet tool wiring and query parity fixtures.

**DIFM swap.** Replace `packages/sheets`, the sheet service/adapter/tools in `features/documents`, and `features/views-design/src/adapters/views/embedded-sheets.ts` and `features/views-design/src/react/views/EmbeddedSheet.tsx` with imports from `@jini-ai/office/spreadsheets` and its Univer, calculation and XLSX adapters. Preserve the two tool families from `features/documents/src/tools/sheets/tools.ts:1`, `features/documents/src/tools/sheets/local.ts:1`, `features/notes-office/src/tools/office.ts:34` and `features/views-design/src/tools/views/embedded-tools.ts:177`. Keep zero-based cell edits, A1 ranges, exact tool result wrappers, next-selection/active-sheet behavior, output Library copies and pending edits/revision data. Preserve CSV quoting/formula treatment, XLSX formula caches, number formats and original workbook parts where the existing writer preserves them at `packages/sheets/src/adapters/xlsx.ts:116`. Keep the current Univer grid JSON on disk and existing Office and Library IDs. No migration with the existing row adapter.

**UNSURE.** Keep the Library file picker, Office route and task/workspace references in DIFM. Workbook editing and chart data can run without those app surfaces.

## PDF engine, signing, viewer and tools

**9,087 lines. Hard.** Includes text fixtures, font licenses and tests. Binary fixtures and fonts are additional assets and must move with compatible codecs and their licenses. The reader, browser viewer, renderer workflow and durable signing state have separate seams.

- `pdf_signing_drafts`, `pdf_signing_appearance` and `pdf_signing_audit` are defined at `features/documents/src/adapters/pdf/signing-store.ts:7`; completed copies and audit writes are orchestrated at `features/documents/src/adapters/pdf/signing.ts:52`. PDF entries are derived from Library items and statuses at `features/documents/src/core/pdf-library.ts:1` and `features/documents/src/core/pdf-catalog.ts:1`. Existing PDF Library migration is at `features/library-media/src/adapters/pdf-migration.ts:1`. Keep source IDs, signed copy IDs, appearance IDs and digest references. Host trash can remove Library entries and process blob cleanup at `features/library-media/src/adapters/trash.ts:9`.
- `apps/desktop/src/main/composition/transport/pdf.ts:9` maps viewer and signing channels to exact registry names and shaped results. Electron file pick/save, downloads and viewer assets are bound at `apps/desktop/src/main/composition/slices/documents.ts:37` and `apps/desktop/src/main/pdf/dialogs.ts:1`. Pull the page-size preference out of the host bind at `apps/desktop/src/main/composition/slices/documents.ts:26`. Preserve viewer/scroll navigation, search, page observation and form state. Rebind `apps/desktop/src/renderer/pages/pdf/adapter.ts:1` and inject the renderer's theme and controls at `apps/desktop/src/renderer/composition/documents.tsx:23`. Retain PDF and list copy from `features/documents/src/react/pdf/pdf-i18n.ts:1` and `features/documents/src/react/pdfs/pdfs-i18n.ts:1`, signing fonts, ink, sheet/overlay layout and labels.
- `features/documents/src/tools/pdf/signing-batch-commands.ts:78` and `features/documents/src/tools/pdf/signing-commands.ts:157` currently use approval cards for signature work, including ordinary draft filling. `features/documents/src/tools/pdf/signing-questions.ts:59` collects a genuine signer response. Keep human capture/adoption of a new or reusable mark, cancellation, preview, audit and revision/appearance recheck. Jini should let ordinary draft fill run directly. For applying a saved mark or finalizing when a signer action is needed, reuse the signing page to obtain the signer gesture bound to the reviewed source and revision. Do not treat this as a generic tool approval card. Keep the existing DIFM wrapper until this product behavior change is explicitly resolved as part of the DIFM swap. If send/post/delete/spend is requested in addition, the host handles approval for that action.
- Command context and Library link checks enter at `features/documents/src/tools/pdf/access.ts:1`. Batch and field undo live in the signing service at `features/documents/src/core/pdf-signing-service.ts:25` and command hooks at `features/documents/src/tools/pdf/signing-commands.ts:67`. Keep the transaction boundary, original-untouched signed copy, optional certificate output, flattened appearances, field undo and publish-time revision checks. Existing human actions do not require a simulated signature.

**Home.** `@jini-ai/office/pdf`, optional `@jini-ai/office/pdf/styles.css`, optional `/pdf/pdfjs-browser`, `/pdf/pdfjs-node`, `/pdf/pdf-lib` and `/pdf/fonts`; viewer and signing pages under `@jini-ai/agent-plugins/office/pdf`. Reuse the `PdfApi` abstraction at `packages/pdf/src/index.ts:1`, existing viewer and signing interfaces, and published `@jini-ai/file-processor/read/pdf/browser`, `read/pdf-raster` and `write/pdf` helpers, including `findPdfSignatureWidgets`, `signPdfCopy`, `fillPdfForm`, `editPdfPages` and `mergePdfs`. Keep mismatched layout, flattened-field or appearance behavior in optional reusable adapter code pending fixture parity.

```ts
interface PdfPort {
  list(query: PdfQuery): Promise<PdfPageList>
  open(target: PdfTarget): Promise<PdfViewState>
  inspect(target: PdfTarget): Promise<PdfInspection>
  find(input: PdfFind): Promise<PdfMatches>
  setView(input: PdfViewPatch): Promise<PdfViewState>
  layout(input: PdfLayoutRequest): Promise<PdfPageLayout[]>
  pageImage(input: PdfPageImage): Promise<OfficeFile>
  editPages(input: PdfPageEdits): Promise<PdfEditResult>
  signingState(target: PdfTarget): Promise<PdfSigningState>
  detectFields(target: PdfTarget): Promise<PdfSigningSuggestion[]>
  editDraft(input: PdfDraftEdit): Promise<PdfSigningDraft>
  applyBatch(input: PdfSigningBatch): Promise<PdfSigningDraft>
  adoptAppearance(input: PdfAppearanceAdoption): Promise<void>
  finishSigning(input: PdfSigningFinish): Promise<PdfSigningDraft>
  export(input: PdfExport): Promise<OfficeFile>
}
```

**Units.** U10 extracts the PDF codec, layout and raster adapters and corpus fixtures. U11 extracts signing drafts, appearance and field lifecycle with before/after concurrency and audit fixtures. U12 ports viewer/signing UI, host preferences and PDF tool manifest with page parity and signing-gesture coverage.

**DIFM swap.** Replace `packages/pdf`, `features/documents/src/adapters/pdf`, the PDF core and tool files and `features/documents/src/react/{pdf,pdfs}` with imports from `@jini-ai/office/pdf` and its PDF adapters. Keep channel adapters as long as old renderer routes depend on them. Freeze `apps/desktop/src/contracts/{pdf,pdf-signing}.ts`, `apps/desktop/src/main/composition/transport/pdf.ts:9`, and registrations in `features/documents/src/tools/pdf` as compatibility fixtures, including the camelCase bridge IDs, agent projections, batch/field revisions, placement coordinates and shapes for bytes, images and records. Check reopening existing drafts, cancellation, stale approval/gesture, mark adoption, page edits and signed copy open/download. Keep original PDF bytes, Library statuses and all signing tables through the compatibility adapter. No migration. If a later host elects to adopt a new store, copy draft, appearance, audit and Library associations in one idempotent migration before switching reads.

**UNSURE.** Keep DIFM's signer-dialog bridge and approval-card compatibility at the host during the transition. The owner must decide when to replace the existing signing cards with in-page signer gestures. Keep native file dialogs and Library deletion in DIFM while they serve other features.

## office.export

**159 lines. Medium.** Counts the command and slide renderer export helpers in the five roots. The headless doc/workbook codecs and Library binding are in the supplemental measurement.

- `features/notes-office/src/tools/office-export.ts:16` binds `editorExportInput`, caller context and the saved-revision workflow. The desktop binds it to the DIFM registry at `apps/desktop/src/main/composition/bridges/views-documents.ts:15`. The same file at `apps/desktop/src/main/composition/bridges/views-documents.ts:19` checks the current Office catalog/trash state, and at `apps/desktop/src/main/composition/bridges/views-documents.ts:26` saves into Library. `features/library-media/src/adapters/office-exports.ts:7` publishes related exports and returns paths/references. `features/library-media/src/adapters/migration.ts:2` and `features/library-media/src/adapters/migration.ts:16` own Library item/link rows. Library trash cleanup is at `features/library-media/src/adapters/trash.ts:9`.
- `packages/contracts/src/embedded-editors.ts:59` and `packages/contracts/src/renderer-command.ts:119` carry renderer export arguments/results. Desktop's download bridge starts at `apps/desktop/src/renderer/composition/documents-export.ts:1`. The editor publish path resolves source images and workbooks at `features/views-design/src/adapters/views/embedded.ts:140`; formatted doc export is at `features/views-design/src/adapters/views/embedded-exports.ts:94`. Keep locale/copy via `features/notes-office/src/core/office-i18n.ts:1` and the existing editor labels in `features/views-design/src/core/views-i18n.ts:1`. Page styles come from the document/workbook snapshot and optional render adapters. Export copies do not need an approval card. Keep edit undo separate from any later delete of the exported file.

**Home.** `@jini-ai/office/export`, optional `@jini-ai/office/export/styles.css` and the existing format adapter subpaths, with the tool in `@jini-ai/agent-plugins/office` and export controls on the editor pages. Reuse `OfficeArtifacts` and the Jini processor format writers. A host can call `render(input: SavedExportRequest): Promise<OfficeFile>` or `publish(input: SavedExportRequest, destination: ArtifactDestination): Promise<ExportArtifact>`. Keep validation and publication coupled in the artifact port.

**Units.** U13 ports saved-revision dispatch, host-neutral bytes and artifact publication, with parallel-write races, MIME/filename, cancellation and late revision validation fixtures.

**DIFM swap.** Replace `features/notes-office/src/tools/office-export.ts` and generic export/render functions in `features/views-design/src/adapters/views/embedded-exports.ts` and `features/documents/src/react/slides/export.ts` with imports from `@jini-ai/office/export` and the corresponding format adapters. Keep the Library adapter in `views-documents.ts`. Preserve the `{ id, node?, revision, format, sheet? }` request, the renderer byte reply and the agent result `{ libraryId, name, reference, path, pendingSuggestions: 0 }` from `packages/contracts/src/office.ts:92`. Check active record, revision and trash at publish time. Preserve existing differences between `office.export` at a saved revision and `doc.export` with live editor synchronization. Pending review produces a specific code and text and does not accept edits implicitly. Keep existing filenames, MIME checks, chat linkage, asset resolution and on-disk formats. No migration.

**UNSURE.** Keep DIFM file paths, download UI, Library organization and trash ownership at the host. Open Marketing can supply its own artifact destination using the same exporter.

## Notes and stickies

**1,533 lines. Medium.** Stickies are notes with extra state. Quick notes cross into the shared Office catalog.

- `notes` and `notes_links` are at `features/notes-office/src/adapters/notes-migration.ts:2`, and sticky JSON is added at `features/notes-office/src/adapters/notes-migration.ts:31`. Revisioned writes and link updates live in `features/notes-office/src/adapters/sqlite.ts:17`. Sticky projection and ordering use `features/notes-office/src/adapters/stickies.ts:11`. Quick notes share source revisions with the docs editor via `features/notes-office/src/adapters/office.ts:54` and `features/views-design/src/adapters/views/embedded.ts:258`.
- `apps/desktop/src/main/composition/bridges/notes-office.ts:37` injects task, PDF, Library, DB and trash access. `apps/desktop/src/main/composition/transport/notes-office.ts:25` maps note/sticky IPC to the command registry. Native windows use sender-bound channels and Electron lifecycle at `apps/desktop/src/main/stickies/windows.ts:111` and `apps/desktop/src/preload/sticky-window.cts:1`. Use the same sticky data on browser and desktop. Map window pin/unpin to the optional host window port.
- Keep note, sticky and Office copy from `features/notes-office/src/core/notes-i18n.ts:1`, `features/notes-office/src/core/stickies-i18n.ts:1` and the host catalog at `apps/desktop/src/renderer/pages/stickies/stickies-i18n.ts:1`. Inject theme, dialogs, links and task controls at `apps/desktop/src/renderer/composition/notes-office.tsx:41` and `apps/desktop/src/renderer/composition/stickies.tsx:18`.
- Keep delete approval bound to current revision at `features/notes-office/src/tools/edits.ts:79` and `features/notes-office/src/tools/stickies.ts:59`. Keep undo at `features/notes-office/src/tools/edits.ts:52`, and retain board and window updates when trash unpins a sticky at `apps/desktop/src/main/composition/bridges/admin-trash-workspace.ts:10`. Keep Library/PDF backlinks and linked task conversion at `apps/desktop/src/main/composition/bridges/notes-office.ts:94` and `features/notes-office/src/core/stickies.ts:1`.

**Home.** `@jini-ai/office/notes` and `@jini-ai/office/stickies`, optional `@jini-ai/office/notes/styles.css` and `@jini-ai/office/stickies/styles.css`, pages under `@jini-ai/agent-plugins/office/notes` and `@jini-ai/agent-plugins/office/stickies`. Reuse U1 SQLite, doc editor and artifact ports. `@jini-ai/memory` exposes `createNoteStore` for file-backed memory entries, with a different model from Office note/link and sticky rows. Keep those rows behind the Office adapter. Expose the existing service operations as typed methods, including `list(query: NoteQuery)`, `get(id: string)`, `save(input: NoteWrite)`, `remove(target: RevisionTarget)`, `links(id: string)`, `backlinks(target: NoteLink)`, `listStickies(query: StickyQuery)`, `mutateSticky(input: StickyMutation)` and `toTask(target: RevisionTarget)`. Inject task creation and window show/hide as host ports.

**Units.** U14 extracts linked-note persistence, Markdown editor page, tools and quick-note integration. U15 ports the sticky board, window page, move/pin/unpin tools and native-window port, with stale/delete/restore and convert-to-task fixtures.

**DIFM swap.** Replace note/sticky stores, components, catalogs and commands under `features/notes-office` with imports from `@jini-ai/office/notes` and `@jini-ai/office/stickies`. Keep the routing/IPC composition and native sticky window adapter. Use `features/notes-office/src/tools/{catalog,edits,search,stickies}.ts` and `packages/contracts/src/{notes,stickies}.ts` as the exact fixtures for `note.*` and `stickies.*`. Keep Markdown, tag/link shapes and sorting/search, window bounds and pin status, separate note/editor revisions, converted task backlink, and existing note and Office IDs. Preserve trash restore and stale-undo outcomes. Keep existing SQLite rows, link targets and sticky JSON through the host adapter. No migration.

**UNSURE.** Keep DIFM task links, task conversion mapping and Electron sticky window lifecycle as host services. The shared board and notes service should also work in a browser.

## Styling

Jini ships one `@jini-ai/office` package with independent `/docs`, `/spreadsheets`, `/slides`, `/pdf`, `/export`, `/notes` and `/stickies` subpaths, plus the `@jini-ai/agent-plugins/office` plugin. Each piece ships its default stylesheet as a separate optional `styles.css` import. The styling API for default CSS is exclusively `--jini-office-*` custom properties. Components expose stable classes and data attributes so a host can override those variables, add CSS, or omit the default stylesheet altogether. Keep document content styles, canvas geometry and engine-generated state as adapter or content inputs. The default theme contract covers component chrome.

DIFM should initially import the optional stylesheets and retain its shell, portal and native-window CSS. The proposed hooks below identify styling seams to preserve during each swap. Keep existing hooks where they already express the seam. Engine adapters own their internal selectors and map them to the public hooks and Office variables.

### All pieces

- `apps/desktop/src/renderer/styles/difm-theme.css:7`, `apps/desktop/src/renderer/styles/difm-theme.css:28` and `apps/desktop/src/renderer/styles/difm-theme.css:66` — Host root theme and color-scheme attributes select the light/dark palette and shared shapes. Keep these selectors in DIFM and alias their resolved values into Office surface, accent, border, focus and radius variables, including on portal roots.
- `apps/desktop/src/renderer/styles/themes.css:11`, `apps/desktop/src/renderer/styles/themes.css:31` and `apps/desktop/src/renderer/styles/themes.css:184` — DIFM loads Inter, Geist and Geist Mono and switches sans families through `data-font`. Retain the host font loading and map to `--jini-office-font-body`, `--jini-office-font-heading` and `--jini-office-font-mono`.
- `apps/desktop/src/renderer/styles/base.css:5` and `apps/desktop/src/renderer/styles/base.css:19` — Host resets, inherited typography, native inputs, focus and selection affect Office markup. Keep host base rules. Expose stable Office field/button hooks and use Office variables for default focus, control size and selection.
- `apps/desktop/src/renderer/main.tsx:19` and `apps/desktop/src/renderer/shared/IconButton.tsx:11` — DIFM loads the Jini Remix icon CSS and injects glyphs and buttons. Keep host icon slots and classes, including the button's custom-class override and 16px glyph sizing.

### Docs

- `packages/editor/src/editor.css:3` and `packages/editor/src/editor-defaults.css:1` — Editor controls and fallback canvas colors depend on scoped defaults plus focus, pressed, expanded and disabled states. Retain the control hooks and map defaults to `--jini-office-docs-*` variables.
- `packages/editor/src/editor.css:52` and `packages/editor/src/editor.css:120` — TipTap/ProseMirror selectors style the editable surface, Markdown fallback, headings, paragraphs, blockquotes, images, code overflow and table cells, including selected cells, task-list DOM and first-child spacing. Keep the engine selectors inside the adapter behind a stable editable-surface hook and Office paper, cell-selection and heading variables.
- `packages/editor/src/editor.css:74` and `packages/editor/src/editor.css:161` — Page canvas and dimensions depend on `data-paged`, `data-paper`, `data-orientation` and `data-margin`. Preserve those attributes and expose `--jini-office-docs-paper-width`, `--jini-office-docs-paper-min-height` and `--jini-office-docs-page-padding`.
- `packages/editor/src/editor.css:87` and `packages/editor/src/editor.css:139` — Fixed/floating toolbar layout, nested overflow menus, swatches, glyph sizing, status and stacking rely on toolbar variants, child selectors and SVG markup. Keep the toolbar, menu and glyph hooks, with Office spacing and layer variables.
- `packages/editor/src/simple-controls.tsx:147` and `packages/editor/src/simple-controls.tsx:342` — Swatch values and caret-relative slash-menu placement are computed inline, with the menu portaled outside the editor. Keep runtime values on stable swatch and slash-menu hooks and make Office variables available at the portal.
- `packages/editor/src/simple-controls.tsx:229` — A ResizeObserver moves controls into overflow below 965px. Preserve the measured toolbar and overflow hooks.
- `packages/editor/src/document.tsx:20`, `packages/editor/src/document.tsx:198` and `packages/editor/src/word-extensions.ts:12` — Inline font, size, zoom, paragraph alignment, line spacing, indentation and highlight carry document or editor state. Preserve serialization and adapter rendering, with a stable zoom wrapper and `--jini-office-docs-zoom` for the live scale.
- `packages/editor/src/editor.css:149` — Title, subtitle, page break, column, region, comment, contents and footnote styles rely on serialized data attributes. Preserve these attributes in editing, print and export.
- `features/views-design/src/react/views/embedded-editors.css:4`, `features/views-design/src/react/views/embedded-editors.css:16` and `features/notes-office/src/react/office.css:22` — DIFM supplies embedded header/menu placement, suggestion stripe, full-page height and sticky Office tabs/toolbar offsets. Keep host layout CSS on the embedded shell, `data-office`, `data-suggested` and the stable toolbar hook.
- `apps/desktop/src/renderer/composition/embedded-editor.tsx:42` — Desktop injects editor glyphs, icon buttons and file-drop UI. Keep these components and their host CSS in DIFM.

### Slides

- `features/documents/src/react/slides/slides.css:14`, `features/documents/src/react/slides/slides.css:160` and `apps/desktop/src/renderer/styles.css:21` — Cover type uses container units and editor reflow depends on the host's named `difm-content` container, viewport width and reduced motion. Preserve the slide root and cover hooks and keep the host container binding.
- `features/documents/src/react/slides/slides.css:28` — Host shell, file viewer and navigation react to the editor root and fullscreen toolbar. Keep those rules in DIFM against a stable editor root and `data-fullscreen`.
- `apps/desktop/src/renderer/styles.css:24` and `apps/desktop/src/renderer/components/workspace-dialog.css:102` — The file viewer stretches editor roots and the workspace stylesheet shares dialog header, sizing and backdrop rules with slide modals. Keep these host selectors against stable editor and modal hooks.
- `features/documents/src/react/slides/slides.css:57` and `features/documents/src/react/slides/slides.css:130` — Filmstrip selection and presenter layout rely on `aria-current`, dialog `open`, `data-audience` and hidden notes/clock layout. Retain these state hooks and the preview canvas hook.
- `features/documents/src/react/slides/slides.css:114` and `features/documents/src/react/slides/slide-dialogs.css:1` — Native dialog backdrops, wide/markup variants, asset button styling and markup dock child positioning depend on markup and specificity. Keep dialog variant, backdrop, action and dock hooks and expose `--jini-office-slides-dialog-scrim`.
- `features/documents/src/react/slides/SlidesPage.tsx:18` and `features/documents/src/react/slides/DeckEditor.tsx:93` — List covers and filmstrip covers get background, ink and accent from the slide model. Preserve the per-slide values on stable cover hooks using `--jini-office-slides-cover-bg`, `--jini-office-slides-cover-ink` and `--jini-office-slides-cover-accent`.
- `features/documents/src/react/slides/slide-design.ts:7` and `features/documents/src/react/slides/slide-design.ts:25` — Built-in palettes and canvas font measurement, wrapping and fitting are JS-driven. Keep the design model and shared drawing/capture inputs behind the preview hook.
- `features/documents/src/react/slides/HtmlSlide.tsx:28`, `features/documents/src/react/slides/HtmlSlide.tsx:63` and `features/documents/src/react/slides/HtmlDeckTools.tsx:92` — Resize-driven iframe scaling and markup stage ratio are computed inline. Keep the iframe scale and stage aspect ratio as adapter state with stable preview/stage hooks.
- `features/documents/src/adapters/slides/html.ts:17`, `features/documents/src/adapters/slides/html.ts:58` and `features/documents/src/adapters/slides/tailwind.ts:16` — Isolated authored HTML, chart geometry, optional header/footer, compiled design utilities and embedded fonts determine rendered output. Keep the iframe boundary and adapter design tokens/font assets through capture and export.
- `apps/desktop/src/renderer/composition/documents.tsx:43` — Slide controls reuse host icons, heading and dialog components. Keep DIFM chrome through those injected slots.

### Spreadsheets

- `apps/desktop/src/renderer/styles/difm-theme.css:49` — Scoped light and dark aliases win over Univer's injected root palette for ribbon, formula bar and portaled menus. The adapter should map `--jini-office-spreadsheets-grid-surface`, `--jini-office-spreadsheets-grid-surface-raised`, `--jini-office-spreadsheets-grid-border` and `--jini-office-spreadsheets-grid-ink` to those engine variables at the engine and portal scopes.
- `packages/sheets/src/adapters/univer.ts:10` and `packages/sheets/src/adapters/univer.ts:122` — The Univer preset brings engine layout CSS and uses imperative dark-mode toggling. Keep the adapter's structural CSS available with the opt-in stylesheet and sync the engine to resolved host appearance.
- `features/views-design/src/react/views/EmbeddedSheet.tsx:116` and `features/views-design/src/react/views/EmbeddedSheet.tsx:136` — A dedicated mount element, nonzero viewport measurements and live theme updates drive grid placement and canvas sizing. Preserve a stable grid mount hook and adapter lifecycle.
- `features/documents/src/react/sheets/sheets.css:2` and `features/views-design/src/react/views/embedded-editors.css:21` — Grid sizing uses clamped heights, absolute mount geometry and a different full-page viewport calculation. Keep the host `data-office` sizing rule on the stable grid hook, with `--jini-office-spreadsheets-grid-height` and `--jini-office-spreadsheets-grid-min-height`.
- `features/views-design/src/react/views/embedded-editors.css:11` and `features/views-design/src/react/views/embedded-editors.css:53` — Embedded actions right-align menus, and compact previews rely on scroll and a collapsed table. Keep file-action, menu and preview-table hooks for these layouts.
- `features/views-design/src/react/views/EmbeddedSheet.tsx:37` and `apps/desktop/src/renderer/composition/embedded-editor.tsx:42` — The desktop injects the numeric chart renderer and file-drop/icon chrome. Preserve the chart slot, chart card hook and existing chart style/series inputs.
- `features/chat/src/react/ChatCharts.tsx:111` and `features/chat/src/react/ChatCharts.tsx:152` — The injected chart computes label wrapping, plot width and height from its data and measured width. Keep those chart renderer inputs and layout behavior through the chart slot.

### PDF

- `features/documents/src/react/pdf/pdf.css:24` and `features/library-media/src/react/files/viewer-sheet.css:27` — Viewer scroll room depends on the host sheet's open/overlay state and computed size. Keep sheet layout in DIFM and bridge its scroll reservation to `--jini-office-pdf-overlay-scroll-room`.
- `features/documents/src/react/pdf/PdfViewer.tsx:127`, `features/documents/src/react/pdf/PdfViewer.tsx:184` and `features/documents/src/react/pdf/PdfViewer.tsx:270` — JS measures the viewport and applies zoom, page aspect ratio and normalized search rectangles. Preserve the stage, paper and highlight hooks and `--jini-office-pdf-scale`.
- `features/documents/src/react/pdf/pdf.css:34` and `features/documents/src/react/pdf/PdfFields.tsx:103` — DIFM uses a raster canvas with its own highlight and form layers. Keep their stable hooks, normalized widget bounds, pointer-event routing, focus state and container-relative form text sizing. `packages/pdf/src/adapters/pdfjs-text.ts:60` handles extracted text, while the viewer styles its own overlays.
- `features/documents/src/react/pdf/PdfSigningPage.tsx:125`, `features/documents/src/react/pdf/PdfSigningPage.tsx:188` and `features/documents/src/react/pdf/pdf.css:86` — Signing tabs and suggestions use inline placement, drag/resize handles, `data-drop`, `data-active`, `data-completed` and container-relative sizing. Keep these hooks and map paper, suggestion, done, active and focus colors from `apps/desktop/src/renderer/styles/themes.css:152` to `--jini-office-pdf-*` roles.
- `apps/desktop/src/renderer/styles/themes.css:15`, `apps/desktop/src/renderer/theme/difm-theme.ts:29` and `features/documents/src/react/pdf/SignatureDialog.tsx:16` — Great Vibes, Allura and Sacramento faces, selected font stack and runtime signature length drive previews. Preserve licensed font assets through `/pdf/fonts`, with a stable signature preview hook, `data-signature-font` and `--jini-office-pdf-signature-length`.
- `features/documents/src/react/pdf/signing-images.tsx:18` and `features/documents/src/react/pdf/pdf.css:119` — Signature art retains canvas font and ink inputs, touch behavior, drawing aspect ratio, dialog backdrop and review layout. Keep art and dialog hooks and the host-provided canvas inputs alongside the Office ink and scrim variables.
- `features/documents/src/react/pdfs/pdfs.css:6`, `features/documents/src/react/pdfs/pdfs.css:23` and `features/notes-office/src/react/office.css:8` — Drop, list and badge chrome depends on `data-over`, `data-tone`, pressed state, sibling rows and a shared Office hover selector. Keep stable row/drop/badge hooks and keep DIFM's cross-feature hover rule in host CSS.
- `apps/desktop/src/renderer/styles/light-neutral.css:15` — Host light mode adjusts catalog badge treatment, including the accent tone. Keep the DIFM override on the stable badge hook and `data-tone`.
- `apps/desktop/src/renderer/composition/documents.tsx:24` and `apps/desktop/src/renderer/composition/documents.tsx:43` — Host viewer sheet, icons, tabs, dialogs, file-drop hint and backlinks supply PDF chrome. Keep their styling with DIFM's injected components.

### Export

- `features/views-design/src/react/views/EmbeddedEditor.tsx:119` and `features/views-design/src/react/views/embedded-editors.css:12` — The document file-action menu relies on editor markup and trailing-edge alignment. Preserve the export action and menu hooks in the editor pages so DIFM can retain its positioning.
- `features/views-design/src/react/views/EmbeddedEditor.tsx:140` and `features/views-design/src/react/views/embedded-editors.css:34` — Print creates a temporary DOM root and document-dependent print rules. Keep the print root, paper/ink/font variables and serialized page-break, columns and paragraph hooks. Keep hiding the surrounding app and delivering to OS print in DIFM.
- `features/views-design/src/adapters/views/embedded-exports.ts:13`, `features/views-design/src/adapters/views/embedded-exports.ts:44` and `features/views-design/src/adapters/views/embedded-exports.ts:100` — Headless document output depends on embedded fonts, font normalization, inline paragraph styling and format-specific layout rules. Keep these in the format adapters with the same content attributes, margins and font mappings.
- `features/documents/src/react/slides/export.ts:74` and `packages/sheets/src/adapters/xlsx.ts:116` — Slide font/geometry conversion and XLSX snapshot formatting affect the exported artifact. Preserve these adapter inputs and resulting file styles as content.

### Notes

- `features/notes-office/src/react/notes.css:1` and `features/notes-office/src/react/notes.css:8` — List metadata wrapping, responsive field grids and link/backlink forms rely on child structure and shared action classes. Keep stable note-list, fields, links and actions hooks and leave Library input rules in DIFM.
- `features/notes-office/src/react/office.css:14` and `features/notes-office/src/react/office.css:28` — Scrollable Office tabs and responsive catalog rows rely on `data-selected` and the named Office list container. Keep the tab, list and row hooks and the container query.
- `apps/desktop/src/renderer/pages/pages.css:35` — Office catalog filter groups reuse the host segmented control layout and pressed state. Keep DIFM's rule on the stable filter group and `aria-pressed`.
- `apps/desktop/src/renderer/composition/notes-office.tsx:43` and `apps/desktop/src/renderer/composition/notes-office.tsx:90` — Injected headings, icons, dialogs, links and the shared editor give notes the same chrome as Office docs. Keep DIFM slot styling and apply the docs hooks wherever a note opens in the shared editor.

### Stickies

- `features/notes-office/src/react/stickies/stickies.css:6` and `features/notes-office/src/react/stickies/StickiesBoard.tsx:56` — Board/card layout, host card class, `data-color`, `data-dragging` and the drag library's inline transform combine for card appearance and reorder feedback. Keep the state hooks and transform, and expose `--jini-office-stickies-card-bg`, `--jini-office-stickies-card-ink` and `--jini-office-stickies-drag-shadow`.
- `features/notes-office/src/react/stickies/stickies.css:14` — Five color states map to host palette roles and mix at 17% over the surface. Keep `data-color` on cards and pinned windows and map the tint source to `--jini-office-stickies-card-tint`.
- `features/notes-office/src/react/stickies/stickies.css:45` and `features/notes-office/src/react/stickies/stickies.css:57` — Drag handle touch/cursor behavior, native select and textarea layout rely on dedicated controls and editor classes. Retain the handle, editor and control hooks.
- `features/notes-office/src/react/stickies/stickies.css:77` and `features/notes-office/src/react/stickies/StickyWindow.tsx:11` — The separate pinned window has its own color-bearing root and flex layout. Keep stable window and title hooks, with Electron drag regions and button no-drag exceptions in DIFM host CSS.
- `apps/desktop/src/renderer/composition/stickies.tsx:13` — The host supplies icon buttons and localized controls to board/window components. Keep host icon styling through the existing slots.

## Verification at each swap

Capture the registered tool IDs, input schemas, output projections, IPC payloads and translations from the cited baseline before moving code. Compare against fixtures for existing rows, old formats, concurrent writers, cancelled operations, undo and trash. Preserve both the command registry inverse and editor-level undo when both exist. Compare expected formats and semantics, including charts, layout and formulas. Use fixed fixtures for metadata and deterministic bytes where the codec supports them. Start with a test that fails on the missing seam and verify it passes after each Jini unit. Keep the existing test suites and assertions. No runtime changed in this writing job.

## Summary

| Piece | Lines | Difficulty | Jini home | Units | Biggest risk |
| --- | ---: | --- | --- | --- | --- |
| Docs | 2,304 | Hard | `office/docs` + TipTap adapter | U3–U5 | Live edits, persisted suggestions and note revision agree |
| Slides | 2,606 | Hard | `office/slides` + HTML/capture/PPTX adapters | U6–U7 | HTML and structured output fidelity across capture hosts |
| Spreadsheets | 1,320 | Hard | `office/spreadsheets` + Univer/XLSX adapters | U8–U9 | Formulas, snapshot fidelity and preserving original workbook parts |
| PDF | 9,087 | Hard | `office/pdf` + pdf.js/pdf-lib adapters | U10–U12 | Revision-bound signer interaction and atomic signed-copy publication |
| office.export | 159 | Medium | `office/export` | U13 | Stale output published after export rendered |
| Notes and stickies | 1,533 | Medium | `office/notes`, `office/stickies` | U14–U15 | Link and quick-note revision parity, native pin/restore behavior |

## Second opinion and amendments

Second opinion: Gemini (Gemini Neon High), from a different pool than the author (Codex), returned AGREE-WITH-CHANGES. The coordinator (Claude) adopted these changes. Where they conflict with an earlier section, they take precedence.

1. **Artifact port.** Replace the `validate: () => void` closure in `OfficeArtifacts.save` and `saveBatch` with explicit preconditions (`expectedRevision`, source and destination `ifMatch`). These are checked inside publication and can cross an RPC boundary. Move `download()` to a separate host `FileDelivery` port. A browser or desktop save dialog is not persistence.
2. **Split the wide ports.** Split `PdfPort` into `PdfDocumentPort` (list, inspect, find, layout, pageImage, editPages, export), `PdfSigningPort` (signingState, detectFields, editDraft, applyBatch, adoptAppearance, finishSigning) and a page-local `PdfViewerState` (open, setView). Split `DeckPort` the same way: the presenter state (`present`) goes into a page-local `DeckPresenterState`.
3. **Storage.** Keep `RevisionedStore<Row>` as the per-entity CAS primitive. Add a shared SQLite unit of work, so one transaction covers several entities: a doc plus its note writeback, `notes` plus `notes_links`, and PDF signing's draft plus appearance plus audit. Each domain has its own repository port on top of that unit of work.
4. **Refs.** Jini ports take opaque typed refs. The `NOTE:`, `DOC:`, `LIB:` and `OFFICE:` prefix resolution stays in the DIFM adapter.
5. **Order: vertical slice first.** U1 ships its core contracts and the memory fixture first (U1a). The SQLite and object-store adapter (U1b) follows. U2 is then proven end to end with the docs slice (U3 → U4 → U5a) before the deck, workbook and PDF lines start in parallel.
6. **Order: export is a dispatcher.** U13 becomes an early, pluggable `office.export` dispatcher. It lands right after U2. Each format registers its exporter in the unit that ships it (U4, U6, U8, U10), so U13 no longer waits on all four. Its revision, race and late-validation fixtures stay in U13.
7. **Order: notes.** U14 depends on a small source-writeback port defined in U1a, not on U5. Notes and docs then proceed independently.
8. **Smaller units.**
   - U10 → U10a (core plus pdf-lib) and U10b (pdf.js browser/node, raster, layout, corpus fixtures).
   - U12 → U12a (viewer page plus viewer tools) and U12b (signing UI, signer gesture, signing tools).
   - U5 → U5a (TipTap adapter plus page) and U5b (live-editor bridge, suggestion review, doc tools).
   - U7 → U7a (editor plus chat embed) and U7b (presenter/audience pages plus deck tools).
9. **Plugin overlap.** `@jini-ai/agent-plugins/office` reuses `spreadsheets` (analysis and DuckDB) and `slide-design` (guidance) as dependencies and does not fork them. The Office plugin manifest registers each piece as its own sub-page and tool group, so a host can drop any piece. Retiring the older `spreadsheets` page is a later Jini decision, not part of this extraction.
10. **Electron capture.** This moves into Jini as the optional adapter `@jini-ai/office/slides/capture-electron`, behind the existing `SlideCapture` port, together with the browser capture adapter. It replaces the UNSURE keep under Slides. DIFM keeps only the window lifecycle binding.
11. **Stickies stay in the Jini extraction, by owner order.** Gemini suggested keeping stickies out of `@jini-ai/office`. The owner's order names notes and stickies, so they stay in scope under their own `/stickies` subpath. Task creation (`toTask`) and native windows remain host ports, as already specified.

# Table of contents

| Item | Group | Size | Target Jini package | Coordination before removal |
| --- | --- | --- | --- | --- |
| [A1 Documents feature](#a1-documents-feature) | A | L | `@jini-ai/documents` | Preserve deck and signing revisions across existing SQLite rows |
| [A2 Notes and Office feature](#a2-notes-and-office-feature) | A | L | `@jini-ai/documents` | Preserve live drafts, note links and existing Office rows |
| [A3 Rich-text editor](#a3-rich-text-editor) | A | L | `@jini-ai/documents/react` | Preserve the Tiptap schema and round trips |
| [A4 PDF package](#a4-pdf-package) | A | L | `@jini-ai/documents` | PDF.js worker assets, form fidelity and identical mark placement |
| [A5 Sheets package](#a5-sheets-package) | A | L | `@jini-ai/documents` | XLSX formula caches, formatting and browser/Node split |
| [B1 File drop target and passive status](#b1-file-drop-target-and-passive-status) | B | S | `@jini-ai/ui/browser` | Preserve capture behavior inside editors |
| [B2 Translator outside React](#b2-translator-outside-react) | B | S | `@jini-ai/core/text` | Locale getter and shared interpolation contract |
| [B3 Isolated file-reader worker](#b3-isolated-file-reader-worker) | B | M | `@jini-ai/file-processor` | Worker host parity and cancellation with queued requests |
| [B4 Higgsfield bundle and OAuth executable](#b4-higgsfield-bundle-and-oauth-executable) | B | M | `@jini-ai/agent-plugins` | Ship executable and preserve the credit approval boundary |
| [B5 Skill publication hook](#b5-skill-publication-hook) | B | M | `@jini-ai/agent-plugins` | Host registry publication and exact grant semantics |
| [B6 Plugin archive entry stream](#b6-plugin-archive-entry-stream) | B | M | `@jini-ai/plugins/host/node` | Stream lifecycle, archive validation and bundled/unbundled distinction |
| [C01 Slack connector](#c01-slack-connector) | C | M | `@jini-ai/agent-plugins` | Socket Mode reconnect and threaded reply fidelity |
| [C02 Discord connector](#c02-discord-connector) | C | M | `@jini-ai/agent-plugins` | Gateway resume, heartbeat and message dedupe |
| [C03 Signal connector](#c03-signal-connector) | C | M | `@jini-ai/agent-plugins` | Local signal-cli compatibility and delivery ambiguity |
| [C04 WhatsApp connector](#c04-whatsapp-connector) | C | M | `@jini-ai/agent-plugins` | Webhook authenticity, tenant scoping and bounded media |
| [C05 Telegram connector](#c05-telegram-connector) | C | M | `@jini-ai/agent-plugins` | Bot offset and media path/type validation |
| [C06 Email connector](#c06-email-connector) | C | L | `@jini-ai/agent-plugins` | TLS, authenticated sender parsing and UID validity |
| [C07 Messaging routing and persistence](#c07-messaging-routing-and-persistence) | C | L | `@jini-ai/messaging` | Cursor and receipt persistence across revocation and retry |
| [C08 Notification React controls](#c08-notification-react-controls) | C | M | `@jini-ai/ui/notifications` | Preserve unread navigation and subscriptions |
| [C09 Notification inbox and fenced outbox](#c09-notification-inbox-and-fenced-outbox) | C | L | `@jini-ai/notifications` | Fencing and migration compatibility |
| [C10 Deepgram transcription](#c10-deepgram-transcription) | C | M | `@jini-ai/agent-plugins` | Upload and response bounds, speaker timeline |
| [C11 Image generation](#c11-image-generation) | C | M | `@jini-ai/agent-plugins` | Quote matches execution and response size limits |
| [C12 Video generation](#c12-video-generation) | C | M | `@jini-ai/agent-plugins` | Submission identity, interruption receipt and download bounds |
| [C13 OpenAI voice](#c13-openai-voice) | C | M | `@jini-ai/agent-plugins` | Bounded cloud audio and sound format compatibility |
| [C14 Browser speech](#c14-browser-speech) | C | S | `@jini-ai/voice/browser` | Browser speech APIs and local voices |
| [C15 Computer-use provider and handoffs](#c15-computer-use-provider-and-handoffs) | C | L | `@jini-ai/computer-use` | Native lifecycle and approved app scope |
| [C16 Meeting capture and review](#c16-meeting-capture-and-review) | C | L | `@jini-ai/meetings` | Media lifecycle, saved draft and exact review binding |
| [C17 Google Calendar](#c17-google-calendar) | C | M | `@jini-ai/agent-plugins` | Date, timezone and reviewed mutation semantics |
| [C18 Gmail](#c18-gmail) | C | M | `@jini-ai/agent-plugins` | Reviewed send, MIME fidelity and bounded reads |
| [C19 Feed and source monitoring](#c19-feed-and-source-monitoring) | C | L | `@jini-ai/scheduler` | Stable baseline and safe source/fallback admission |
| [C20 OCR and structured recognition](#c20-ocr-and-structured-recognition) | C | L | `@jini-ai/file-processor` | Worker budgets, coordinates and recognition provenance |
| [C21 Stall watchdog and incident log](#c21-stall-watchdog-and-incident-log) | C | M | `@jini-ai/node-adapters/diagnostics` | Preserve attribution and crash-safe incident snapshots |
| [C22 Workspace backups](#c22-workspace-backups) | C | L | `@jini-ai/node-adapters/backup` | Compatibility and interruption recovery across multiple files |
| [C23 Structured memory](#c23-structured-memory) | C | L | `@jini-ai/memory` | Migrations, FTS behavior and reviewed write policy |
| [C24 Post-turn learning](#c24-post-turn-learning) | C | L | `@jini-ai/learning` | Replay-safe decisions and precise undo |
| [C25 Snap-grid canvas](#c25-snap-grid-canvas) | C | M | `@jini-ai/ui/canvas` | Same pointer, keyboard and overlap placement |
| [C26 Media previews and transforms](#c26-media-previews-and-transforms) | C | L | `@jini-ai/file-processor` | Native worker packaging and resource limits |
| [C27 Web search and readable sources](#c27-web-search-and-readable-sources) | C | L | `@jini-ai/web` | Public outbound policy and citation stability |
| [C28 Chat history search](#c28-chat-history-search) | C | M | `@jini-ai/chat/search` | FTS triggers and owner scoping on existing history |
| [C29 Chat run watchdog](#c29-chat-run-watchdog) | C | M | `@jini-ai/chat` | Streaming event classification and timer races |
| [C30 Phone chat, reviews and artifacts](#c30-phone-chat-reviews-and-artifacts) | C | L | `@jini-ai/chat/remote` | Remote identity, concurrent turn fencing and exact review claims |
| [C31 Idle MCP sessions](#c31-idle-mcp-sessions) | C | S | `@jini-ai/mcp/federation` | Close while opening and allow active users to finish on idle |
| [C32 Reviewed skill learning](#c32-reviewed-skill-learning) | C | L | `@jini-ai/agent-plugins` | Version transitions and install-file/storage consistency |
| [C33 Plugin readiness and discovery metadata](#c33-plugin-readiness-and-discovery-metadata) | C | M | `@jini-ai/agent-plugins` | Generic readiness plus product-specific credential overlays |
| [C34 Browser companion framing](#c34-browser-companion-framing) | C | M | `@jini-ai/browser-bridge` | Browser/native wire compatibility and human handoffs |
| [C35 Antigravity native sessions](#c35-antigravity-native-sessions) | C | L | `@jini-ai/engine-agy` | Keep engine scope and foreign config intact |
| [C36 US weather tool](#c36-us-weather-tool) | C | S | `@jini-ai/agent-plugins` | Public-only US coordinates and compact forecast |
| [C37 Home Assistant connector](#c37-home-assistant-connector) | C | M | `@jini-ai/agent-plugins` | Reviewed exact service call and entity scoping |
| [C38 Background residency and login](#c38-background-residency-and-login) | C | M | `@jini-ai/electron` | Distinct native launch implementations |
| [C39 Download receipts](#c39-download-receipts) | C | M | `@jini-ai/electron` and `@jini-ai/ui/browser` | Exact renderer receipt, atomic file names and launch permissions |
| [C40 Localized native dialogs](#c40-localized-native-dialogs) | C | S | `@jini-ai/electron/i18n` | Preserve window-first calls and exact translated fields |
| [C41 Persistent route slugs](#c41-persistent-route-slugs) | C | M | `@jini-ai/platform/storage` | Durable aliases and transactional capture |
| [C42 Plugin catalog translator](#c42-plugin-catalog-translator) | C | S | `@jini-ai/core/text` and `@jini-ai/ui` | Align with B2 without changing plugin fallback order |
| [C43 Real-browser chat evaluation harness](#c43-real-browser-chat-evaluation-harness) | C | L | `@jini-ai/evals` | Isolate real sessions and inject every product selector |
| [C44 Behavioral tool coverage](#c44-behavioral-tool-coverage) | C | L | `@jini-ai/evals/tool-coverage` | Trusted-base policy and assertion receipt ownership |
| [C45 Architecture edge guards](#c45-architecture-edge-guards) | C | M | `@jini-ai/dev-guards` | Configurable layer rules with syntax and CSS parity |
| [C46 SQLite source guards](#c46-sqlite-source-guards) | C | M | `@jini-ai/dev-guards` | Preserve DDL/transaction scanner behavior and stable ratchet identities |
| [C47 Translation source and catalog guards](#c47-translation-source-and-catalog-guards) | C | M | `@jini-ai/dev-guards` | Static catalog assembly and false-positive control |
| [C48 Static parity inventory](#c48-static-parity-inventory) | C | M | `@jini-ai/dev-guards` | Product AST conventions parameterized |
| [C49 Synthetic feed and computer fixtures](#c49-synthetic-feed-and-computer-fixtures) | C | S | `@jini-ai/evals/fixtures` | Reuse protocol fixtures while injecting host catalog |
| [C50 Meeting action-item review](#c50-meeting-action-item-review) | C | M | `@jini-ai/meetings` | Exactly-once task creation after reviewed choice |
| [C51 Schedule cadence and history](#c51-schedule-cadence-and-history) | C | M | `@jini-ai/scheduler/react` | Keep local-time conversion, popover keyboard and history cursors |

# DIFM extraction specifications

Repository `AINSEP/DoItForMe`, base `eef05dae`. Package names and host port names are proposed unless an existing import is shown. Sizes are relative to the extraction and compatibility work.

Source counts are physical lines, including comments and blanks, in the listed non-test source, CSS and published text contributions. Workspace package metadata, README files, licenses, binary assets and tests are supporting inputs outside the count. The exports are inventoried at their declaration files, including implementation-level exports and barrels. A copied header preserves the source annotations and default parameters. Where source uses inference or JavaScript, the header ends at the implementation and returned operation names or protocol schemas are included where available. An ellipsis abbreviates an initializer or function body.

**Reading the inventories.** Source headers below describe the current files. Line numbers before declarations refer to those files. A return-site list identifies keys at one object construction, including spreads. It is neither a TypeScript return annotation nor an exhaustive list of branches. For inferred results use the declaration itself, including its generic constraints, overloads, promises and nullable branches. The small type sketches explicitly labeled suggested are proposals.

**Keep** carries behavior across the boundary. **Rename** names the proposed replacement. **Drop** keeps a binding in DIFM or removes a duplicate. Apply these choices to re-exports as well. A file-level export does not imply a package export. Product-facing shapes in the inventory are compatibility evidence only. Across A–C, DIFM supplies command and plugin IDs, routes, settings keys, storage roots and legacy table mappings, authorization, prompt text, error copy, locale catalogs, product CSS hooks and environment bindings. Keep provider protocol names in provider adapters. Pass the resolved capability, data or callback into shared code. No shared entry point should import `@difm/*` or assume a host directory layout.

Deletion lists cover direct imports, re-exports and additional wiring. Preserve host entry points until their callers migrate, including tests and dynamic loaders. Keep product contributions even when a local bundle directory retires. Update manifests, build inputs, lockfile and affected guard baselines at migration time. Ranges in source lists include the whole file. Other ranges are inclusive.

## Group A · Documents family

Use one proposed package with independent runtime entry points. Core owns models, validation, operations and the interfaces it calls. Adapters implement those interfaces. Tools and views depend on core. Import a runtime explicitly so that opening the model never loads SQLite, Electron, React, a worker or a spreadsheet engine.

| Proposed entry point under `@jini-ai/documents` | Responsibility and direction |
| --- | --- |
| Root | A2 notes, sticky and Office models, catalog and session contracts, A1 shared style and live revision types. Split the current `live-document.ts` union by domain. Keep desktop navigation, event names, editor addressing and the combined dispatcher in DIFM. |
| `/slides` | A1 slide schemas, edit plans, chart data, deck store and capture contracts. Parameterize image/chart references and their validation. Inject the sanitizer. Use the core `SlideDocuments` function type as the single contract for the HTML factory. |
| `/pdf` | A4 result, form, layout, signing and viewer contracts and `createPdf`. Add A1 document, page-reader and signing service contracts. Keep viewer navigation state separate from PDF bytes. |
| `/sheets` | A5 sparse workbook, limits, table and query service. A1 maps files to the codec and implements the Office workbook port. A2 consumes the generic port without importing Univer. |
| `/tools` | Parameterized registrations, read/context operations, edit planning, review and undo. Inject authorization, revision checks, active view, export and notification effects. Keep registry IDs, schemas for desktop IPC and parity mappings in DIFM. |
| `/react`, `/react/editor.css` | A3 editors and styles, A2 notes, stickies and Office view slots, A1 slide and PDF views. Keep lazy page loaders separate from neutral models. Publish all required feature CSS and the editor license. Inject labels, icons, file and command bridges, native UI and chat integration. |
| `/pdf/browser`, `/pdf/worker`, `/sheets/univer` | A4 browser viewer factory, separately bundled PDF.js worker entry and A5 imperative grid mount with preset CSS and locales. The host supplies a worker factory and asset loader. The React workbook wrapper currently lives in Views. |
| `/node`, `/pdf/node`, `/sheets/node` | A1 and A2 storage, migrations, Word validation and process supervision, slide sanitizer, HTML/CSS and capture orchestration. A4 PDF codecs, asset reads and rasterization. A5 CSV/XLSX, headless calculation and DuckDB. Keep the Word child entry, Electron capture, storage roots and migration sequencing with the host. |
| `/testing` | Portable persistence contracts and fakes from both feature testing barrels. Leave host-specific fixtures, migrated-schema checks and browser journeys in DIFM. |

**Current package boundaries.** The two feature manifests expose core, adapters, tools, React and testing through their respective `src/{core,adapters,tools,react,testing}/index.ts` files. Follow the value vs type-only distinctions there. For example, `features/documents/src/core/index.ts:1-8` exports deck-store types only. Publishing `createDeckStore` as a value would be an addition. The separate editor, PDF and sheets manifests define narrower surfaces than the declaration inventories. Retain existing import shims until both sides of each bridge switch.

**Shared migration work.** Remove obsolete workspace and build references from `package.json:27,43-44`, `tsconfig.workspaces.json:17,34`, `apps/desktop/package.json:21-22,70,77,79,81,143` and `apps/desktop/electron-builder.yml:21,27`. Update `packages/contracts/package.json:50-51`, `features/views-design/package.json:44-45`, `features/documents/package.json:43-44` and `features/notes-office/package.json:44` as their dependencies move. Retire corresponding entries in `development/quality/storage-baseline.json:24-28,66-70,107` and `development/quality/error-baseline.json:19-24,27,130-133,138-149` when the sources move. The direct contract import lists assume the root contracts barrel stays as a compatibility layer.

### A1 Documents feature

#### 1. Source

**8,414 non-test lines** across 96 files.

- `features/documents/src/adapters/index.ts:1-7`
- `features/documents/src/adapters/pdf/page-reader.ts:1-96`
- `features/documents/src/adapters/pdf/signing-blanks.ts:1-44`
- `features/documents/src/adapters/pdf/signing-fields.ts:1-235`
- `features/documents/src/adapters/pdf/signing-store.ts:1-62`
- `features/documents/src/adapters/pdf/signing.ts:1-231`
- `features/documents/src/adapters/slides/html.ts:1-66`
- `features/documents/src/adapters/slides/markups.ts:1-17`
- `features/documents/src/adapters/slides/render.ts:1-97`
- `features/documents/src/adapters/slides/static-html.ts:1-42`
- `features/documents/src/adapters/slides/store.ts:1-49`
- `features/documents/src/adapters/slides/tailwind.ts:1-70`
- `features/documents/src/core/deck-store.ts:1-147`
- `features/documents/src/core/index.ts:1-8`
- `features/documents/src/core/library-ports.ts:1-22`
- `features/documents/src/core/pdf-catalog.ts:1-48`
- `features/documents/src/core/pdf-library.ts:1-82`
- `features/documents/src/core/pdf-page-reader.ts:1-21`
- `features/documents/src/core/pdf-signing-service.ts:1-43`
- `features/documents/src/core/sheets-service.ts:1-61`
- `features/documents/src/core/slide-chart.ts:1-58`
- `features/documents/src/core/slide-markups.ts:1-6`
- `features/documents/src/core/slide-ports.ts:1-20`
- `features/documents/src/react/index.ts:1-14`
- `features/documents/src/react/office-slot.ts:1-8`
- `features/documents/src/react/pdf/PdfFields.tsx:1-130`
- `features/documents/src/react/pdf/PdfFile.tsx:1-205`
- `features/documents/src/react/pdf/PdfSigningPage.tsx:1-193`
- `features/documents/src/react/pdf/PdfSigningWorkspace.tsx:1-454`
- `features/documents/src/react/pdf/PdfViewer.tsx:1-328`
- `features/documents/src/react/pdf/SignatureDialog.tsx:1-154`
- `features/documents/src/react/pdf/SigningControls.tsx:1-66`
- `features/documents/src/react/pdf/SigningFieldDialogs.tsx:1-119`
- `features/documents/src/react/pdf/field-geometry.ts:1-20`
- `features/documents/src/react/pdf/page-order.ts:1-9`
- `features/documents/src/react/pdf/pdf-i18n.ts:1-203`
- `features/documents/src/react/pdf/pdf.css:1-164`
- `features/documents/src/react/pdf/scroll-pages.ts:1-26`
- `features/documents/src/react/pdf/signing-dialog.tsx:1-19`
- `features/documents/src/react/pdf/signing-images.tsx:1-153`
- `features/documents/src/react/pdf/signing-state.ts:1-101`
- `features/documents/src/react/pdf/view-state.ts:1-43`
- `features/documents/src/react/pdfs/PdfsPage.tsx:1-306`
- `features/documents/src/react/pdfs/pdfs-i18n.ts:1-52`
- `features/documents/src/react/pdfs/pdfs.css:1-49`
- `features/documents/src/react/ports.ts:1-90`
- `features/documents/src/react/sheets/sheets-i18n.ts:1-32`
- `features/documents/src/react/sheets/sheets.css:1-15`
- `features/documents/src/react/slides/AssetPicker.tsx:1-64`
- `features/documents/src/react/slides/DeckEditor.tsx:1-261`
- `features/documents/src/react/slides/DeckEmbed.tsx:1-63`
- `features/documents/src/react/slides/DeckTitleDialog.tsx:1-40`
- `features/documents/src/react/slides/HtmlDeckTools.tsx:1-114`
- `features/documents/src/react/slides/HtmlSlide.tsx:1-84`
- `features/documents/src/react/slides/Presenter.tsx:1-72`
- `features/documents/src/react/slides/SlideInspector.tsx:1-114`
- `features/documents/src/react/slides/SlideModal.tsx:1-23`
- `features/documents/src/react/slides/SlidePreview.tsx:1-71`
- `features/documents/src/react/slides/SlidesPage.tsx:1-90`
- `features/documents/src/react/slides/chat-deck.ts:1-7`
- `features/documents/src/react/slides/export.ts:1-124`
- `features/documents/src/react/slides/fullscreen.ts:1-35`
- `features/documents/src/react/slides/live-decks.ts:1-51`
- `features/documents/src/react/slides/slide-assets.ts:1-27`
- `features/documents/src/react/slides/slide-design.ts:1-177`
- `features/documents/src/react/slides/slide-dialogs.css:1-31`
- `features/documents/src/react/slides/slides-i18n.ts:1-130`
- `features/documents/src/react/slides/slides.css:1-187`
- `features/documents/src/react/slides/style-fields.tsx:1-50`
- `features/documents/src/tools/command.ts:1-16`
- `features/documents/src/tools/index.ts:1-6`
- `features/documents/src/tools/pdf/access.ts:1-35`
- `features/documents/src/tools/pdf/arrange-commands.ts:1-96`
- `features/documents/src/tools/pdf/command-ports.ts:1-15`
- `features/documents/src/tools/pdf/drafts.ts:1-12`
- `features/documents/src/tools/pdf/form-review.ts:1-47`
- `features/documents/src/tools/pdf/page-commands.ts:1-84`
- `features/documents/src/tools/pdf/schemas.ts:1-10`
- `features/documents/src/tools/pdf/signing-batch-commands.ts:1-115`
- `features/documents/src/tools/pdf/signing-commands.ts:1-175`
- `features/documents/src/tools/pdf/signing-placements.ts:1-14`
- `features/documents/src/tools/pdf/signing-questions.ts:1-136`
- `features/documents/src/tools/pdf/signing-schemas.ts:1-64`
- `features/documents/src/tools/pdf/tools.ts:1-100`
- `features/documents/src/tools/pdf/view-commands.ts:1-238`
- `features/documents/src/tools/pdf/viewer-tools.ts:1-130`
- `features/documents/src/tools/sheets/local.ts:1-40`
- `features/documents/src/tools/sheets/tools.ts:1-69`
- `features/documents/src/tools/slides/guidance.ts:1-9`
- `features/documents/src/tools/slides/review.ts:1-61`
- `features/documents/src/tools/slides/tools.ts:1-276`
- `packages/contracts/src/document-style.ts:1-25`
- `packages/contracts/src/documents-pdf.ts:1-140`
- `packages/contracts/src/documents-sheets.ts:1-13`
- `packages/contracts/src/slide-html.ts:1-38`
- `packages/contracts/src/slides.ts:1-150`

#### 2. Public surface to keep

<details>
<summary>Source declaration inventory</summary>

**`features/documents/src/adapters/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createPdfSigning } from './pdf/signing.js';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { openSlideDecks } from './slides/store.js';

// 3 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createSlideDocuments } from './slides/html.js';

// 4 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { openSlideMarkups } from './slides/markups.js';

// 5 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createSlideRenderer } from './slides/render.js';

// 6 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { compileSlideCss } from './slides/tailwind.ts';

// 7 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createPdfPageReader } from './pdf/page-reader.js';
```

**`features/documents/src/adapters/pdf/page-reader.ts`**

```ts
// 5 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pageImageLongEdge = 1600

// 73 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createPdfPageReader({ openRaster, startOcr, limits }: {
  openRaster: PdfRasterOpener; startOcr: PdfOcrStarter; limits?: Partial<Limits>;
}): PdfPageReader

// Local types referenced by the signatures above
type Limits = { maxPages: number; timeoutMs: number; cachedPages: number };
```

- `createPdfPageReader` has a return site at `features/documents/src/adapters/pdf/page-reader.ts:78` with `image`, `ocr`.

**`features/documents/src/adapters/pdf/signing-blanks.ts`**

```ts
// 4 · Keep · preserve behavior at the applicable shared boundary.
export function blankId(id: string, page: number, { x, y, width }: PdfLayoutLine)

// 29 · Keep · preserve behavior at the applicable shared boundary.
export function createBlankCache()
```

- `createBlankCache` has a return site at `features/documents/src/adapters/pdf/signing-blanks.ts:31` with `read`, `remember`.

**`features/documents/src/adapters/pdf/signing-fields.ts`**

```ts
// 12 · Keep · preserve behavior at the applicable shared boundary.
export function isMark(kind: PdfSigningField['kind'])

// 16 · Keep · preserve behavior at the applicable shared boundary.
export function sameSigner(first: string, second: string)

// 20 · Keep · preserve behavior at the applicable shared boundary.
export function appearanceKey(appearance: PdfSignatureAppearance | null)

// 33 · Keep · preserve behavior at the applicable shared boundary.
export function checkAppearance(appearance: PdfSignatureAppearance | null)

// 40 · Keep · preserve behavior at the applicable shared boundary.
export function localSigningDate(at: string)

// 46 · Keep · preserve behavior at the applicable shared boundary.
export function canUseAppearance(signer: string, appearance?: PdfSignatureAppearance | null): appearance is PdfSignatureAppearance

// 120 · Keep · preserve behavior at the applicable shared boundary.
export function updatedDraft({ current, change, saved, locale }: { current: PdfSigningDraft; change: PdfSigningChange; saved: PdfSignatureAppearance | null; locale?: string })

// 145 · Keep · preserve behavior at the applicable shared boundary.
export function eligibleSavedMarks(fields: PdfSigningField[], saved: PdfSignatureAppearance | null)

// 162 · Keep · preserve behavior at the applicable shared boundary.
export function signingReviewRows(draft: PdfSigningDraft, included?: ReadonlySet<string>)

// 200 · Keep · preserve behavior at the applicable shared boundary.
export function planSigningBatch(current: PdfSigningDraft, saved: PdfSignatureAppearance | null, batch: SigningBatch, at: string, locale?: string): SigningBatchPlan

// 224 · Keep · preserve behavior at the applicable shared boundary.
export function undoSigningBatch(current: PdfSigningDraft, updates: SigningFieldUpdates, created: SigningBatchPlan['created'])

// 231 · Keep · preserve behavior at the applicable shared boundary.
export function validateNewPages(change: PdfSigningChange, pageCount: number)
```

- `planSigningBatch` has a return site at `features/documents/src/adapters/pdf/signing-fields.ts:221` with `draft`, `updates`, `created`.

**`features/documents/src/adapters/pdf/signing-store.ts`**

```ts
// 20 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function signingStore(db: DatabaseSync)
```

- `signingStore` has a return site at `features/documents/src/adapters/pdf/signing-store.ts:51` with `read`, `requireRevision`, `write`, `commit`, `saved`, `adopt`.

**`features/documents/src/adapters/pdf/signing.ts`**

```ts
// 184 · Keep · preserve behavior at the applicable shared boundary.
export function createPdfSigning({ db, library, api, changed, dateLocale }: { db: DatabaseSync; library: PdfLibrary; api: PdfApi; changed: () => void; dateLocale?: () => string }): PdfSigningService
```

- `createPdfSigning` has a return site at `features/documents/src/adapters/pdf/signing.ts:199` with `inspect`, `pageCount`, `state`, `summary`, `detect`, `layout`, `blank`, `placeFields`, `...removal`, `newDraft`, `planBatch`, `update`, `applyBatch`, `finishBatch`, `adopt`, `finish`.

**`features/documents/src/adapters/slides/html.ts`**

```ts
// 40 · Keep · preserve behavior at the applicable shared boundary.
export function createSlideDocuments({ assets, compileCss }: { assets: SlideAssets; compileCss: (sources: readonly string[], style: StyleGuide) => Promise<string> })

// 66 · Keep · adapt this source contract through the host boundary described below.
export type SlideDocuments = ReturnType<typeof createSlideDocuments>;
```

**`features/documents/src/adapters/slides/markups.ts`**

```ts
// 6 · Keep · preserve behavior at the applicable shared boundary.
export function openSlideMarkups(db: DatabaseSync): SlideMarkups
```

- `openSlideMarkups` has a return site at `features/documents/src/adapters/slides/markups.ts:13` with `save`, `get`.

**`features/documents/src/adapters/slides/render.ts`**

```ts
// 49 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createSlideRenderer({ open, merge = pdfMerger, report }: {
  open: OpenSlideCapture; merge?: PdfMerger; report?: DocumentFailure;
}): SlideRenderer
```

- `createSlideRenderer` has a return site at `features/documents/src/adapters/slides/render.ts:79` with `capture`, `render`.

**`features/documents/src/adapters/slides/static-html.ts`**

```ts
// 33 · Keep · preserve behavior at the applicable shared boundary.
export function sanitizeSlideHtml(html: string)

// 39 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const sanitizeSlide = (content: SlideContent): SlideContent => …

// 41 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const sanitizeStyle = (style: DeckStyle): DeckStyle => …
```

**`features/documents/src/adapters/slides/store.ts`**

```ts
// 7 · Keep · preserve behavior at the applicable shared boundary.
export function sqliteDeckPersistence(db: DatabaseSync): DeckPersistence

// 47 · Keep · preserve behavior at the applicable shared boundary.
export function openSlideDecks({ db, changed }: { db: DatabaseSync; changed: () => void }): DeckStore
```

- `sqliteDeckPersistence` has a return site at `features/documents/src/adapters/slides/store.ts:35` with `read`, `insert`, `update`, `list`.

**`features/documents/src/adapters/slides/tailwind.ts`**

```ts
// 63 · Keep · preserve behavior at the applicable shared boundary.
export async function compileSlideCss(html: string | readonly string[], style: StyleGuide, report?: DocumentFailure)
```

**`features/documents/src/core/deck-store.ts`**

```ts
// 9 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type DeckRecord = { id?: string; slug?: string; draft: DeckDraft; history: DeckDraft[]; revision: number };

// 16 · Keep · shared data or error contract used by the listed surface.
export interface DeckPersistence {
  read(input: { id: string }): DeckRecord | undefined;
  list(): DeckSummary[];
  insert(id: string, draft: DeckDraft): void;
  update(target: DeckTarget, draft: DeckDraft, history: DeckDraft[]): boolean;
}

// 22 · Keep · shared data or error contract used by the listed surface.
export type DeckSanitizer = { sanitizeSlide(content: DeckSlide['content']): DeckSlide['content']; sanitizeStyle(style: DeckStyle): DeckStyle };

// 106 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createDeckStore({ storage, changed, newId, sanitizer }: {
  storage: DeckPersistence; changed: () => void; newId: () => string; sanitizer: DeckSanitizer;
})

// 147 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type DeckStore = ReturnType<typeof createDeckStore>;
```

- `createDeckStore` has a return site at `features/documents/src/core/deck-store.ts:144` with `list`, `get`, `create`, `edit`.

**`features/documents/src/core/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export * from './pdf-library.js';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export * from './sheets-service.js';

// 3 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type * from './pdf-signing-service.js';

// 4 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type * from './library-ports.js';

// 5 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type * from './deck-store.js';

// 6 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type * from './slide-ports.js';

// 7 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { pointsFrom } from './slide-chart.js';

// 8 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type * from './pdf-page-reader.js';
```

**`features/documents/src/core/library-ports.ts`**

```ts
// 4 · Keep · shared data or error contract used by the listed surface.
export type DocumentFailure = (failure: { operation: string; error: unknown }) => unknown;

// 5 · Keep · shared data or error contract used by the listed surface.
export type DocumentFile = { name: string; bytes: Uint8Array };

// 6 · Keep · adapt this source contract through the host boundary described below.
export type DocumentSave = DocumentFile & {
  source: string; id?: string; tags?: readonly string[]; link?: LibraryLink; limit?: number;
  validate?: (input: { item: LibraryItem }) => void;
};

// 10 · Keep · adapt this source contract through the host boundary described below.
export type FileExporter = (
  file: DocumentFile & { mime: string }, options: { chatId?: string; signal?: AbortSignal },
) => Promise<z.infer<typeof officeExportFile>>;

// 13 · Keep · adapt this source contract through the host boundary described below.
export type DocumentLibrary = {
  get(input: { id: string }): LibraryItem | undefined;
  list(input: LibraryQuery): LibraryPage;
  read(input: { sha256: string; limit: number }): Promise<Uint8Array>;
  save(input: DocumentSave, onInsert?: (item: LibraryItem) => void): Promise<LibraryItem>;
  saveBatch(inputs: readonly DocumentSave[]): Promise<LibraryItem[]>;
  rename(input: { id: string; name: string; authorize?: (item: LibraryItem) => void }): Promise<LibraryItem>;
  share(input: { id: string; shared: boolean }): Promise<void>;
};

// 22 · Keep · adapt this source contract through the host boundary described below.
export type VisibleDocument = (input: { reference: string; chatId: string; approved?: readonly string[] }) => LibraryItem;
```

**`features/documents/src/core/pdf-catalog.ts`**

```ts
// 12 · Keep · preserve behavior at the applicable shared boundary.
export function createPdfCatalog({ library, api, signing, report }: { library: PdfLibrary; api: PdfApi; signing?: Pick<PdfSigningService, 'summary'>; report?: DocumentFailure })

// 48 · Keep · shared data or error contract used by the listed surface.
export type PdfCatalog = ReturnType<typeof createPdfCatalog>;
```

- `createPdfCatalog` has a return site at `features/documents/src/core/pdf-catalog.ts:34` with `list`, `describe`.

**`features/documents/src/core/pdf-library.ts`**

```ts
// 6 · Keep · shared data or error contract used by the listed surface.
export type PdfLibraryFile = PdfLibraryEntry & { bytes: Uint8Array };

// 7 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const maxPdfFileBytes = 64 * 1024 * 1024

// 8 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pdfMime = 'application/pdf'

// 9 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const pdfDraftSource = 'pdf-draft'

// 10 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const pdfSignedSource = 'pdf-signed'

// 19 · Keep · preserve behavior at the applicable shared boundary.
export function pdfFileName({ name }: { name: string })

// 35 · Keep · preserve behavior at the applicable shared boundary.
export function createPdfLibrary({ library }: { library: DocumentLibrary })

// 82 · Keep · shared data or error contract used by the listed surface.
export type PdfLibrary = ReturnType<typeof createPdfLibrary>;
```

- `createPdfLibrary` has a return site at `features/documents/src/core/pdf-library.ts:46` with `entry`, `addSigned`, `list`, `read`, `share`, `isShared`, `rename`, `add`.

**`features/documents/src/core/pdf-page-reader.ts`**

```ts
// 3 · Keep · shared data or error contract used by the listed surface.
export type PdfRaster = { bytes: Uint8Array; width: number; height: number };

// 4 · Keep · shared data or error contract used by the listed surface.
export type PdfRasterDocument = {
  pageCount: number;
  raster(input: { page: number; longEdge?: number; format?: 'png' | 'jpeg' }): Promise<PdfRaster>;
  close(): Promise<unknown>;
};

// 9 · Keep · shared data or error contract used by the listed surface.
export type PdfRasterOpener = (input: { bytes: Uint8Array }) => Promise<PdfRasterDocument>;

// 10 · Keep · shared data or error contract used by the listed surface.
export type PdfOcrSession = { recognize(raster: PdfRaster): Promise<OcrLine[]>; close(): Promise<unknown> | unknown };

// 11 · Keep · shared data or error contract used by the listed surface.
export type PdfOcrStarter = (input: { signal: AbortSignal }) => PdfOcrSession;

// 13 · Keep · shared data or error contract used by the listed surface.
export type PdfOcrSkip = { page: number; reason: 'limit' | 'timeout' | 'failed' };

// 14 · Keep · shared data or error contract used by the listed surface.
export type PdfOcrOutcome = { pages: { page: number; words: OcrWord[] }[]; skipped: PdfOcrSkip[] };

// 15 · Keep · shared data or error contract used by the listed surface.
export type PdfPageImage = { png: Uint8Array; width: number; height: number; pageCount: number };

// 18 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type PdfPageReader = {
  image(input: { bytes: Uint8Array; page: number; longEdge?: number }): Promise<PdfPageImage | { outOfRange: true; pageCount: number }>;
  ocr(input: { bytes: Uint8Array; pages: readonly number[]; signal?: AbortSignal }): Promise<PdfOcrOutcome>;
};
```

**`features/documents/src/core/pdf-signing-service.ts`**

```ts
// 5 · Keep · shared data or error contract used by the listed surface.
export type SigningBatch = { values?: PdfSigningFillValue[]; placements?: (PdfSigningFieldInput & { initialValue?: string | boolean })[]; marks?: { fieldId?: string } };

// 6 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type SigningBatchTarget = PdfSigningTarget & { batch: SigningBatch; expectedAppearance?: string } & Pick<Parameters<PdfSigningBridge['finish']>[0], 'values' | 'includeCertificate'> & { chatId?: string };

// 8 · Keep · shared data or error contract used by the listed surface.
export type SigningFieldUpdates = Map<string, { before: PdfSigningField; after: PdfSigningField }>;

// 9 · Keep · shared data or error contract used by the listed surface.
export type SigningBatchPlan = { draft: PdfSigningDraft; updates: SigningFieldUpdates; created: Map<string, PdfSigningField> };

// 11 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type PdfSigningService = Pick<PdfSigningBridge, 'update'> & {
  state(input: { id: string }): Awaited<ReturnType<PdfSigningBridge['state']>>;
  adopt(input: Parameters<PdfSigningBridge['adopt']>[0]): void;
  inspect(id: string): Promise<PdfInspection>;
  pageCount(id: string): Promise<number | null>;
  summary(input: { id: string }): { fields: number; pending: number; signedCopyId?: string };
  detect(input: { id: string }): Promise<PdfSigningSuggestion[]>;
  layout(input: { id: string; pages?: number[]; includeRules?: boolean }): Promise<PdfPageLayout[]>;
  finish(input: Parameters<PdfSigningBridge['finish']>[0] & { chatId?: string }, actor: 'user' | 'agent', signal?: AbortSignal): Promise<PdfSigningDraft>;
  newDraft(input: PdfSigningTarget): { draft: PdfSigningDraft; undo: () => void };
  blank(id: string, blankId: string): { position: Pick<PdfSigningFieldInput, 'page' | 'x' | 'y' | 'width' | 'height' | 'blank'>; page: PdfPageLayout } | undefined;
  placeFields(id: string, fields: PdfSigningFieldInput[]): Promise<PdfSigningFieldInput[]>;
  restoreField(input: { id: string; fieldId: string }): PdfSigningDraft;
  removeField(input: PdfSigningTarget & { fieldId: string }): { draft: PdfSigningDraft; undo: () => void };
  planBatch(input: SigningBatchTarget): SigningBatchPlan;
  applyBatch(input: SigningBatchTarget): { draft: PdfSigningDraft; undo: () => void };
  finishBatch(input: SigningBatchTarget, actor: 'user' | 'agent', authorize: () => void, signal?: AbortSignal): Promise<PdfSigningDraft>;
};

// 30 · Keep · preserve behavior at the applicable shared boundary.
export function signingFinishBlocker(draft: PdfSigningDraft)

// 35 · Keep · preserve behavior at the applicable shared boundary.
export function requireReadyToFinish(draft: PdfSigningDraft, actor: 'user' | 'agent')
```

**`features/documents/src/core/sheets-service.ts`**

```ts
// 6 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const emptyWorksheet = (name = 'Sheet1'): Worksheet => …

// 8 · Rename · LibrarySheets for shared usage with host-injected UI or storage; keep existing call contract during migration.
export interface DesktopSheets {
  api: ReturnType<typeof createSheets>;
  load(input: { item: LibraryItem }): Promise<{ bytes: Uint8Array; format: SheetFormat }>;
  open(input: { id: string }): Promise<SheetDocument>;
  save(input: { id: string; edits: Parameters<DesktopSheets['api']['save']>[0]['edits']; authorize?: () => void; chatId?: string }): Promise<LibraryItem>;
  saveFile(input: DocumentSave): Promise<LibraryItem>;
  list: DocumentLibrary['list'];
}

// 17 · Rename · createLibrarySheets for shared usage with host-injected UI or storage; keep existing call contract during migration.
export function createDesktopSheets({ library, api }: { library: Pick<DocumentLibrary, 'get' | 'list' | 'read' | 'save'>; api: ReturnType<typeof createSheets> }): DesktopSheets

// 52 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function officeWorkbookPort(sheets: Pick<DesktopSheets, 'open' | 'load'>): OfficeDocumentsPort<Worksheet, Awaited<ReturnType<DesktopSheets['open']>>>
```

- `createDesktopSheets` has a return site at `features/documents/src/core/sheets-service.ts:48` with `api`, `open`, `save`, `load`, `saveFile`, `list`.
- `officeWorkbookPort` has a return site at `features/documents/src/core/sheets-service.ts:53` with `emptyWorksheet`, `openWorkbook`, `originalWorkbook`.

**`features/documents/src/core/slide-chart.ts`**

```ts
// 45 · Keep · preserve behavior at the applicable shared boundary.
export function pointsFrom(sheet: Worksheet, source: ChartSource): ChartData
```

- `pointsFrom` has a return site at `features/documents/src/core/slide-chart.ts:57` with `series`, `points`.

**`features/documents/src/core/slide-markups.ts`**

```ts
// 3 · Keep · shared data or error contract used by the listed surface.
export type SlideMarkups = {
  save(input: z.infer<typeof deckMarkupSave>): void;
  get(input: z.infer<typeof deckCapture>): { revision: number; data: string; note: string } | undefined;
};
```

**`features/documents/src/core/slide-ports.ts`**

```ts
// 3 · Keep · adapt this source contract through the host boundary described below.
export type SlideAssets = {
  chart(source: ChartSource): Promise<ChartData>;
  image(reference: string, variant?: 'thumbnail'): Promise<Uint8Array>;
  authorize(chatId: string, reference: string, kind: 'image' | 'chart', approved?: readonly string[]): void;
};

// 8 · Keep · adapt this source contract through the host boundary described below.
export type SlideDocuments = (deck: SlideDeck, index: number, draft?: SlideContent) => Promise<string>;

// 9 · Keep · shared data or error contract used by the listed surface.
export type SlideCapture = {
  load(html: string): Promise<void>;
  captureScreenshot(...args: Parameters<CapturePageScreenshot>): Promise<Extract<PageScreenshotCapture, { bytes: Uint8Array }>>;
  print(): Promise<Uint8Array>;
  close(): Promise<void>;
};

// 15 · Keep · shared data or error contract used by the listed surface.
export type OpenSlideCapture = (input: { scale: number; signal?: AbortSignal }) => Promise<SlideCapture>;

// 16 · Keep · shared data or error contract used by the listed surface.
export type PdfMerger = (input: { title: string; pages: AsyncIterable<Uint8Array> }) => Promise<Uint8Array>;

// 17 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type SlideRenderer = {
  capture(html: string, signal?: AbortSignal): Promise<string>;
  render(deck: SlideDeck, documents: SlideDocuments, format: DeckExportFormat, index: number, signal?: AbortSignal): Promise<Uint8Array>;
};
```

**`features/documents/src/react/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type { DocumentsUi } from './ports.js';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { useDeckList } from './slides/live-decks.js';

// 3 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export { pdfEs } from './pdf/pdf-i18n.js';

// 4 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export { pdfsEs } from './pdfs/pdfs-i18n.js';

// 5 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export { sheetsEs } from './sheets/sheets-i18n.js';

// 6 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export { slidesEs } from './slides/slides-i18n.js';

// 8 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const loadPdfFile = () => …

// 9 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const loadPdfsPage = () => …

// 10 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const loadSlidesPage = () => …

// 11 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const loadDeckEmbed = () => …

// 12 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const loadDeckExport = () => …

// 13 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { officeDocumentEditor } from './office-slot.js';

// 14 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { chatDeckSpec } from './slides/chat-deck.ts';
```

**`features/documents/src/react/office-slot.ts`**

```ts
// 4 · Keep · preserve behavior at the applicable shared boundary.
export function officeDocumentEditor<Content>(
  editor: (props: OfficeEditorInput<Content> & { key: string; id: string; title: string }) => Content,
): OfficeDocumentsSlot<Content>
```

**`features/documents/src/react/pdf/PdfFields.tsx`**

```ts
// 21 · Keep · preserve behavior at the applicable shared boundary.
export function formWidgets(fields: readonly PdfField[])

// 93 · Keep · preserve behavior at the applicable shared boundary.
export function PdfFormPage({ ui, form, entries, group }: { ui: DocumentsUi; form: Form; entries: readonly Entry[]; group: string })

// 110 · Keep · preserve behavior at the applicable shared boundary.
export function PdfFields({ ui, form, pages, focus }: {
  ui: DocumentsUi; form: Form; pages: ReturnType<typeof formWidgets>; focus: (field: PdfFormTarget) => void;
})

// Local types referenced by the signatures above
type Form = {
  values: Readonly<Record<string, PdfValue>>;
  onChange?: (input: { name: string; value: PdfValue }) => void;
  focused: PdfFormTarget | null;
};

type Entry = { field: PdfField; widget?: PdfFormWidget; index: number };
```

**`features/documents/src/react/pdf/PdfFile.tsx`**

```ts
// 178 · Keep · preserve behavior at the applicable shared boundary.
export default function PdfFile({ ui, usePdfViewHook = usePdfView, usePdfFileHook = usePdfFile, useFormEditsHook = useFormEdits, id, title, bridge, signRoute, onView, fileSheet }: Sheet & { id: string; bridge: PdfBridge; signRoute: boolean; onView?: (view: PdfViewState) => void } & { ui: DocumentsUi; usePdfViewHook?: typeof usePdfView; usePdfFileHook?: typeof usePdfFile; useFormEditsHook?: typeof useFormEdits })

// Local types referenced by the signatures above
type Sheet = { fileSheet?: ViewerFileSheet<ReactNode>; title?: string };
```

**`features/documents/src/react/pdf/PdfSigningPage.tsx`**

```ts
// 8 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const signingDragType = 'application/x-difm-signing-field'

// 15 · Keep · preserve behavior at the applicable shared boundary.
export function boundsFor(kind: PdfSigningKind, x: number, y: number)

// 161 · Keep · preserve behavior at the applicable shared boundary.
export function PdfSigningPage({ ui, page, target, fields, appearances, suggestions, placement, active, selected, busy, canPlace, dragging, signer, add, open, edit, remove, update }: PageProps & { ui: DocumentsUi })

// Local types referenced by the signatures above
type PageProps = {
  page: number; target: FieldTabProps['target']; fields: PdfSigningField[]; appearances: Record<string, PdfSignatureAppearance>; suggestions: PdfSigningSuggestion[];
  placement?: PdfSigningKind; active?: string; selected?: string; busy: boolean; canPlace: boolean; dragging: boolean; signer: string;
  add: (kind: PdfSigningKind, rect: PdfSigningRect) => void; open: (field: PdfSigningField) => void; edit: (field: PdfSigningField) => void;
  remove?: (field: PdfSigningField) => void;
  update: (field: PdfSigningField, rect: PdfSigningRect, revision: number) => Promise<unknown>;
};
type UpdateGeometry = (rect: PdfSigningRect, revision: number) => Promise<unknown>;

type FieldTabProps = {
  target: { id: string; revision: number }; field: PdfSigningField; appearance?: PdfSignatureAppearance; active: boolean; selected: boolean; busy: boolean;
  layer: RefObject<HTMLDivElement | null>; open: () => void; edit: () => void; remove?: () => void; update: UpdateGeometry;
};
```

- `boundsFor` has a return site at `features/documents/src/react/pdf/PdfSigningPage.tsx:17` with `x`, `y`, `width`, `height`.

**`features/documents/src/react/pdf/PdfSigningWorkspace.tsx`**

```ts
// 434 · Keep · preserve behavior at the applicable shared boundary.
export function PdfSigningWorkspace({ ui, useSigningWorkspaceHook = useSigningWorkspace, useAppearancesHook = useAppearances, children, form, ...props }: WorkspaceProps & { ui: DocumentsUi; useSigningWorkspaceHook?: typeof useSigningWorkspace; useAppearancesHook?: typeof useAppearances })

// Local types referenced by the signatures above
type WorkspaceProps = {
  bridge: PdfBridge; id: string; values: Readonly<Record<string, PdfValue>>; view: PdfView; form: ReactNode;
  children: (navigation: PdfViewerNavigation, tools: SigningSheetContent) => ReactNode;
};
type SigningSheetContent = { summary?: ReactNode; content: ReactNode };
```

**`features/documents/src/react/pdf/PdfViewer.tsx`**

```ts
// 131 · Keep · shared data or error contract used by the listed surface.
export type PdfViewerNavigation = { revision?: number; overlay?: (page: number) => ReactNode; signingTools?: ReactNode; signingFocus?: PdfSigningRect };

// 319 · Keep · preserve behavior at the applicable shared boundary.
export function PdfViewer({ ui, usePdfDocumentHook = usePdfDocument, bytes, viewer, navigation, ...props }: Omit<PdfPagesProps, 'doc' | keyof PdfViewerNavigation> & {
  bytes: Uint8Array; viewer: PdfViewerPort<HTMLCanvasElement>; navigation?: PdfViewerNavigation;
} & { ui: DocumentsUi; usePdfDocumentHook?: typeof usePdfDocument } & PdfPageHooks)

// Local types referenced by the signatures above
type PdfPagesProps = PdfViewerNavigation & { doc: Document; searchable: boolean; bridge: PdfBridge; id: string; view: PdfView;
  pageSizes?: readonly { width: number; height: number }[]; formFocus?: PdfSigningRect; interactiveForms?: boolean; formOverlay?: (page: number) => ReactNode;
};

type PdfPageHooks = { useFindHook?: typeof useFind; useContinuousPagesHook?: typeof useContinuousPages };
type Document = PdfViewDocument<HTMLCanvasElement>;
```

**`features/documents/src/react/pdf/SignatureDialog.tsx`**

```ts
// 11 · Keep · preserve behavior at the applicable shared boundary.
export function SignaturePreview({ ui, appearance, initials }: { appearance: PdfSignatureAppearance; initials: boolean } & { ui: DocumentsUi })

// 120 · Keep · preserve behavior at the applicable shared boundary.
export function SignatureDialog({ ui, useAdoptionHook = useAdoption, signer, current, save, close, busy, error, fieldKind, createOnce, hint }: {
  signer: string; current?: PdfSignatureAppearance; save: (appearance: PdfSignatureAppearance, remember: boolean) => void;
  close: () => void; busy: boolean; error: string; fieldKind?: PdfSigningKind; createOnce?: boolean; hint?: string;
} & { ui: DocumentsUi; useAdoptionHook?: typeof useAdoption })
```

**`features/documents/src/react/pdf/SigningControls.tsx`**

```ts
// 16 · Keep · preserve behavior at the applicable shared boundary.
export function SigningPalette({ ui, signer, required, setRequired, disabled, placement, select, place, detect, detectingDisabled, firstField, setDragging }: Palette & { ui: DocumentsUi })

// 49 · Keep · preserve behavior at the applicable shared boundary.
export function SigningReview({ ui, suggestions, selected, toggle, go, busy, canAddDate, accept, close }: Review & { ui: DocumentsUi })

// Local types referenced by the signatures above
type Palette = {
  signer: string; required: boolean; setRequired: (value: boolean) => void; disabled: boolean;
  placement?: PdfSigningKind; select: (kind?: PdfSigningKind) => void; place: () => void; setDragging: (dragging: boolean) => void;
  detect: () => void; detectingDisabled: boolean; firstField: boolean;
};

type Review = {
  suggestions: PdfSigningSuggestion[]; selected: Set<number>; toggle: (index: number) => void; go: (page: number) => void;
  busy: boolean; canAddDate: boolean; accept: () => void; close: () => void;
};
```

**`features/documents/src/react/pdf/SigningFieldDialogs.tsx`**

```ts
// 9 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function fieldInput({ kind, signer, required, page, x, y, width, height, label, dateFormat }: PdfSigningField): PdfSigningFieldInput

// 13 · Keep · preserve behavior at the applicable shared boundary.
export function EditSigningField({ ui, field, close, busy, error, change }: BaseProps & { change: (change: PdfSigningChange) => void } & { ui: DocumentsUi })

// 95 · Keep · preserve behavior at the applicable shared boundary.
export function ApplySigningField(props: ApplyProps & { ui: DocumentsUi })

// Local types referenced by the signatures above
type BaseProps = { field: PdfSigningField; busy: boolean; error: string; close: () => void };

type ApplyProps = BaseProps & { appearance?: PdfSignatureAppearance; apply: (change: PdfSigningChange) => void; adopt: () => void };
```

- `fieldInput` has a return site at `features/documents/src/react/pdf/SigningFieldDialogs.tsx:10` with `kind`, `signer`, `required`, `page`, `x`, `y`, `width`, `height`, `label`, `dateFormat`.

**`features/documents/src/react/pdf/field-geometry.ts`**

```ts
// 3 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const clamp = (value: number, low: number, high: number) => …

// 4 · Keep · shared data or error contract used by the listed surface.
export type FieldGesture = 'move' | 'resize';

// 6 · Keep · preserve behavior at the applicable shared boundary.
export function fieldGeometry(rect: PdfSigningRect, mode: FieldGesture, dx: number, dy: number): PdfSigningRect

// 12 · Keep · preserve behavior at the applicable shared boundary.
export function pdfPoint(page: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>, x: number, y: number)

// 17 · Keep · preserve behavior at the applicable shared boundary.
export function geometryChanged(before: PdfSigningRect, after: PdfSigningRect)
```

- `fieldGeometry` has a return site at `features/documents/src/react/pdf/field-geometry.ts:9` with `x`, `y`, `width`, `height`.
- `pdfPoint` has a return site at `features/documents/src/react/pdf/field-geometry.ts:14` with `x`, `y`.

**`features/documents/src/react/pdf/page-order.ts`**

```ts
// 2 · Keep · preserve behavior at the applicable shared boundary.
export function movedOrder({ count, page, delta }: { count: number; page: number; delta: number })
```

**`features/documents/src/react/pdf/pdf-i18n.ts`**

```ts
// 1 · Drop · retain DIFM wording and locale content in the host and feed shared views via translation.
export const pdfEs = { … }
```

**`features/documents/src/react/pdf/scroll-pages.ts`**

```ts
// 1 · Keep · shared data or error contract used by the listed surface.
export type PageSpan = { top: number; height: number };

// 4 · Keep · preserve behavior at the applicable shared boundary.
export function pageAt(count: number, position: number, span: (page: number) => PageSpan)

// 15 · Keep · preserve behavior at the applicable shared boundary.
export function pdfScrollWindow({ count, top, height, total, span }: {
  count: number; top: number; height: number; total: number; span: (page: number) => PageSpan;
})
```

- `pdfScrollWindow` has a return site at `features/documents/src/react/pdf/scroll-pages.ts:21` with `current`, `start`, `end`.

**`features/documents/src/react/pdf/signing-dialog.tsx`**

```ts
// 4 · Keep · preserve behavior at the applicable shared boundary.
export function SigningDialog({ ui, title, close, children, busy = false }: {
  title: string; close: () => void; children: ReactNode; busy?: boolean;
} & { ui: DocumentsUi })
```

**`features/documents/src/react/pdf/signing-images.tsx`**

```ts
// 12 · Keep · preserve behavior at the applicable shared boundary.
export function typedInitialsImage(ui: DocumentsUi, initials: string)

// 24 · Keep · preserve behavior at the applicable shared boundary.
export function pngUrl(image: PdfSignatureImage)

// 73 · Keep · preserve behavior at the applicable shared boundary.
export function SigningPad({ ui, label, saved, change }: { label: string; saved?: PdfSignatureImage; change: (image?: PdfSignatureImage) => void } & { ui: DocumentsUi })

// 128 · Keep · preserve behavior at the applicable shared boundary.
export function SigningUpload({ ui, label, image, change, pending }: {
  label: string; image?: PdfSignatureImage; change: (image?: PdfSignatureImage) => void; pending: (pending: boolean) => void;
} & { ui: DocumentsUi })
```

**`features/documents/src/react/pdf/signing-state.ts`**

```ts
// 10 · Keep · preserve behavior at the applicable shared boundary.
export function signingError(error: unknown)

// 56 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function useSigningState(ui: DocumentsUi, bridge: PdfBridge, id: string, enabled: boolean)

// 98 · Keep · preserve behavior at the applicable shared boundary.
export function pendingForSigner(fields: PdfSigningField[], signer: string)
```

- `useSigningState` has a return site at `features/documents/src/react/pdf/signing-state.ts:73` with `state`, `busy`, `error`, `clearError`, `refresh`, `detect`, `update`, `restore`, `finish`, `adopt`, `download`.

**`features/documents/src/react/pdf/view-state.ts`**

```ts
// 7 · Keep · preserve behavior at the applicable shared boundary.
export function usePdfView(ui: DocumentsUi, bridge: PdfBridge, id: string, signRoute: boolean)

// 43 · Keep · shared data or error contract used by the listed surface.
export type PdfView = ReturnType<typeof usePdfView>;
```

- `usePdfView` has a return site at `features/documents/src/react/pdf/view-state.ts:39` with `state`, `error`, `change`, `observePage`, `rotate`, `move`, `start`.

**`features/documents/src/react/pdfs/PdfsPage.tsx`**

```ts
// 265 · Keep · preserve behavior at the applicable shared boundary.
export default function PdfsPage(ports: Ports & { ui: DocumentsUi; usePdfListHook?: typeof usePdfList; usePageActionHook?: typeof usePageAction; useImportsHook?: typeof useImports })

// Local types referenced by the signatures above
type Ports = { pdf: PdfBridge; library: LibraryBridge };
```

**`features/documents/src/react/pdfs/pdfs-i18n.ts`**

```ts
// 1 · Drop · retain DIFM wording and locale content in the host and feed shared views via translation.
export const pdfsEs = { … } as const
```

**`features/documents/src/react/ports.ts`**

```ts
// 9 · Keep · shared data or error contract used by the listed surface.
export type Translate = I18nContextValue['t'];

// 10 · Drop · retain the combined wire shape in DIFM and extract individual operations.
export type LibraryBridge = LibraryPort<File>;

// 11 · Keep · adapt this source contract through the host boundary described below.
export type WorkbookPickerPorts = { library: LibraryBridge; sheets?: SheetsBridge };

// 36 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type SlideAssetReader = { image(reference: string): Promise<Uint8Array>; chart(source: ChartSource): Promise<ChartData> };

// 37 · Keep · shared data or error contract used by the listed surface.
export interface SlideExportControls {
  exportDeck(input: { id: string; revision: number; format: import('@difm/contracts').DeckExportFormat; slideId?: string }): Promise<SlideDeck | { name: string; bytes: Uint8Array }>;
  deliverDownload(blob: Blob, name: string): void;
  slideAssets: SlideAssetReader;
}

// 43 · Keep · adapt this source contract through the host boundary described below.
export interface DocumentsUi extends SlideExportControls {
  ViewerSheet: ComponentType<{
    open: boolean; height: number; active: string; tabs: readonly { id: string; label: string }[];
    onClose(): void; onOpen(): void; onResize(height: number): void; onSelect(id: string): void;
    summary?: ReactNode; content?: ReactNode; children: ReactNode;
  }>;
  bindPdfViewer(input: { bridge: PdfBridge }): PdfViewerPort<HTMLCanvasElement>;
  readPdfView(id: string): Promise<PdfViewState>;
  pickPdfs(bridge: PdfBridge): Promise<PdfLibraryEntry[]>;
  renamePdf(input: { id: string; name: string }): Promise<PdfLibraryEntry>;
  sharePdf(input: { id: string; shared: boolean }): Promise<void>;
  trashLibraryFile(id: string): Promise<unknown>;
  exportLibraryFile(id: string): Promise<boolean>;
  createDeck(title: string): Promise<SlideDeck>;
  editDeck(request: DeckEditRequest): Promise<SlideDeck>;
  invoke<Key extends keyof RenderActions>(key: Key, input: RenderActions[Key][0]): Promise<RenderActions[Key][1]>;
  useT(): Translate;
  useFormats(): { t: Translate; locale: string; number(value: number, options?: Intl.NumberFormatOptions): string;
    date(value: Date | number, options?: Intl.DateTimeFormatOptions): string; list(values: readonly string[]): string };
  usePageHash(): string;
  useLibraryAction(): { run(input: { work: () => Promise<string | void> }): Promise<void>; status: string; error: string; busy: boolean };
  useLibraryQuery<T>(input: { bridge: LibraryBridge; read: () => Promise<T> }): { data?: T; error?: string } | undefined;
  useFileDrop(receive: (files: File[]) => void, disabled?: boolean): { over: boolean; handlers: {
    'data-file-drag'?: boolean; onDragOverCapture(event: DragEvent): void; onDragLeaveCapture(event: DragEvent): void; onDropCapture(event: DragEvent): void } };
  diagnostic(message: string, t: Translate, number?: (value: number) => string): string;
  pageEntity(entity: ContextEntity, selected?: boolean): Record<string, string | undefined>;
  pageTab(tab: string): Record<string, string>;
  selectAssistantObject(object: Extract<AssistantObject, { kind: 'pdf' }>): void;
  clearAssistantObject(id: string, kind: 'pdf'): void;
  composeForAssistant(text: string): void;
  importMessage(result: LibraryImport, t: Translate, locale: string): string;
  formatSize(input: { size: number }, locale: string): string;
  libraryError(input: { error: unknown }): string;
  dropLibraryFiles(library: LibraryBridge, files: File[]): Promise<LibraryImport>;
  signatureInitialsFont: string;
  signatureInk: string;
  signatureFontStacks: Record<'Great Vibes' | 'Allura' | 'Sacramento', string>;
  IconButton: ComponentType<ButtonProps>;
  Glyph: typeof RemixIcon;
  DialogX: ComponentType<Close & { disabled?: boolean; label?: string }>;
  FileDropHint: ComponentType<{ label: string; over?: boolean; busy?: boolean }>;
  RecordBacklinks: ComponentType<{ kind: 'pdf'; id: string }>;
  PageHeading: ComponentType<{ kicker?: string; title: string; description?: string; actions?: ReactNode }>;
  EmptyState: ComponentType<{ title: string; hint?: string; action?: ReactNode }>;
  PageDialog: ComponentType<{ title: string; close: () => void; children: ReactNode }>;
  TabBar: ComponentType<{ tabs: readonly Tabs[]; active: string; select(id: string): void; group: string; label: string }>;
  TabPanel: ComponentType<{ group: string; active: string; children: ReactNode }>;
}

// Local types referenced by the signatures above
type RenderActions = {
  'files.back': [z.input<typeof import('@difm/contracts/files').backInput>, unknown];
  'pdf.undo_remove_field': [{ id: string; fieldId: string }, unknown];
  'pdf.set_view': [{ id: string } & PdfViewChanges, PdfViewState];
  'pdf.rotate_pages': [{ id: string; pages: number[]; degrees: 90 | 180 | 270 }, unknown];
  'pdf.reorder_pages': [{ id: string; order: number[] }, unknown];
  'pdf.observe_page': [PdfPageObservation, PdfViewState];
  'pdf.start_signing': [{ id: string }, PdfViewState];
  'pdf.signingEdit': [Parameters<PdfSigningBridge['update']>[0], Awaited<ReturnType<PdfSigningBridge['update']>>];
  'pdf.finish_signing': [Parameters<PdfSigningBridge['finish']>[0], unknown];
  'pdf.signingAdopt': [Parameters<PdfSigningBridge['adopt']>[0], unknown];
  'pdf.signingRespond': [PdfSignatureResponse, { saved: boolean }];
  'pdf.export': [PdfEdits, Awaited<ReturnType<PdfBridge['save']>>];
  'pdf.fill': [PdfFillDraftInput, PdfFillDraftResult];
  'deck.open': [{ id: string }, SlideDeck];
  'deck.present': [z.input<typeof deckPresent>, { route: string }];
  'deck.capture': [z.input<typeof deckCapture>, { dataUrl: string; width: number; height: number }];
  'deck.save_markup': [z.input<typeof deckMarkupSave>, unknown];
};

type Tabs = { id: string; label: string; icon?: ReactNode; tag?: string; handle?: string };

type Close = { onClose: () => void };

type ButtonProps = Omit<ComponentPropsWithRef<'button'>, 'type' | 'title' | 'aria-label'> & { label: string; icon: string };
```

**`features/documents/src/react/sheets/sheets-i18n.ts`**

```ts
// 1 · Drop · retain DIFM wording and locale content in the host and feed shared views via translation.
export const sheetsEs = { … }
```

**`features/documents/src/react/slides/AssetPicker.tsx`**

```ts
// 39 · Keep · preserve behavior at the applicable shared boundary.
export function AssetPicker({ ui, useAssetsHook = useAssets, bridge, chart, onSelect, onClose }: {
  bridge: PickerBridge; chart: boolean; onSelect: (reference: `LIB:${string}`) => void; onClose: () => void;
} & { ui: DocumentsUi; useAssetsHook?: typeof useAssets })

// Local types referenced by the signatures above
type PickerBridge = WorkbookPickerPorts;
```

**`features/documents/src/react/slides/DeckEditor.tsx`**

```ts
// 17 · Drop · retain the combined wire shape in DIFM and extract individual operations.
export type OfficeBridge = WorkbookPickerPorts & { decks: DecksBridge };

// 247 · Keep · preserve behavior at the applicable shared boundary.
export function DeckEditor({ ui, useDeckHook = useDeck, id, bridge, presentation }: { id: string; bridge: OfficeBridge; presentation: Presentation } & { ui: DocumentsUi; useDeckHook?: typeof useDeck })

// Local types referenced by the signatures above
type Presentation = ReturnType<typeof presentationFromHash>;
```

**`features/documents/src/react/slides/DeckEmbed.tsx`**

```ts
// 9 · Keep · preserve behavior at the applicable shared boundary.
export function SlideNav({ ui, index, count, select }: { index: number; count: number; select: (index: number) => void } & { ui: DocumentsUi })

// 53 · Keep · preserve behavior at the applicable shared boundary.
export function DeckEmbed({ ui, useDeckHook = useDeck, deckId, title, allowUndo, bridge }: { bridge?: DecksBridge; deckId: string; title?: string; allowUndo?: boolean } & { ui: DocumentsUi; useDeckHook?: typeof useDeck })
```

**`features/documents/src/react/slides/DeckTitleDialog.tsx`**

```ts
// 7 · Keep · preserve behavior at the applicable shared boundary.
export function DeckTitleDialog({ ui, title, onSave, onClose }: {
  title?: string; onSave: (title: string) => Promise<void>; onClose: () => void;
} & { ui: DocumentsUi })
```

**`features/documents/src/react/slides/HtmlDeckTools.tsx`**

```ts
// 102 · Keep · preserve behavior at the applicable shared boundary.
export function HtmlDeckTools({ ui, deck, bridge, write, disabled, slideId }: {
  deck: SlideDeck; bridge: DecksBridge; write: Write; disabled: boolean; slideId?: string;
} & { ui: DocumentsUi })

// Local types referenced by the signatures above
type Write = (request: DeckEditRequest) => Promise<SlideDeck>;
```

**`features/documents/src/react/slides/HtmlSlide.tsx`**

```ts
// 70 · Keep · preserve behavior at the applicable shared boundary.
export function HtmlSlideFrame({ ui, useSlideFrameHook = useSlideFrame, usePreviewDocumentHook = usePreviewDocument, bridge, deck, index, draft, miniature = false }: {
  bridge: DecksBridge; deck: SlideDeck; index: number; draft?: SlideContent; miniature?: boolean;
} & { ui: DocumentsUi; useSlideFrameHook?: typeof useSlideFrame; usePreviewDocumentHook?: typeof usePreviewDocument })
```

**`features/documents/src/react/slides/Presenter.tsx`**

```ts
// 33 · Keep · preserve behavior at the applicable shared boundary.
export function Presenter({ ui, deck, bridge, startIndex, audience, onMode, onClose }: {
  deck: SlideDeck; bridge: DecksBridge; startIndex: number; audience: boolean;
  onMode: (slideId: string, mode: 'presenter' | 'audience') => void; onClose: () => void;
} & { ui: DocumentsUi })
```

**`features/documents/src/react/slides/SlideInspector.tsx`**

```ts
// 100 · Keep · preserve behavior at the applicable shared boundary.
export function SlideInspector({ ui, content, bridge, update, disabled }: {
  content: SlideContent; bridge: PickerBridge; update: Update; disabled: boolean;
} & { ui: DocumentsUi })

// Local types referenced by the signatures above
type Update = (slide: SlideContent) => void;

type PickerBridge = WorkbookPickerPorts;
```

**`features/documents/src/react/slides/SlideModal.tsx`**

```ts
// 4 · Keep · preserve behavior at the applicable shared boundary.
export function SlideModal({ ui, title, onClose, children, onKeyDown, className = '' }: {
  title: string; onClose: () => void; children: ReactNode; className?: string;
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>;
} & { ui: DocumentsUi })
```

**`features/documents/src/react/slides/SlidePreview.tsx`**

```ts
// 62 · Keep · preserve behavior at the applicable shared boundary.
export function SlidePreview({ ui, bridge, content, theme, deck, index = 0, previewOnly }: {
  bridge: DecksBridge; content: SlideContent; theme: DeckTheme; deck?: SlideDeck; index?: number; previewOnly?: boolean;
} & { ui: DocumentsUi })
```

**`features/documents/src/react/slides/SlidesPage.tsx`**

```ts
// 81 · Keep · preserve behavior at the applicable shared boundary.
export default function SlidesPage({ ui, bridge, itemId }: { bridge?: OfficeBridge; itemId?: string } & { ui: DocumentsUi })
```

**`features/documents/src/react/slides/chat-deck.ts`**

```ts
// 5 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const chatDeckSpec = {
  id: chatDeckComponentId, provider: 'desktop', capabilities: ['slide decks'], propsSchema,
}
```

**`features/documents/src/react/slides/export.ts`**

```ts
// 7 · Keep · shared data or error contract used by the listed surface.
export type ExportFormat = DeckExportFormat;

// 110 · Keep · preserve behavior at the applicable shared boundary.
export async function downloadDeck(controls: SlideExportControls, deck: SlideDeck, format: ExportFormat, slideId?: string)

// 121 · Keep · preserve behavior at the applicable shared boundary.
export function renderDeck(assets: SlideAssetReader, deck: SlideDeck, format: ExportFormat, slideId?: string)
```

**`features/documents/src/react/slides/fullscreen.ts`**

```ts
// 3 · Keep · preserve behavior at the applicable shared boundary.
export function useEditorFullscreen()
```

- `useEditorFullscreen` has a return site at `features/documents/src/react/slides/fullscreen.ts:34` with `fullscreen`, `toggle`.

**`features/documents/src/react/slides/live-decks.ts`**

```ts
// 5 · Keep · preserve behavior at the applicable shared boundary.
export function slideError(error: unknown, fallback: string)

// 38 · Keep · preserve behavior at the applicable shared boundary.
export function useDeck(ui: DocumentsUi, bridge: DecksBridge | undefined, id: string, type: 'get' | 'open' = 'get')

// 48 · Keep · preserve behavior at the applicable shared boundary.
export function useDeckList(bridge?: DecksBridge)
```

- `useDeck` has a return site at `features/documents/src/react/slides/live-decks.ts:45` with `deck`, `error`, `setWritten`.

**`features/documents/src/react/slides/slide-assets.ts`**

```ts
// 5 · Keep · preserve behavior at the applicable shared boundary.
export function assetKey(content: SlideContent)

// 21 · Keep · preserve behavior at the applicable shared boundary.
export async function readAsset(assets: SlideAssetReader, key: string): Promise<SlideAsset>
```

- `readAsset` resolves to an empty object, a decoded image or chart data. The image path revokes its object URL even on decode failure (`features/documents/src/react/slides/slide-assets.ts:11-27`).

**`features/documents/src/react/slides/slide-design.ts`**

```ts
// 3 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const slideWidth = 1280

// 4 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const slideHeight = 720

// 6 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const themes = {
  paper: { label: 'Paper', background: '#F8F7F2', ink: '#18201E', secondary: '#445451', accent: '#276B5E', line: '#B9CDC4' },
  midnight: { label: 'Midnight', background: '#14243A', ink: '#F5F8FF', secondary: '#C0CEE3', accent: '#88B8FF', line: '#425C80' },
  fern: { label: 'Fern', background: '#EAF2E7', ink: '#172C21', secondary: '#43594A', accent: '#336545', line: '#A8C3AD' },
  terracotta: { label: 'Terracotta', background: '#FAEEE6', ink: '#40251E', secondary: '#6A4840', accent: '#A6402D', line: '#DAB2A6' },
} satisfies Record<DeckTheme, { label: string; background: string; ink: string; secondary: string; accent: string; line: string }>

// 13 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const layoutLabels = { title: 'Title', bullets: 'Bullets', image: 'Image', 'two-column': 'Two columns', chart: 'Sheet chart', html: 'Designed HTML' } as const

// 14 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const slideFont = 'Arial'

// 15 · Keep · shared data or error contract used by the listed surface.
export type SlideAsset = { chart?: ChartData; image?: HTMLImageElement };

// 149 · Keep · preserve behavior at the applicable shared boundary.
export function makeScene(context: CanvasRenderingContext2D, slide: SlideContent, key: DeckTheme, asset: SlideAsset)

// 161 · Keep · preserve behavior at the applicable shared boundary.
export function drawScene({ background, graphics, context }: Scene)

// Local types referenced by the signatures above
type Scene = { background: string; graphics: Graphic[]; context: CanvasRenderingContext2D };
type Box = { x: number; y: number; w: number; h: number };

type TextStyle = { color: string; size: number; bold?: boolean; align?: 'left' | 'center' | 'right' };

type Graphic = Box & ({ type: 'rect'; color: string } | { type: 'image'; image: HTMLImageElement }
  | ({ type: 'text'; line: string } & TextStyle));
```

**`features/documents/src/react/slides/slides-i18n.ts`**

```ts
// 1 · Drop · retain DIFM wording and locale content in the host and feed shared views via translation.
export const slidesEs = { … }
```

**`features/documents/src/react/slides/style-fields.tsx`**

```ts
// 7 · Keep · preserve behavior at the applicable shared boundary.
export function useSave(onClose: () => void)

// 19 · Keep · preserve behavior at the applicable shared boundary.
export function DialogActions({ t, busy, label, onClose, disabled }: { t: Translate; busy: boolean; label: string; onClose: () => void; disabled?: boolean })

// 30 · Keep · preserve behavior at the applicable shared boundary.
export function ColorFields({ t, value, onChange }: { t: Translate; value: StyleGuide['colors']; onChange: (colors: StyleGuide['colors']) => void })

// 43 · Keep · preserve behavior at the applicable shared boundary.
export function ShapeFields({ t, draft, update }: { t: Translate; draft: StyleGuide; update: (patch: Partial<StyleGuide>) => void })
```

- `useSave` has a return site at `features/documents/src/react/slides/style-fields.tsx:16` with `busy`, `error`, `setError`, `run`.

**`features/documents/src/tools/command.ts`**

```ts
// 5 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export type DocumentChatScope = ChatContextSlot & ChatDocumentSlot<SlideDeck, DeckExportFormat> & {
  approvedFileIds?: readonly string[];
  activeFileIds?: readonly string[];
  attachedFileIds?: readonly string[];
};

// 10 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export type CommandCaller = ChatRunCaller & { chatScope?: DocumentChatScope };

// 11 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export type DesktopRegistry = Pick<CommandRegistry<CommandCaller>, 'register'>;

// 12 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const command = defineCommand<CommandCaller>()

// 13 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export { chatRun } from '@difm/contracts';

// 14 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export { jsonOutput, jsonResult } from '@difm/commands';

// 15 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export const emptyInput = z.strictObject({})

// 16 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const nativeOutput = { output: z.unknown(), outputSchema: {}, uiOnly: true } as const
```

**`features/documents/src/tools/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { registerPdfCommands, registerPdfAgentCommands, type PdfCommandPorts } from './pdf/tools.js';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { allowChatPdf } from './pdf/access.js';

// 3 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { buildSheetTools, sheetGuidance } from './sheets/tools.js';

// 4 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { registerLocalSheetCommands, sheetRequest } from './sheets/local.js';

// 5 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { registerDeckCommands, deckGuidance } from './slides/tools.js';

// 6 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { registerSlideReview } from './slides/review.js';
```

**`features/documents/src/tools/pdf/access.ts`**

```ts
// 6 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export function workspaceFileGrants(scope?: DocumentChatScope | null)

// 16 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export function allowChatPdf({ scope, id, isShared, visible }: {
  scope: DocumentChatScope | null | undefined; id: string; isShared: (input: { id: string }) => boolean; visible?: VisibleDocument;
})
```

**`features/documents/src/tools/pdf/arrange-commands.ts`**

```ts
// 47 · Keep · preserve behavior at the applicable shared boundary.
export function registerPdfArrangeCommands({ registry, api, library, requireAccess, show, pageReader }: Ports)

// Local types referenced by the signatures above
type Ports = {
  registry: DesktopRegistry; api: PdfApi; library: PdfLibrary; requireAccess: RequirePdf; pageReader?: PdfPageReader; show: Show;
};
type Show = (caller: CommandCaller, page: string) => void;
```

**`features/documents/src/tools/pdf/command-ports.ts`**

```ts
// 6 · Keep · shared data or error contract used by the listed surface.
export type RequirePdf = (id: string, caller: CommandCaller) => void;

// 8 · Keep · adapt this source contract through the host boundary described below.
export type PdfSigningCommands = {
  registry: DesktopRegistry; signing: PdfSigningService; library: PdfLibrary; requireAccess: RequirePdf;
};

// 12 · Keep · shared data or error contract used by the listed surface.
export type PdfViews = {
  read(id: string): PdfViewState;
  update(id: string, changes: Partial<PdfViewState>): PdfViewState;
};
```

**`features/documents/src/tools/pdf/drafts.ts`**

```ts
// 4 · Keep · preserve behavior at the applicable shared boundary.
export function filenameStem({ name }: { name: string })

// 8 · Keep · preserve behavior at the applicable shared boundary.
export async function saveDrafts({ library, result, names, chatId }: { library: PdfLibrary; chatId?: string; result: PdfResult<Uint8Array[]>; names: readonly string[] })
```

- `saveDrafts` passes through non-OK results. Success returns `kind` and `value.drafts` after the batch save (`features/documents/src/tools/pdf/drafts.ts:8-12`).

**`features/documents/src/tools/pdf/form-review.ts`**

```ts
// 35 · Keep · preserve behavior at the applicable shared boundary.
export function formReviewRows(fields: readonly PdfField[], values: Readonly<Record<string, PdfValue>>, labels?: Readonly<Record<string, string>>)
```

**`features/documents/src/tools/pdf/page-commands.ts`**

```ts
// 31 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const pdfPageRoute = (id?: string) => …

// 33 · Keep · preserve behavior at the applicable shared boundary.
export function registerPdfPageCommands({ registry, library, catalog, visible, requireAccess, show, readPdf }: Ports)

// Local types referenced by the signatures above
type Ports = {
  registry: DesktopRegistry; library: PdfLibrary; catalog: PdfCatalog; visible?: VisibleDocument;
  requireAccess: RequirePdf; show: (caller: CommandCaller, page: string) => void;
  readPdf: (input: { filePath: string }) => Promise<{ name: string; bytes: Uint8Array }>;
};
```

**`features/documents/src/tools/pdf/schemas.ts`**

```ts
// 4 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pdfFileId = z.string().regex(new RegExp(`^${pdfFileIdPattern}$`, 'u'),
  'Use the PDF library UUID from pdf.list without a PDF:, LIB:, or library: prefix.')

// 6 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export const pdfFileInput = z.strictObject({ id: pdfFileId })

// 7 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pdfValues = z.record(z.string().min(1).max(512), z.union([
  z.string().max(32_000), z.boolean(), z.array(z.string().max(4096)).max(100), z.null(),
]))

// 10 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pdfEdits = pdfFileInput.extend({ values: pdfValues.optional() })
```

**`features/documents/src/tools/pdf/signing-batch-commands.ts`**

```ts
// 11 · Keep · preserve behavior at the applicable shared boundary.
export function publicDraft({ revision, signer, fields, signedCopy }: PdfSigningDraft)

// 66 · Keep · preserve behavior at the applicable shared boundary.
export function registerSigningBatchCommands(ports: PdfSigningCommands)
```

- `publicDraft` has a return site at `features/documents/src/tools/pdf/signing-batch-commands.ts:12` with `revision`, `signer`, `signedCopy`, `fields`.

**`features/documents/src/tools/pdf/signing-commands.ts`**

```ts
// 84 · Keep · preserve behavior at the applicable shared boundary.
export function registerSigningCommands(ports: PdfSigningCommands)
```

**`features/documents/src/tools/pdf/signing-placements.ts`**

```ts
// 7 · Keep · preserve behavior at the applicable shared boundary.
export function resolveBlank(signing: PdfSigningService, id: string, { blankId, value, ...properties }: z.output<typeof placedBlank>)
```

- `resolveBlank` has a return site at `features/documents/src/tools/pdf/signing-placements.ts:13` with `...properties`, `...blank.position`, `...rect`, `initialValue`.

**`features/documents/src/tools/pdf/signing-questions.ts`**

```ts
// 120 · Keep · preserve behavior at the applicable shared boundary.
export function registerSigningQuestions(ports: Ports)

// Local types referenced by the signatures above
type Ports = PdfSigningCommands & { views: PdfViews; show: (caller: CommandCaller, page: string) => void };
```

**`features/documents/src/tools/pdf/signing-schemas.ts`**

```ts
// 7 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const signerName = clean(120)

// 17 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const signingField = fieldProperties.refine(({ kind, signer }) => signer || kind === 'signature' || kind === 'initials',
  'Set a signer for this field.').refine(({ x, y, width, height }) => x + width <= 1.000001 && y + height <= 1.000001, 'The signing field must fit on the page.')
  .refine(({ kind, dateFormat }) => kind === 'date' || !dateFormat, 'Only Date fields have a date format.')

// 25 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const appearance = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('type'), name: signerName, initials: clean(20), font: z.enum(pdfSignatureFonts) }),
  z.strictObject({ kind: z.enum(['draw', 'upload']), name: signerName, signature: image, initials: image }),
])

// 31 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const placedBlank = blankField.extend({ value: z.union([clean(300), z.boolean()]).optional() })

// 36 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export const signingTarget = pdfFileInput.extend({ revision })

// 46 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const updateSigning = signingTarget.extend({ change })

// 47 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const adoptSignature = z.strictObject({ appearance: appearance.nullable() })

// 48 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const finishSigning = signingTarget.extend({ values: pdfValues.optional(), includeCertificate: certificate })

// 49 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const addAgentField = signingTarget.extend({ field: z.union([signingField, blankField]) })

// 50 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const addSigningFields = signingTarget.extend({ fields: z.array(z.union([signingField, blankField])).min(1).max(maxSigningFields) })

// 51 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export const updateFieldTarget = signingTarget.extend({ fieldId })

// 52 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export const restoreFieldTarget = pdfFileInput.extend({ fieldId })

// 53 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const editAgentField = updateFieldTarget.extend({
  changes: fieldProperties.partial().extend({ dateFormat: z.enum(pdfSigningDateFormats).nullable().optional() }).refine((changes) => Object.keys(changes).length > 0, 'Give at least one field property to update.'),
})

// 56 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const setSigner = signingTarget.extend({ signer: signerName.nullable() })

// 58 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const fillSigningFields = signingTarget.extend({ values: fieldValues.default([]), placements }).refine(({ values, placements }) => values.length > 0 || placements?.length,
  { path: ['values'], message: 'Supply at least one placed-field value or blank placement.' })

// 61 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const fillAndSign = signingTarget.extend({ values: fieldValues.default([]), placements, fieldId: savedMarkField, formValues: pdfValues.optional(), formLabels: z.record(z.string().min(1).max(500), clean(120)).optional().describe('Readable labels keyed by exact form field name, used only if the PDF has no readable label.'), includeCertificate: certificate })

// 62 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const applySavedSignature = signingTarget.extend({
  fieldId: savedMarkField,
})
```

**`features/documents/src/tools/pdf/tools.ts`**

```ts
// 58 · Keep · preserve behavior at the applicable shared boundary.
export function registerPdfAgentCommands({ registry, api, library, allowed }: { registry: DesktopRegistry; api: PdfApi; library: PdfLibrary; allowed: Allow })

// 100 · Keep · preserve behavior at the applicable shared boundary.
export { registerPdfCommands, type PdfCommandPorts } from './viewer-tools.js';

// Local types referenced by the signatures above
type Allow = (id: string, caller: CommandCaller) => boolean;
```

**`features/documents/src/tools/pdf/view-commands.ts`**

```ts
// 122 · Keep · preserve behavior at the applicable shared boundary.
export function createViews(changed: () => void, preference?: SheetHeight): PdfViews

// 232 · Keep · preserve behavior at the applicable shared boundary.
export function registerPdfViewCommands(ports: ViewPorts)

// Local types referenced by the signatures above
type SheetHeight = { read(): number | undefined; write(height: number): void };

type ViewPorts = PdfSigningCommands & {
  pageReader?: PdfPageReader;
  show: (caller: CommandCaller, page: string) => void; changed: () => void; sheetHeight?: SheetHeight;
};
```

- `createViews` has a return site at `features/documents/src/tools/pdf/view-commands.ts:137` with `read`, `update`.

**`features/documents/src/tools/pdf/viewer-tools.ts`**

```ts
// 22 · Keep · adapt this source contract through the host boundary described below.
export interface PdfCommandPorts {
  /** Renders pages and reads scans with OCR; omit to leave out page images and OCR search. */
  pageReader?: PdfPageReader;
  registry: DesktopRegistry;
  library: PdfLibrary;
  api: PdfApi;
  signing: PdfSigningService;
  importPdfs: () => Promise<{ name: string; bytes: Uint8Array }[]>;
  exportPdf: (input: { name: string; bytes: Uint8Array }) => Promise<boolean>;
  loadAsset: (input: PdfAssetRequest) => Promise<Uint8Array>;
  readPdf: (input: { filePath: string }) => Promise<{ name: string; bytes: Uint8Array }>;
  /** The whole Library, for chat-linked drafts and attachments. */
  visible?: VisibleDocument;
  report?: DocumentFailure;
  invokeAsUser: (id: string, input: unknown) => Promise<unknown>;
  navigate?: (page: string) => void;
  changed: () => void;
  sheetHeight?: { read(): number | undefined; write(height: number): void };
}

// 71 · Keep · preserve behavior at the applicable shared boundary.
export function registerPdfCommands(ports: PdfCommandPorts)
```

**`features/documents/src/tools/sheets/local.ts`**

```ts
// 17 · Keep · adapt this source contract through the host boundary described below.
export const sheetRequest = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list'), format: z.enum(['csv', 'xlsx']), query: z.string().max(240), offset: z.number().int().min(0) }),
  z.strictObject({ type: z.literal('open'), id }),
  z.strictObject({ type: z.literal('save'), id, edits: z.array(edit).max(sheetLimits.cells) }),
])

// 23 · Keep · preserve behavior at the applicable shared boundary.
export function registerLocalSheetCommands({ sheets, registry, visible }: {
  sheets: DesktopSheets; registry: DesktopRegistry; visible: VisibleDocument;
})
```

**`features/documents/src/tools/sheets/tools.ts`**

```ts
// 14 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const sheetGuidance = …

// 48 · Keep · preserve behavior at the applicable shared boundary.
export function buildSheetTools(ports: SheetToolPorts)

// Local types referenced by the signatures above
type SheetToolPorts = { visible: VisibleDocument; sheets: DesktopSheets; chatForRun: (input: { runId: string }) => string | undefined; approvedFiles?: (input: { runId: string }) => readonly string[] | undefined };
```

**`features/documents/src/tools/slides/guidance.ts`**

```ts
// 1 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const designedDeckGuidance = …
```

**`features/documents/src/tools/slides/review.ts`**

```ts
// 24 · Keep · preserve behavior at the applicable shared boundary.
export function registerSlideReview({ registry, store, documents, markups, renderer }: {
  registry: DesktopRegistry; store: DeckStore; documents: SlideDocuments; markups: SlideMarkups; renderer: SlideRenderer;
})
```

**`features/documents/src/tools/slides/tools.ts`**

```ts
// 25 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const deckGuidance = …

// 270 · Keep · preserve behavior at the applicable shared boundary.
export function registerDeckCommands(ports: Ports & { registry: DesktopRegistry })

// Local types referenced by the signatures above
type Ports = { store: DeckStore; assets: SlideAssets; documents: SlideDocuments;
  exportFile: FileExporter; renderer: SlideRenderer; navigate: (page: string) => void; report?: DocumentFailure;
  setWorkspace: (caller: CommandCaller, workspace: WorkspaceContext) => void; };
```

**`packages/contracts/src/document-style.ts`**

```ts
// 3 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const designFonts = ['DM Sans', 'Space Grotesk', 'System Sans', 'System Serif', 'System Rounded', 'Mono'] as const

// 6 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const styleColors = z.strictObject({
  primary: hex, accent: hex, background: hex, surface: hex, ink: hex, muted: hex, border: hex,
})

// 9 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const styleGuide = z.strictObject({
  colors: styleColors,
  fonts: z.strictObject({ display: font, body: font }),
  radius: z.number().int().min(0).max(40),
  spacing: z.number().int().min(3).max(8),
  tone: z.string().trim().max(600),
})

// 16 · Keep · shared data or error contract used by the listed surface.
export type StyleGuide = z.infer<typeof styleGuide>;

// 17 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const defaultStyleGuide: StyleGuide

// 22 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const stylePatch = z.strictObject({
  colors: styleColors.partial().optional(), fonts: styleGuide.shape.fonts.partial().optional(),
  radius: styleGuide.shape.radius.optional(), spacing: styleGuide.shape.spacing.optional(), tone: styleGuide.shape.tone.optional(),
})
```

**`packages/contracts/src/documents-pdf.ts`**

```ts
// 3 · Drop · DIFM wire constant, routing rule or app-specific reference syntax; keep it in the host.
export const PDF_CHANNELS = {
  list: 'difm:pdf:list',
  changed: 'difm:pdf:changed',
  import: 'difm:pdf:import',
  read: 'difm:pdf:read',
  open: 'difm:pdf:open',
  find: 'difm:pdf:find',
  view: 'difm:pdf:view',
  viewState: 'difm:pdf:view-state',
  viewChanged: 'difm:pdf:view-changed',
  startSigning: 'difm:pdf:sign-start',
  share: 'difm:pdf:share',
  rename: 'difm:pdf:rename',
  preview: 'difm:pdf:preview',
  save: 'difm:pdf:save',
  loadAsset: 'difm:pdf:load-asset',
} as const

// 21 · Keep · shared data or error contract used by the listed surface.
export interface PdfLibraryEntry {
  readonly id: string;
  readonly name: string;
  readonly signed?: boolean;
  readonly status: 'local' | 'shared' | 'draft';
  readonly created?: string;
  readonly size?: number;
}

// 31 · Keep · shared data or error contract used by the listed surface.
export interface PdfListEntry extends PdfLibraryEntry {
  /** Null when the PDF is too large to count quickly, encrypted or unreadable. */
  readonly pages: number | null;
  /** Signing fields placed on this PDF and how many still wait for a value. */
  readonly signing: { readonly fields: number; readonly pending: number; readonly signedCopyId?: string };
}

// 38 · Keep · shared data or error contract used by the listed surface.
export type PdfEdits = { readonly id: string; readonly values?: Readonly<Record<string, PdfValue>> };

// 39 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type PdfFillDraftInput = { fileId: string; values: Readonly<Record<string, PdfValue>> };

// 40 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type PdfFillDraftResult = PdfResult<{ drafts: PdfLibraryEntry[] }>;

// 42 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pdfSigningPanels = ['fields', 'signers', 'sign'] as const

// 43 · Keep · shared data or error contract used by the listed surface.
export type PdfSigningPanel = typeof pdfSigningPanels[number];

// 44 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const fileDetailsTabs = ['details', 'tags', 'actions'] as const

// 45 · Keep · shared data or error contract used by the listed surface.
export type FileDetailsTab = typeof fileDetailsTabs[number];

// 46 · Keep · shared data or error contract used by the listed surface.
export type ViewerFileSheet<Content> = {
  tabs: Readonly<Record<FileDetailsTab, Content>>;
  summary: Content;
};

// 50 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pdfViewerTabs = [...pdfSigningPanels, ...fileDetailsTabs] as const

// 51 · Keep · shared data or error contract used by the listed surface.
export type PdfViewerTab = typeof pdfViewerTabs[number];

// 52 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const viewerSheetSizing = { initial: 40, min: 20, max: 75 } as const

// 53 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type PdfFormTarget = { name: string; widget: number };

// 54 · Keep · shared data or error contract used by the listed surface.
export type PdfPageObservation = { id: string; page: number; pageNavigation: number };

// 55 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type PdfSignatureRequest = { requestId: string; signers: string[] };

// 56 · Keep · shared data or error contract used by the listed surface.
export type PdfSignatureResponse = { id: string; requestId: string; appearance: PdfSignatureAppearance | null };

// 57 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type PdfViewState = { page: number; zoom: number; panel: PdfViewerTab; panelOpen: boolean; sheetHeight: number; pageNavigation: number; guided: boolean; findOpen: boolean; includeCertificate?: boolean;
  focusedFieldId: string | null; focusedFormField: PdfFormTarget | null; signatureRequest?: PdfSignatureRequest };

// 59 · Keep · shared data or error contract used by the listed surface.
export type PdfViewChanges = Partial<Omit<PdfViewState, 'signatureRequest' | 'pageNavigation'>>;

// 60 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const initialPdfView: PdfViewState

// 61 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type PdfFindInput = { id: string; query?: string; pages?: number[]; includeLines?: boolean };

// 63 · Keep · shared data or error contract used by the listed surface.
export type PdfFindMatch = { page: number; text: string; bounds: PdfSigningRect; source: 'text' | 'underscore' | 'rule' | 'ocr' | 'ocr-skipped'; near?: string; blankId?: string;
  confidence?: number; reason?: 'limit' | 'timeout' | 'failed' };

// 66 · Drop · retain the combined wire shape in DIFM and extract individual operations.
export interface PdfBridge {
  open(input: { id: string }): Promise<unknown>;
  find(input: PdfFindInput): Promise<PdfFindMatch[]>;
  view(input: { id: string } & PdfViewChanges): Promise<PdfViewState>;
  viewState(input: { id: string }): Promise<PdfViewState>;
  onViewChanged(input: { listener: () => void }): () => void;
  startSigning(input: { id: string }): Promise<PdfViewState>;
  signing: PdfSigningBridge;
  onChanged: (input: { listener: () => void }) => () => void;
  list: (input: Record<string, never>) => Promise<PdfListEntry[]>;
  import: (input: Record<string, never>) => Promise<PdfLibraryEntry[]>;
  read: (input: { id: string }) => Promise<{ bytes: Uint8Array; inspection: PdfResult<PdfInspection>; electronicSigned?: boolean }>;
  share: (input: { id: string; shared: boolean }) => Promise<void>;
  rename: (input: { id: string; name: string }) => Promise<PdfLibraryEntry>;
  preview: (input: PdfEdits) => Promise<PdfResult<Uint8Array>>;
  save: (input: PdfEdits) => Promise<PdfResult<{ saved: boolean }>>;
  loadAsset: (input: PdfAssetRequest) => Promise<Uint8Array>;
}

// 85 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const pdfFileIdPattern = '[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}'

// 87 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export function pdfIdsInMessage({ prompt }: { prompt: string }): string[]

// 96 · Drop · DIFM wire constant, routing rule or app-specific reference syntax; keep it in the host.
export const PDF_SIGNING_CHANNELS = {
  state: 'difm:pdf:sign-state',
  detect: 'difm:pdf:sign-detect',
  update: 'difm:pdf:sign-update',
  adopt: 'difm:pdf:sign-adopt',
  finish: 'difm:pdf:sign-finish',
} as const

// 104 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const maxSigningFields = 200

// 105 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const maxSignatureImageLength = 360_000

// 107 · Keep · shared data or error contract used by the listed surface.
export interface PdfSigningDraft {
  revision: number;
  signer?: string | null;
  fields: PdfSigningField[];
  appearances: Record<string, PdfSignatureAppearance>;
  signedCopy?: PdfLibraryEntry;
}

// 115 · Keep · preserve behavior at the applicable shared boundary.
export function selectedPdfSigner(draft?: PdfSigningDraft)

// 124 · Keep · shared data or error contract used by the listed surface.
export type PdfSigningChange =
  | { action: 'add'; fields: PdfSigningFieldInput[] }
  | { action: 'signer'; signer: string | null }
  | { action: 'edit'; fieldId: string; field: PdfSigningFieldInput }
  | { action: 'remove' | 'clear'; fieldId: string }
  | { action: 'apply'; fieldId: string; appearance?: PdfSignatureAppearance; text?: string; checked?: boolean };

// 131 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type PdfSigningTarget = { id: string; revision: number };

// 132 · Keep · shared data or error contract used by the listed surface.
export type PdfSigningFillValue = { fieldId: string; value: string | boolean };

// 134 · Drop · retain the combined wire shape in DIFM and extract individual operations.
export interface PdfSigningBridge {
  state(input: { id: string }): Promise<{ draft: PdfSigningDraft; saved: PdfSignatureAppearance | null }>;
  detect(input: { id: string }): Promise<PdfSigningSuggestion[]>;
  update(input: PdfSigningTarget & { change: PdfSigningChange }): Promise<PdfSigningDraft>;
  adopt(input: { appearance: PdfSignatureAppearance | null }): Promise<void>;
  finish(input: PdfSigningTarget & { values?: Readonly<Record<string, PdfValue>>; includeCertificate?: boolean }): Promise<PdfSigningDraft>;
}
```

**`packages/contracts/src/documents-sheets.ts`**

```ts
// 4 · Drop · DIFM wire constant, routing rule or app-specific reference syntax; keep it in the host.
export const SHEETS_CHANNEL = 'difm:sheets:request'

// 6 · Drop · retain the combined wire shape in DIFM and extract individual operations.
export type SheetsCommand =
  | { type: 'list'; format: SheetFormat; query: string; offset: number }
  | { type: 'open'; id: string }
  | { type: 'save'; id: string; edits: SheetEdit[] };

// 11 · Drop · retain the combined wire shape in DIFM and extract individual operations.
export interface SheetsBridge {
  request: <C extends SheetsCommand>(input: C) => Promise<{ list: LibraryPage; open: SheetDocument; save: LibraryItem }[C['type']]>;
}
```

**`packages/contracts/src/slide-html.ts`**

```ts
// 7 · Keep · preserve behavior at the applicable shared boundary.
export function escapeHtml(value: string)

// 11 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const libraryRefs = (html: string) => …

// 24 · Keep · preserve behavior at the applicable shared boundary.
export function slideDocument({ css, body, content, style, index, total, title, images }: {
  css: string; body: string; content: SlideContent; style: DeckStyle; index: number; total: number;
  title: string; images: Readonly<Record<string, string>>;
})
```

**`packages/contracts/src/slides.ts`**

```ts
// 4 · Drop · DIFM wire constant, routing rule or app-specific reference syntax; keep it in the host.
export const deckChannels = { request: 'difm:decks:request', changed: 'difm:decks:changed' } as const

// 5 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const chatDeckComponentId = 'DifmSlideDeck'

// 7 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckTheme = z.enum(['paper', 'midnight', 'fern', 'terracotta'])

// 8 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const slideLayout = z.enum(['title', 'bullets', 'image', 'two-column', 'chart', 'html'])

// 9 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const libraryAsset = z.templateLiteral(['LIB:', z.uuid()])

// 10 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckTitle = z.string().trim().min(1).max(120)

// 17 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const chartSource = z.strictObject({
  reference: libraryAsset, worksheet: z.string().max(31),
  range: z.string().trim().toUpperCase().regex(/^[A-Z]{1,3}[1-9]\d{0,4}:[A-Z]{1,3}[1-9]\d{0,4}$/u, 'Enter a range such as A1:B8.'),
  headers: z.boolean(),
})

// 23 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const slideSize = { width: 960, height: 540 } as const

// 24 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const maxSlideHtml = 100_000

// 25 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const maxChromeHtml = 20_000

// 30 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const htmlSlide = z.strictObject({
  ...common, layout: z.literal('html'), html: htmlFields.html,
  notes: notes.default(''), section: htmlFields.section.default(''), footnote: htmlFields.footnote.default(''), chrome: htmlFields.chrome.default(true),
})

// 34 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckStyle = styleGuide.extend({ header: z.string().max(maxChromeHtml), footer: z.string().max(maxChromeHtml) })

// 35 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckStylePatch = stylePatch.extend({ header: deckStyle.shape.header.optional(), footer: deckStyle.shape.footer.optional() })

// 36 · Keep · shared data or error contract used by the listed surface.
export type DeckStyle = z.infer<typeof deckStyle>;

// 37 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const defaultDeckStyle: DeckStyle

// 38 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const slideContent = z.discriminatedUnion('layout', [
  z.strictObject({ ...common, layout: z.literal('title'), subtitle }),
  z.strictObject({ ...common, layout: z.literal('bullets'), bullets }),
  z.strictObject({ ...common, layout: z.literal('image'), image: image.nullable() }),
  z.strictObject({ ...common, layout: z.literal('two-column'), left: column, right: column }),
  z.strictObject({ ...common, layout: z.literal('chart'), source: chartSource.nullable() }),
  htmlSlide,
])

// 46 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const slidePatch = z.strictObject({
  layout: slideLayout, title, notes, subtitle, bullets, image: image.nullable(), left: column, right: column,
  source: chartSource.nullable(), ...htmlFields,
}).partial()

// 51 · Keep · shared data or error contract used by the listed surface.
export type SlideContent = z.infer<typeof slideContent>;

// 52 · Keep · shared data or error contract used by the listed surface.
export type SlidePatch = z.infer<typeof slidePatch>;

// 53 · Keep · shared data or error contract used by the listed surface.
export type SlideLayout = z.infer<typeof slideLayout>;

// 54 · Keep · shared data or error contract used by the listed surface.
export type DeckTheme = z.infer<typeof deckTheme>;

// 55 · Keep · shared data or error contract used by the listed surface.
export type ChartSource = z.infer<typeof chartSource>;

// 56 · Keep · shared data or error contract used by the listed surface.
export type ChartData = { series: string; points: { label: string; value: number }[] };

// 57 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const maxDeckSlides = 60

// 59 · Keep · preserve behavior at the applicable shared boundary.
export function blankSlide(layout: SlideLayout, title = '', notes = ''): SlideContent

// 70 · Keep · shared data or error contract used by the listed surface.
export type DeckSlide = { id: string; content: SlideContent };

// 71 · Keep · shared data or error contract used by the listed surface.
export type DeckDraft = { title: string; theme: DeckTheme; slides: DeckSlide[]; style?: DeckStyle };

// 72 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type DeckTarget = { id: string; revision: number };

// 73 · Keep · shared data or error contract used by the listed surface.
export type SlideDeck = DeckDraft & DeckTarget & { slug?: string; canUndo: boolean };

// 74 · Keep · shared data or error contract used by the listed surface.
export type DeckSummary = DeckTarget & { slug?: string; title: string; slideCount: number; theme: DeckTheme };

// 79 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckCreate = z.strictObject({
  title: deckTitle, theme: deckTheme.optional(), style: deckStylePatch.optional(),
  slides: z.array(slideContent).min(1).max(maxDeckSlides).optional(),
})

// 83 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckAddSlide = z.strictObject({ ...target, slide: slideContent, afterSlideId: id.optional(),
  position: z.number().int().min(1).max(maxDeckSlides).optional() })

// 85 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckUpdateSlide = z.strictObject({ ...target, ...slideId, patch: slidePatch })

// 86 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckApplyTheme = z.strictObject({ ...target, theme: deckTheme })

// 87 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckAddress = z.string().min(1).max(180).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/iu)

// 88 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckGet = z.strictObject({ id: deckAddress.describe('Deck slug or UUID') })

// 89 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckUndo = z.strictObject(target)

// 91 · Keep · shared data or error contract used by the listed surface.
export type DeckExportFormat = z.infer<typeof deckExportFormat>;

// 92 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckSaved = deckGet.extend({ revision: target.revision }).partial()

// 93 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckExport = deckSaved.extend({ format: deckExportFormat, slideId: id.optional() })

// 94 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckPresent = deckSaved.extend({ slideId: id.optional(), mode: z.enum(['presenter', 'audience']).optional() })

// 95 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckExportMime: Record<DeckExportFormat, string>

// 98 · Keep · preserve behavior at the applicable shared boundary.
export function deckExportName(title: string, format: DeckExportFormat, position?: number)

// 102 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckRename = z.strictObject({ ...target, title: deckTitle })

// 103 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckMoveSlide = z.strictObject({ ...target, ...slideId, direction: z.enum(['up', 'down']) })

// 104 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckRemoveSlide = z.strictObject({ ...target, ...slideId })

// 105 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckDuplicateSlide = z.strictObject({ ...target, ...slideId })

// 106 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckMoveTo = z.strictObject({ ...target, ...slideId, position: z.number().int().min(1).max(maxDeckSlides) })

// 107 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckSetStyle = z.strictObject({ ...target, style: deckStylePatch })

// 108 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckPreview = z.strictObject({ ...target, ...slideId, draft: slideContent.optional() })

// 109 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckCapture = z.strictObject({ ...target, ...slideId, markup: z.boolean().optional() })

// 110 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deckMarkupSave = z.strictObject({ ...target, ...slideId,
  dataUrl: z.string().max(8_000_000).regex(/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/u), note: z.string().max(4000) })

// 112 · Keep · adapt this source contract through the host boundary described below.
export const deckRequest = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list') }),
  deckGet.extend({ type: z.literal('get') }),
  deckGet.extend({ type: z.literal('open') }),
  deckCreate.extend({ type: z.literal('create') }),
  deckAddSlide.extend({ type: z.literal('add_slide') }),
  deckUpdateSlide.extend({ type: z.literal('update_slide') }),
  deckApplyTheme.extend({ type: z.literal('apply_theme') }),
  deckRename.extend({ type: z.literal('rename') }),
  deckMoveSlide.extend({ type: z.literal('move_slide') }),
  deckRemoveSlide.extend({ type: z.literal('remove_slide') }),
  deckDuplicateSlide.extend({ type: z.literal('duplicate_slide') }),
  deckMoveTo.extend({ type: z.literal('move_to') }),
  deckSetStyle.extend({ type: z.literal('set_style') }),
  deckPreview.extend({ type: z.literal('preview') }),
  deckUndo.extend({ type: z.literal('undo') }),
  deckExport.required({ id: true, revision: true }).extend({ type: z.literal('export') }),
  z.strictObject({ type: z.literal('chart'), source: chartSource }),
  z.strictObject({ type: z.literal('image'), reference: libraryAsset }),
])

// 133 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type DeckRequest = z.infer<typeof deckRequest>;

// 134 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type DeckEditRequest = Extract<DeckRequest, { type: 'add_slide' | 'update_slide' | 'apply_theme' | 'rename' |
  'move_slide' | 'move_to' | 'remove_slide' | 'duplicate_slide' | 'set_style' | 'undo' }>;

// 136 · Keep · shared data or error contract used by the listed surface.
export type DeckDownload = { name: string; bytes: Uint8Array };

// 137 · Keep · shared data or error contract used by the listed surface.
export type SlideScreenshot = { dataUrl: string; width: number; height: number };

// 144 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const isHtmlDeck = (deck: Pick<DeckDraft, 'slides' | 'style'>) => …

// 147 · Drop · retain the combined wire shape in DIFM and extract individual operations.
export interface DecksBridge {
  request: <C extends DeckRequest>(input: C) => Promise<DeckReply<C>>;
  onChanged: (input: { listener: () => void }) => () => void;
}

// Local types referenced by the signatures above
type DeckReply<C extends DeckRequest> = C extends { type: infer T }
  ? T extends keyof DeckReplies ? DeckReplies[T] : SlideDeck : never;
type DeckReplies = {
  list: DeckSummary[]; chart: ChartData; image: Uint8Array; preview: string; export: SlideDeck | DeckDownload;
};
```

</details>

#### 3. What stays in DIFM

Keep file operations behind `DocumentLibrary`, `VisibleDocument`, `FileExporter` and `DocumentFailure`. Replace Library rows, chat links, source names, grant arrays and export receipts with host projections. The host provides the insertion transaction, batch semantics and authorization callbacks (`features/documents/src/core/library-ports.ts:4-22`). Keep `pdf-draft`, `pdf-signed`, `sheet-copy`, copy naming, Downloads and sharing in DIFM.

- Slides use `DeckPersistence`, `DeckSanitizer`, `SlideMarkups`, `SlideAssets`, `SlideDocuments`, `SlideCapture`, `OpenSlideCapture`, `PdfMerger` and `SlideRenderer`. Keep slug allocation and old aliases, `LIB:` token parsing, permission checks, CSS namespace, Electron surface, fullscreen, route receipts and `DifmSlideDeck` registration in DIFM. Separate the image/chart reader from the authorization capability.
- PDF uses `PdfRasterOpener` and `PdfRasterDocument`, `PdfOcrStarter` and `PdfOcrSession`, `PdfPageReader`, `PdfSigningService` and A4’s viewer port. Inject date locale, approved appearances, human prompts and the host sheet-height preference. Keep signing drag MIME, PDF message references, draft links and the PDF page route in DIFM.
- Adapt `PdfCommandPorts`, `RequirePdf`, `PdfSigningCommands`, `PdfViews`, `DocumentsUi`, `WorkbookPickerPorts`, `SlideAssetReader` and `SlideExportControls` to host callbacks. The proposed `DocumentCommandHost` must replace desktop caller, registry, chat grants, confirmations, inverse receipts, current selection, broadcasts and navigation. Keep all IPC constants, command aliases, product guidance, Spanish catalogs and combined bridge types in the host. Retain schema compatibility for existing decks, markups, signing drafts, saved appearances and audit rows.

Retain the exact `LibraryBridge`, `OfficeBridge`, `PdfBridge`, `PdfSigningBridge`, `SheetsCommand`, `SheetsBridge` and `DecksBridge` shapes in the compatibility layer. Extract the narrower operations used by each view. In particular, replace the dependency of `PdfSigningService` on `PdfSigningBridge['update']` with a standalone update contract. Do not export the desktop bridge graph from the shared core.

#### 4. Dependencies

Manifest sources `features/documents/package.json`, `packages/contracts/package.json`.

- Jini imports `@jini-ai/agentic/render-surface`, `@jini-ai/canvas/annotation-canvas`, `@jini-ai/core`, `@jini-ai/core/contracts/site/agentic-dom`, `@jini-ai/protocol/a2ui`, `@jini-ai/ui`.
- Third-party/runtime `@ag-ui/core`, `@fontsource-variable/dm-sans`, `@fontsource-variable/space-grotesk`, `parse5`, `pdf-lib`, `pptxgenjs`, `react`, `tailwindcss`, `zod`, `zod/v3`. Native modules `node:crypto`, `node:fs/promises`, `node:module`, `node:path`, `node:sqlite`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/commands`
- `@difm/contracts` and `@difm/contracts/files`
- `@difm/pdf`
- `@difm/pdf/browser`
- `@difm/sheets`
- `packages/contracts/src/library-model.ts`

Package the CSS and WOFF2 files resolved at `features/documents/src/adapters/slides/tailwind.ts:17-18,25`. The Node renderer reads those files at runtime.

#### 5. Edge cases

**Deck changes.** Schemas limit a deck to 1–60 slides. A new deck defaults to paper with one title slide, or an HTML slide when a style is supplied. Changing layout rebuilds the content base. Position is one-based and mutually exclusive with `afterSlideId`. Reject missing slides, out-of-range absolute destinations and deleting the last slide. An edge move can be a no-op. Compare revisions before editing and at the storage write. An unchanged serialized draft skips the write and notification. Keep 20 prior drafts. Undo pops history and refuses an empty stack. The optional authorization callback runs before insert and on ordinary edits, including no-ops. Undo goes straight to commit. Tool handlers check newly referenced assets according to the operation (`packages/contracts/src/slides.ts:7-150`, `features/documents/src/core/deck-store.ts:28-144`, `features/documents/src/tools/slides/tools.ts:43-67,215-268`).

**Persistence and preview.** Keep JSON drafts and history readable with and without a slug column. Markups replace by deck and slide ID with the revision stored alongside the note. A local draft rebases only if its slide still matches the original base (`features/documents/src/adapters/slides/store.ts:7-49`, `features/documents/src/adapters/slides/markups.ts:6-17`, `features/documents/src/react/slides/DeckEditor.tsx:109-127`). HTML slides are 960×540 with 100,000 body characters and 20,000 each for header and footer. Preserve the passive tag and attribute allowlists, depth cutoff, restricted image sources, escaped chrome variables, missing-image fallback and content security policy. Sanitize before assembly. Preserve scoped Tailwind and fonts, image promise eviction after failure and structured fallback for empty HTML (`packages/contracts/src/slides.ts:23-39`, `packages/contracts/src/slide-html.ts:3-38`, `features/documents/src/adapters/slides/static-html.ts:4-42`, `features/documents/src/adapters/slides/html.ts:40-66`, `features/documents/src/adapters/slides/tailwind.ts:29-70`).

**Export.** Resolve the stored deck and check an optional requested revision. A slide ID is valid only for PNG, defaulting to the first slide. Designed decks use the HTML renderer. PDF merges the first page of each print, PPTX embeds screenshots with speaker notes, PNG captures one slide. Honor cancellation, close the surface in cleanup and cap rendered output at 64 MiB. Structured export passes the saved deck to the user renderer or the agent’s live render callback. Keep the editable PPTX path. Office dirty-draft rules are separate in A2 (`features/documents/src/tools/slides/tools.ts:100-107,149-181`, `features/documents/src/adapters/slides/render.ts:7-96`, `features/documents/src/react/slides/export.ts:1-121`).

**PDF files and signing.** Require PDF MIME, normalize the filename suffix, reject sizes above 64 MiB and any read length mismatch. Keep shared viewer height separate from per-file state. At 64 entries evict a view without a pending signature request if available (`features/documents/src/core/pdf-library.ts:7-79`, `features/documents/src/tools/pdf/view-commands.ts:122-138`). A missing draft starts at revision zero. Refuse editing signed copies and unsupported protected originals. Check placement, draft revision, signer and expected saved appearance before applying a batch. Agent completion reports missing marks or required signature/initials as human-required before ordinary missing fields. Saved marks can satisfy the check. A completed non-batch finish can return the current draft. Recheck the revision in the insertion callback, audit the signed copy, clear draft appearances and advance the revision. Preserve guarded inverse operations, the 48-entry removal receipt cache and stale undo refusal (`features/documents/src/core/pdf-signing-service.ts:30-43`, `features/documents/src/adapters/pdf/signing.ts:18-85,89-174,184-231`, `features/documents/src/adapters/pdf/signing-fields.ts:12-235`, `features/documents/src/adapters/pdf/signing-store.ts:7-60`).

**Page reads.** Images use a default 1,600-pixel long edge and return the page count for invalid indices. OCR deduplicates and sorts pages, then serves cache hits by file digest and page before applying the eight-page limit to misses. Defaults are 200 cached pages and 60 seconds. Report skipped pages separately on limit, timeout and recognition failure. Caller cancellation during the batch propagates. Close the reader and raster in batch cleanup (`features/documents/src/adapters/pdf/page-reader.ts:5-96`).

**Sheets.** Check file presence, format, size and exact byte count. Save a tagged copy with an optional chat link. Authorize and load the source before applying edits. At insertion, authorize again and check that the record still exists. This callback does not reread bytes or compare digests. Only XLSX supplies original workbook bytes to Office (`features/documents/src/core/sheets-service.ts:17-61`).

#### 6. Existing tests

Move the portable cases in `features/documents/src/testing/{PdfFields.test.tsx,PdfSigningPage.test.tsx,PdfViewer.test.tsx,scroll-pages.test.ts,pdf-page-reader.test.ts}` and `features/documents/src/tools/pdf/signing-autofill.test.ts` with their fixtures. Promote the persistence contract from `features/documents/src/testing/persistence.ts` and the in-memory deck assertions from `apps/desktop/src/main/slide-deck-store.test.ts:25`. Retain the migrated-schema/route alias cases and the desktop end-to-end scenarios `development/tool-coverage/behavior-{b,c,d,pdf-pages}.test.mjs` for reviewed signing, form operations, OCR/page ordering, saved-versus-live export, HTML edit and deck navigation.

- `apps/desktop/src/main/slide-slug-migration.test.ts` covers the slide migration backfills old rows, keeps renamed slugs and preserves UUID lookup (L7) and migrating a blank database inserts no deck or alias rows (L31).
- `apps/desktop/src/renderer/page-layout.test.ts` covers lets list, detail and install surfaces use the entire page content box (L56) and limits prose inside full-width task and file cards (L68) and shares density-aware gutters, section gaps and card insets across page layouts (L74).
- `development/evals/demo-cloud-run-2026-12-08/regressions/document-export.mts` covers a PDF exported into this chat can be opened without granting access to another chat (L6) and private PDF decoys stay inaccessible even when one is an Office export in a different chat (L19).
- `development/evals/demo-cloud-run-2026-12-08/regressions/slide-artwork.mts` covers the Chromium slide export raster preserves an opaque PNG swatch exactly (L21).
- `features/documents/src/testing/PdfFields.test.tsx` covers AcroForm controls and the grouped field list prefer tooltips, page text and readable fallback names (L105) and AcroForm controls keep technical keys out of fallback labels (L134) and viewer edits and AI fill use the same draft command and reopen with all values on their pages (L171) and inspect and split explain why an inaccessible PDF cannot be used without disclosing the file (L212) and the selected signing field exposes a named remove button and responds to both Delete and Backspace (L222).
- `features/documents/src/testing/PdfSigningPage.test.tsx` covers the signing handles capture different drags, hold the preview through persistence and send the current revision (L42).
- `features/documents/src/testing/PdfViewer.test.tsx` covers Escape in Find closes it and returns focus before Escape collapses the viewer sheet (L10).
- `features/documents/src/testing/pdf-page-reader.test.ts` covers OCR results are cached per file and page (L30) and OCR stops at the page limit and reports skipped pages (L42) and a failing page is skipped and the rest are still read (L50) and pages left when the time budget runs out are skipped with a timeout reason (L57) and page images are PNG renders limited to 1600 px and reject pages out of range (L65).
- `features/documents/src/testing/scroll-pages.test.ts` covers continuous scrolling tracks mixed page heights and loads only the nearby pages (L6) and move clamps the entire box to the page and preserves its size (L17) and resize anchors the top left and respects minimum size and page edge (L24) and pointer coordinates use the visible page box at 200% zoom, including horizontal scrolling (L31).
- `features/documents/src/tools/pdf/signing-autofill.test.ts` covers fill_fields reviews normalized values once, writes nothing before approval, and undoes the whole draft revision (L89) and fill_fields decline makes no change (L106) and fill_fields rejects invalid dates before showing approval or changing any fields (L115) and fill_fields rejects a revision conflict while waiting and refuses a completed field (L131) and saved marks are batched, limited to eligible fields, and bound to the approved appearance (L144).

The public testing barrel also re-exports openSlideDecks and registerDeckCommands at `features/documents/src/testing/index.ts:10-11` and the six persistence helpers at lines 91–92. Retarget both adapter re-exports. Replace the desktop library reference and path in the exporter fake with host-provided values. These are the testing headers outside the production count.

```ts
// features/documents/src/testing/index.ts
export function createMemoryDeckPersistence(): DeckPersistence
export function createSqliteDeckFixture(db = new DatabaseSync(':memory:'))
export function runDeckPersistenceContractTests(factory: () => { storage: DeckPersistence; close?: () => void })
export function createSlideCaptureDouble(outputs: { png: Uint8Array; pdf: Uint8Array })
export function createFileExporterDouble()

// features/documents/src/testing/persistence.ts
export function createMemoryPdfSigningStore(): SigningStore
export function createSqlitePdfSigningFixture(): Fixture<SigningStore>
export function runPdfSigningStoreContractTests(factory: () => Fixture<SigningStore>)
export function createMemorySlideMarkups(): SlideMarkups
export function createSqliteSlideMarkupFixture(): Fixture<SlideMarkups>
export function runSlideMarkupsContractTests(factory: () => Fixture<SlideMarkups>)
```

#### 7. Deleted afterwards

Retire the `features/documents/` workspace after portable code, CSS and tests ship. Keep the composition and registry shells at the caller paths below. Move only the model and shared schemas of `packages/contracts/src/{slides,slide-html,document-style,documents-pdf,documents-sheets}.ts`; retain DIFM wire names/routes there or in equivalent host shims.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/main/composition/bridges/library-documents.ts:4`
- `apps/desktop/src/main/composition/bridges/library-resources.ts:10`
- `apps/desktop/src/main/composition/bridges/notes-office.ts:23`
- `apps/desktop/src/main/composition/bridges/office-documents.ts:1`
- `apps/desktop/src/main/composition/bridges/sheet-library.ts:4`
- `apps/desktop/src/main/composition/bridges/tasks-sources.ts:7`
- `apps/desktop/src/main/composition/bridges/views-editor-io.ts:6`
- `apps/desktop/src/main/composition/slices/documents.ts:4,5,6,7`
- `apps/desktop/src/main/composition/transport/pdf.ts:5`
- `apps/desktop/src/main/desktop-chat-main.ts:26`
- `apps/desktop/src/main/pdf/dialogs.ts:7`
- `apps/desktop/src/main/slides/assets.ts:3`
- `apps/desktop/src/main/slides/electron-capture.ts:5`
- `apps/desktop/src/main/slides/render.ts:2`
- `apps/desktop/src/main/slides/screenshot-port.ts:2`
- `apps/desktop/src/renderer/composition/deck-embed.tsx:2`
- `apps/desktop/src/renderer/composition/documents-export.ts:1`
- `apps/desktop/src/renderer/composition/documents.tsx:4`
- `apps/desktop/src/renderer/composition/office-documents.tsx:3`
- `apps/desktop/src/renderer/composition/view-controls.tsx:7`
- `apps/desktop/src/renderer/i18n/dictionaries.ts:6`
- `features/documents/src/testing/index.ts:4,5,6,7,10,11`
- `features/documents/src/testing/persistence.ts:5,6,7`
- `packages/contracts/src/files.ts:3`
- `packages/contracts/src/index.ts:110,111,112,113,114`
- `packages/contracts/src/nav/slides.ts:2`
- `packages/contracts/src/renderer-command.ts:7,15,18,104,111,115`
- `packages/contracts/src/run-ports.ts:7`

- `apps/desktop/src/main/composition/slices/documents.ts`. Replace document service/adapters at composition and keep Electron wiring.

Also migrate or retarget these consumers and source checks.

- `apps/desktop/src/main/slide-deck-store.test.ts:9`
- `apps/desktop/src/main/slide-slug-migration.test.ts:4`
- `apps/desktop/src/renderer/page-layout.test.ts:25`
- `development/evals/demo-cloud-run-2026-12-08/regressions/document-export.mts:3`
- `development/evals/demo-cloud-run-2026-12-08/regressions/slide-artwork.mts:11,12`
- `features/documents/src/testing/PdfFields.test.tsx:12,13,14,15,16,17,18,19,20`
- `features/documents/src/testing/PdfSigningPage.test.tsx:7,8`
- `features/documents/src/testing/PdfViewer.test.tsx:7,8`
- `features/documents/src/testing/pdf-page-reader.test.ts:3,4`
- `features/documents/src/testing/scroll-pages.test.ts:3,4`
- `features/documents/src/tools/pdf/signing-autofill.test.ts:11,12,13,14,15,16`

Check `development/scripts/parity-inventory.ts:25,30` for static parity schema lookups.

#### 8. Size and risk

**L**. Preserve deck and signing revisions across existing SQLite rows.

### A2 Notes and Office feature

#### 1. Source

**2,692 non-test lines** across 53 files.

- `features/notes-office/src/adapters/documents-migration.ts:1-6`
- `features/notes-office/src/adapters/documents.ts:1-42`
- `features/notes-office/src/adapters/file-import.ts:1-53`
- `features/notes-office/src/adapters/index.ts:1-11`
- `features/notes-office/src/adapters/notes-migration.ts:1-33`
- `features/notes-office/src/adapters/office.ts:1-169`
- `features/notes-office/src/adapters/sqlite.ts:1-62`
- `features/notes-office/src/adapters/stickies.ts:1-36`
- `features/notes-office/src/adapters/wiring.ts:1-23`
- `features/notes-office/src/adapters/word.ts:1-59`
- `features/notes-office/src/core/document-port.ts:1-31`
- `features/notes-office/src/core/index.ts:1-12`
- `features/notes-office/src/core/notes-i18n.ts:1-82`
- `features/notes-office/src/core/notes.ts:1-59`
- `features/notes-office/src/core/office-i18n.ts:1-38`
- `features/notes-office/src/core/office-import.ts:1-5`
- `features/notes-office/src/core/service.ts:1-75`
- `features/notes-office/src/core/session.ts:1-36`
- `features/notes-office/src/core/stickies-i18n.ts:1-43`
- `features/notes-office/src/core/stickies.ts:1-109`
- `features/notes-office/src/core/storage.ts:1-9`
- `features/notes-office/src/core/word-process.ts:1-9`
- `features/notes-office/src/react/Backlinks.tsx:1-16`
- `features/notes-office/src/react/NoteEditor.tsx:1-93`
- `features/notes-office/src/react/NoteLinks.tsx:1-50`
- `features/notes-office/src/react/NotesPage.tsx:1-78`
- `features/notes-office/src/react/OfficePage.tsx:1-144`
- `features/notes-office/src/react/QuickNoteDetails.tsx:1-51`
- `features/notes-office/src/react/TaskArtifactDraft.tsx:1-30`
- `features/notes-office/src/react/index.ts:1-13`
- `features/notes-office/src/react/live-editor.ts:1-12`
- `features/notes-office/src/react/notes.css:1-16`
- `features/notes-office/src/react/office.css:1-31`
- `features/notes-office/src/react/ports.ts:1-44`
- `features/notes-office/src/react/stickies/StickiesBoard.tsx:1-137`
- `features/notes-office/src/react/stickies/StickyEditor.tsx:1-85`
- `features/notes-office/src/react/stickies/StickySearch.tsx:1-23`
- `features/notes-office/src/react/stickies/StickyWindow.tsx:1-15`
- `features/notes-office/src/react/stickies/ports.ts:1-45`
- `features/notes-office/src/react/stickies/stickies.css:1-96`
- `features/notes-office/src/tools/catalog.ts:1-69`
- `features/notes-office/src/tools/document.ts:1-95`
- `features/notes-office/src/tools/edits.ts:1-80`
- `features/notes-office/src/tools/guidance.ts:1-1`
- `features/notes-office/src/tools/index.ts:1-8`
- `features/notes-office/src/tools/office-export.ts:1-35`
- `features/notes-office/src/tools/office.ts:1-128`
- `features/notes-office/src/tools/scope.ts:1-22`
- `features/notes-office/src/tools/search.ts:1-34`
- `features/notes-office/src/tools/stickies.ts:1-54`
- `packages/contracts/src/live-document.ts:1-35`
- `packages/contracts/src/notes.ts:1-56`
- `packages/contracts/src/office.ts:1-94`

#### 2. Public surface to keep

<details>
<summary>Source declaration inventory</summary>

**`features/notes-office/src/adapters/documents-migration.ts`**

```ts
// 1 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const documentLibrarySchemaV1 = `
  CREATE TABLE IF NOT EXISTS desktop_library_documents (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, format TEXT NOT NULL,
    body TEXT, bytes BLOB, CHECK ((body IS NULL) <> (bytes IS NULL))
  ) STRICT;
`
```

**`features/notes-office/src/adapters/documents.ts`**

```ts
// 13 · Keep · preserve behavior at the applicable shared boundary.
export function createDocuments({ db, newId, live = '1' }: { db: DatabaseSync; newId: () => string; live?: string }): Documents
```

- `createDocuments` has a return site at `features/notes-office/src/adapters/documents.ts:19` with `list`, `get`, `text`, `image`, `add`.

**`features/notes-office/src/adapters/file-import.ts`**

```ts
// 41 · Keep · preserve behavior at the applicable shared boundary.
export function bindDocumentImport({ pick, extractWord }: {
  pick: (extensions: string[]) => Promise<string | undefined>; extractWord: ReturnType<typeof bindWordReader>;
})
```

**`features/notes-office/src/adapters/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createSqliteNotesStorage } from './sqlite.js';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { notesSchemaV1 } from './notes-migration.js';

// 3 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { documentLibrarySchemaV1 } from './documents-migration.js';

// 4 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createDocuments } from './documents.js';

// 5 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { bindWordReader, validateDocx } from './word.js';

// 6 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { bindDocumentImport } from './file-import.js';

// 7 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { openNotesOffice } from './wiring.js';

// 8 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { bindOfficeCatalog, type OfficeBlock } from './office.js';

// 10 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createSqliteStickies } from './stickies.js';

// 11 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { migrateStickies } from './notes-migration.js';
```

**`features/notes-office/src/adapters/notes-migration.ts`**

```ts
// 1 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const notesSchemaV1 = `
  CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, tags TEXT NOT NULL CHECK(json_valid(tags)),
    revision INTEGER NOT NULL, updated_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS notes_links (
    note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('note', 'task', 'pdf', 'document')),
    target_id TEXT NOT NULL,
    PRIMARY KEY (note_id, kind, target_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS notes_links_target ON notes_links(kind, target_id);
  CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
    title, body, tags, content='notes', content_rowid='rowid', tokenize='unicode61'
  );
  CREATE TRIGGER IF NOT EXISTS notes_fts_insert AFTER INSERT ON notes BEGIN
    INSERT INTO notes_fts(rowid, title, body, tags) VALUES (new.rowid, new.title, new.body, new.tags);
  END;
  CREATE TRIGGER IF NOT EXISTS notes_fts_update AFTER UPDATE ON notes BEGIN
    INSERT INTO notes_fts(notes_fts, rowid, title, body, tags) VALUES ('delete', old.rowid, old.title, old.body, old.tags);
    INSERT INTO notes_fts(rowid, title, body, tags) VALUES (new.rowid, new.title, new.body, new.tags);
  END;
  CREATE TRIGGER IF NOT EXISTS notes_fts_delete AFTER DELETE ON notes BEGIN
    INSERT INTO notes_fts(notes_fts, rowid, title, body, tags) VALUES ('delete', old.rowid, old.title, old.body, old.tags);
  END;
`

// 29 · Keep · preserve behavior at the applicable shared boundary.
export function migrateStickies(db: Pick<import('node:sqlite').DatabaseSync, 'prepare' | 'exec'>)
```

**`features/notes-office/src/adapters/office.ts`**

```ts
// 19 · Keep · shared data or error contract used by the listed surface.
export type OfficeBlock = { key: string; component: OfficeKind; title: string; reference?: string };

// 125 · Keep · preserve behavior at the applicable shared boundary.
export function bindOfficeCatalog<S extends Sheet>(ports: Ports<S>)

// Local types referenced by the signatures above
type Sheet = { kind: 'Spreadsheet' };

type Ports<S extends Sheet> = {
  db: DatabaseSync; library: OfficeLibraryPort; notes: DesktopNotes;
  engine: { open(key: string, content: Content<S>, revision: number | null): unknown };
  changed: () => void;
  fromMarkdown: (markdown: string) => string;
  toMarkdown: (html: string) => string;
  emptySpreadsheet: () => S;
};
type Content<S extends Sheet> = { kind: 'Document'; html: string } | S;
```

- `bindOfficeCatalog` has a return site at `features/notes-office/src/adapters/office.ts:163` with `block`, `ensure`, `request`, `touch`, `createDocument`, `get`, `find`.

**`features/notes-office/src/adapters/sqlite.ts`**

```ts
// 44 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createSqliteNotesStorage({ db, transaction, live = () => '1' }: Ports): NoteStorage

// Local types referenced by the signatures above
type Ports = { live?: Visibility; db: Pick<SqliteClient, 'prepare'>; transaction: (input: { work: () => void }) => void };
type Visibility = (idColumn: string) => string;
```

- `createSqliteNotesStorage` has a return site at `features/notes-office/src/adapters/sqlite.ts:53` with `get`, `find`, `backlinks`, `...bindWrites({ db, transaction, live })`.

**`features/notes-office/src/adapters/stickies.ts`**

```ts
// 11 · Keep · preserve behavior at the applicable shared boundary.
export function createSqliteStickies({ db, live }: { db: Pick<SqliteClient, 'prepare'>; live: (column: string) => string })
```

- `createSqliteStickies` has a return site at `features/notes-office/src/adapters/stickies.ts:21` with `get`, `list`, `pinned`, `save`.

**`features/notes-office/src/adapters/wiring.ts`**

```ts
// 15 · Keep · preserve behavior at the applicable shared boundary.
export function openNotesOffice({ db, client, transaction, now, newId, liveNote, liveDocument, ...ports }: Ports): DesktopNotes

// Local types referenced by the signatures above
type Ports = Omit<NotesServicePorts, 'notes' | 'documents'> & {
  db: DatabaseSync; client: Pick<SqliteClient, 'prepare'>;
  transaction: (input: { work: () => void }) => void;
  now: () => number; newId: () => string; liveNote: (id: string) => string; liveDocument: string;
};
```

**`features/notes-office/src/adapters/word.ts`**

```ts
// 16 · Keep · preserve behavior at the applicable shared boundary.
export async function validateDocx({ bytes }: { bytes: Buffer })

// 30 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function bindWordReader({ process, worker }: { process: WordProcess; worker: string })
```

**`features/notes-office/src/core/document-port.ts`**

```ts
// 3 · Keep · shared data or error contract used by the listed surface.
export type ImportedDocument = { title: string; format: string } & ({ text: string } | { bytes: Uint8Array });

// 4 · Keep · shared data or error contract used by the listed surface.
export interface Documents {
  list(input: { query: string }): LibraryEntry[];
  get(input: { id: string }): LibraryEntry | undefined;
  text(input: { id: string }): { title: string; format: string; body: string };
  image(input: { id: string }): string;
  add(input: { document: ImportedDocument }): LibraryEntry;
}

// 11 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface NotesPdfPort {
  list(): { id: string; name: string; status: string }[];
  isShared(input: { id: string }): boolean;
}

// 16 · Keep · preserve behavior at the applicable shared boundary.
export function listLibrary({ documents, pdfs, notes, query }: {
  documents: Pick<Documents, 'list'>; pdfs: NotesPdfPort; notes: { find(input: { query: string }): { notes: Pick<Note, 'id' | 'title'>[] } }; query: string;
}): LibraryEntry[]

// 26 · Keep · preserve behavior at the applicable shared boundary.
export function documentPreview({ title, body, markdown }: { title: string; body: string; markdown: boolean }): NotesLibraryPreview

// 31 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const maxDocumentText = 480_000
```

- `documentPreview` has a return site at `features/notes-office/src/core/document-port.ts:28` with `title`, `markdown`, `text`, `truncated`.

**`features/notes-office/src/core/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createNotes, type Notes } from './notes.js';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type { NoteStorage } from './storage.js';

// 3 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createOfficeSession } from './session.js';

// 4 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createDesktopNotes, type DesktopNotes, type NotesServicePorts } from './service.js';

// 5 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { maxDocumentText, type Documents, type ImportedDocument, type NotesPdfPort } from './document-port.js';

// 6 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export { notesEs } from './notes-i18n.js';

// 7 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export { officeEs } from './office-i18n.js';

// 8 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { docsDropLabel, sheetsDropLabel, isDocument, isWorkbook } from './office-import.js';

// 9 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type { WordProcess } from './word-process.js';

// 11 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createStickies, type Stickies } from './stickies.js';

// 12 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export { stickiesEs } from './stickies-i18n.js';
```

**`features/notes-office/src/core/notes-i18n.ts`**

```ts
// 1 · Drop · retain DIFM wording and locale content in the host and feed shared views via translation.
export const notesEs = { … }
```

**`features/notes-office/src/core/notes.ts`**

```ts
// 13 · Keep · preserve behavior at the applicable shared boundary.
export function ftsTerms({ query }: { query: string })

// 17 · Keep · preserve behavior at the applicable shared boundary.
export function createNotes({ storage, now, newId }: Ports)

// 59 · Keep · shared data or error contract used by the listed surface.
export type Notes = ReturnType<typeof createNotes>;

// Local types referenced by the signatures above
type Ports = { storage: NoteStorage; now: () => number; newId: () => string };
```

- `createNotes` has a return site at `features/notes-office/src/core/notes.ts:23` with `get`, `find`, `backlinks`, `create`, `update`, `append`, `restore`, `remove`.

**`features/notes-office/src/core/office-i18n.ts`**

```ts
// 1 · Drop · retain DIFM wording and locale content in the host and feed shared views via translation.
export const officeEs = { … }
```

**`features/notes-office/src/core/office-import.ts`**

```ts
// 1 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const docsDropLabel = 'Drop DOCX, Markdown, text, PDF or image files'

// 2 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const sheetsDropLabel = 'Drop XLSX or CSV files'

// 4 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const isDocument = (file: File) => …

// 5 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const isWorkbook = (file: File) => …
```

**`features/notes-office/src/core/service.ts`**

```ts
// 6 · Rename · NotesHostPorts for shared usage with host-injected UI or storage; keep existing call contract during migration.
export type NotesServicePorts = {
  notes: Notes; documents: Documents; pdfs: NotesPdfPort; changed: () => void;
  tasks: {
    detail(input: { id: string }): unknown;
    list(input: Record<string, never>): { id: string; title: string }[];
  };
  moveToTrash(kind: 'note' | 'document' | 'library', id: string, actor: Actor): void;
  isLegacyDocument(id: string): boolean;
};

// 32 · Rename · createLibraryNotes for shared usage with host-injected UI or storage; keep existing call contract during migration.
export function createDesktopNotes({ notes, documents, pdfs, tasks, changed, moveToTrash, isLegacyDocument }: Ports)

// 75 · Rename · LibraryNotes for shared usage with host-injected UI or storage; keep existing call contract during migration.
export type DesktopNotes = ReturnType<typeof createDesktopNotes>;

// Local types referenced by the signatures above
type Actor = { actor: 'agent' | 'user' | 'system'; turn?: string; operationId?: string };

type Ports = NotesServicePorts;
```

- `createDesktopNotes` has a return site at `features/notes-office/src/core/service.ts:71` with `notes`, `documents`, `deleteDocument`, `library`, `mutate`, `create`, `preview`, `changed`, `links`.

**`features/notes-office/src/core/session.ts`**

```ts
// 18 · Keep · preserve behavior at the applicable shared boundary.
export function createOfficeSession(): OfficeSession<AbortSignal>
```

- `createOfficeSession` has a return site at `features/notes-office/src/core/session.ts:23` with `open`, `recordDraft`, `ownsDraft`.

**`features/notes-office/src/core/stickies-i18n.ts`**

```ts
// 1 · Drop · retain DIFM wording and locale content in the host and feed shared views via translation.
export const stickiesEs = { … } as const
```

**`features/notes-office/src/core/stickies.ts`**

```ts
// 82 · Keep · preserve behavior at the applicable shared boundary.
export function createStickies({ storage, transaction, notes, createTask, moveToTrash, changed, desktopAvailable }: {
  storage: Storage; transaction: (input: { work: () => void }) => void; notes: Notes; createTask: CreateTask;
  moveToTrash: (id: string, caller: Actor) => void; changed: () => void; desktopAvailable: boolean;
})

// 109 · Keep · shared data or error contract used by the listed surface.
export type Stickies = ReturnType<typeof createStickies>;

// Local types referenced by the signatures above
type Actor = { actor: 'agent' | 'user' | 'system'; turn?: string; operationId?: string };

type CreateTask = (input: {
  actor: 'agent' | 'user';
  input: { typeId: string; title: string; fields: { notes: string } };
  record: (input: { task: { id: string } }) => void;
}) => { id: string };

type Storage = {
  get(id: string): StickyNote | undefined;
  list(query?: string): StickyNote[];
  pinned(): StickyNote[];
  save(id: string, data: StickyMetadata | null): void;
};
```

- `createStickies` has a return site at `features/notes-office/src/core/stickies.ts:101` with `get`, `...bindEdits({ storage, get, patch, write, notes })`, `pin`, `toTodo`, `desktopAvailable`, `list`, `pinned`, `find`, `saveBounds`, `remove`.

**`features/notes-office/src/core/storage.ts`**

```ts
// 3 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type NoteStorage = {
  get(input: { id: string }): Note | undefined;
  find(input: { terms: string }): NoteSummary[];
  backlinks(input: NoteLink): NoteSummary[];
  save(input: { note: Note; previous?: number }): void;
  remove(input: { id: string; revision: number }): void;
};
```

**`features/notes-office/src/core/word-process.ts`**

```ts
// 7 · Keep · adapt this source contract through the host boundary described below.
export interface WordProcess {
  fork<Request = Uint8Array, Response = { text?: string; error?: string }>(file: string, args: string[], options: { env: Record<string, string>; stdio: 'ignore'; execArgv: string[]; serviceName: string }): WordChild<Request, Response>;
}

// Local types referenced by the signatures above
type WordChild<Request, Response> = {
  once(event: 'spawn' | 'exit', listener: () => void): unknown;
  once(event: 'message', listener: (result: Response) => void): unknown;
  postMessage(input: Request): void;
  kill(): unknown;
};
```

**`features/notes-office/src/react/Backlinks.tsx`**

```ts
// 5 · Keep · preserve behavior at the applicable shared boundary.
export function Backlinks({ bridge, link: { kind, id }, ui }: { bridge: NotesOperations; link: NoteLink; ui: NotesUi })
```

**`features/notes-office/src/react/NoteEditor.tsx`**

```ts
// 10 · Keep · adapt this source contract through the host boundary described below.
export type EditorProps = { bridge: NotesOperations; ui: NotesUi; note?: Note; initial?: NoteDraft; onSaved(input: Note, state: { dirty: boolean }): void; onRemoved(): void; onEdit?(): void };

// 68 · Keep · preserve behavior at the applicable shared boundary.
export function NoteEditor({ useDraft = useNoteDraft, ...props }: EditorProps & { useDraft?: typeof useNoteDraft })
```

**`features/notes-office/src/react/NoteLinks.tsx`**

```ts
// 11 · Keep · preserve behavior at the applicable shared boundary.
export function NoteLinks({ links, bridge, exclude, onChange, ui }: {
  links: NoteLink[]; bridge: NotesOperations; ui: NotesUi; exclude?: string; onChange(input: { links: NoteLink[] }): void;
})
```

**`features/notes-office/src/react/NotesPage.tsx`**

```ts
// 64 · Keep · preserve behavior at the applicable shared boundary.
export function NotesPage({ bridge, ui }: { bridge?: NotesOperations; ui: NotesUi })
```

**`features/notes-office/src/react/OfficePage.tsx`**

```ts
// 78 · Keep · preserve behavior at the applicable shared boundary.
export function OfficePage(props: { kind: OfficeKind; bridge: OfficeCatalogPort; hasLibrary: boolean; ui: OfficeUi })

// 82 · Keep · preserve behavior at the applicable shared boundary.
export function OfficeFileEditor({ id, libraryId, notes, onOpen, editor, ui }: {
  id: string; libraryId?: string; notes?: NotesOperations; onOpen: (id: string) => void;
  editor: OfficeDocumentsSlot<ReactNode>; ui: OfficeUi;
})
```

**`features/notes-office/src/react/QuickNoteDetails.tsx`**

```ts
// 8 · Keep · preserve behavior at the applicable shared boundary.
export function QuickNoteDetails({ id, notes, ui }: { id: string; notes?: NotesOperations; ui: NotesUi })
```

**`features/notes-office/src/react/TaskArtifactDraft.tsx`**

```ts
// 8 · Keep · preserve behavior at the applicable shared boundary.
export function TaskArtifactDraft({ artifact, bridge, close, ui }: { artifact: { id: string; content: string; kind: string }; bridge: NotesOperations; close(): void; ui: NotesUi })
```

**`features/notes-office/src/react/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { NoteEditor, type EditorProps } from './NoteEditor.js';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { Backlinks } from './Backlinks.js';

// 3 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { waitForLiveEditor } from './live-editor.js';

// 4 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type { NotesUi, OfficeUi, OfficeListInput, OfficeOpenInput } from './ports.js';

// 6 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const loadNotesPage = () => …

// 7 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const loadOfficePage = () => …

// 8 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const loadOfficeFile = () => …

// 9 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const loadTaskArtifactDraft = () => …

// 11 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { StickiesBoard } from './stickies/StickiesBoard.js';

// 12 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { StickySearch } from './stickies/StickySearch.js';

// 13 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { StickyWindow } from './stickies/StickyWindow.js';
```

**`features/notes-office/src/react/live-editor.ts`**

```ts
// 1 · Keep · preserve behavior at the applicable shared boundary.
export async function waitForLiveEditor<T>({
  read, isCurrent, expiresAt, signal,
}: {
  read: () => T | undefined; isCurrent: () => boolean; expiresAt: number; signal: AbortSignal;
})
```

**`features/notes-office/src/react/ports.ts`**

```ts
// 6 · Rename · NotesViewPorts for shared usage with host-injected UI or storage; keep existing call contract during migration.
export type NotesUi = {
  useT: typeof useT;
  useI18n: typeof useI18n;
  useNotesRead: <T>(input: { bridge: NotesOperations; read: () => Promise<T>; live?: boolean }) =>
    { value?: T; error?: string } | undefined;
  useImageSource: (input: { bridge: NotesOperations | undefined }) => EditorImageSource | undefined;
  useRecordId: (input: { route: string }) => string | undefined;
  mutateNote: NotesOperations['mutate'];
  editTaskDraft: NotesOperations['editTaskDraft'];
  notesError: (input: { error: unknown }) => string;
  copySource: (input: { source: SourceRef }) => Promise<{ copied: boolean; reference: string }>;
  linkHref: (link: NoteLink | SourceRef) => string;
  navigate: (href: string) => void;
  pageEntity: (entity: ContextEntity, selected?: boolean) => Record<string, string>;
  Glyph: (props: { name: string; size?: number }) => ReactNode;
  IconButton: ComponentType<Omit<ComponentPropsWithRef<'button'>, 'type'> & { icon: string; label: string }>;
  EmptyState: ComponentType<{ title: string; hint?: string; action?: ReactNode }>;
  PageHeading: ComponentType<{ title: string; actions?: ReactNode }>;
  PageDialog: ComponentType<{ title: string; close: () => void; children: ReactNode }>;
  WorkspaceConfirmation: ComponentType<{
    title: string; body: ReactNode; cancelLabel: string; confirmLabel: string; tone: 'danger'; pending: boolean;
    onCancel: () => void; onConfirm: () => Promise<void>;
  }>;
};

// 31 · Keep · shared data or error contract used by the listed surface.
export type OfficeMode = 'all' | 'recent' | 'trash';

// 32 · Keep · adapt this source contract through the host boundary described below.
export type OfficeDrop = { over: boolean; busy: boolean; error: string; status: string; handlers: DOMAttributes<HTMLElement> };

// 33 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type OfficeListInput = { bridge: OfficeCatalogPort; kind: OfficeKind; mode: OfficeMode; search: string; revision: number };

// 34 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type OfficeOpenInput = { id: string; libraryId?: string; onOpen: (id: string) => void };

// 35 · Rename · OfficeViewPorts for shared usage with host-injected UI or storage; keep existing call contract during migration.
export type OfficeUi = NotesUi & {
  agentControl: (handle: 'office-search' | 'office-rename-result' | 'office-name' | 'office-dialog-cancel', label: string) => Record<string, string>;
  pageTab: (tab: string) => Record<string, string>;
  describeError: (error: unknown, fallback: string) => string;
  runOffice: <T extends OfficeCommand>(command: T) => Promise<OfficeReply<T>>;
  useOfficeList: (input: OfficeListInput) => { items?: OfficeItem[]; error: string };
  useOpenOffice: (input: OfficeOpenInput) => { item?: OfficeItem; error?: string } | undefined;
  useOfficeDrop: (input: { kind: OfficeKind; changed: () => void }) => OfficeDrop;
  FileDropHint: ComponentType<{ label: string; over: boolean; busy: boolean }>;
};
```

**`features/notes-office/src/react/stickies/StickiesBoard.tsx`**

```ts
// 112 · Keep · preserve behavior at the applicable shared boundary.
export function StickiesBoard({ focusId, ui }: { focusId?: string; ui: StickyBoardUi })
```

**`features/notes-office/src/react/stickies/StickyEditor.tsx`**

```ts
// 69 · Keep · preserve behavior at the applicable shared boundary.
export function StickyEditor({ note, save, close, convert, ui, useDraft = useStickyDraft }: EditorProps & { useDraft?: typeof useStickyDraft })

// Local types referenced by the signatures above
type EditorProps = {
  ui: StickyEditorUi;
  note: StickyNote; save: (input: Edit) => Promise<StickyNote>;
  close?: () => Promise<unknown>; convert?: () => Promise<unknown>;
};
type Edit = { text: string; revision: number };
```

**`features/notes-office/src/react/stickies/StickySearch.tsx`**

```ts
// 7 · Keep · preserve behavior at the applicable shared boundary.
export function StickySearch({ query, ui, children }: { query: string; ui: StickySearchUi; children: (showEmpty: boolean) => ReactNode })
```

**`features/notes-office/src/react/stickies/StickyWindow.tsx`**

```ts
// 6 · Keep · preserve behavior at the applicable shared boundary.
export function StickyWindow({ bridge, ui }: { bridge: StickyWindowPort; ui: StickyEditorUi & StickyReadUi })
```

**`features/notes-office/src/react/stickies/ports.ts`**

```ts
// 18 · Keep · shared data or error contract used by the listed surface.
export type StickyEvents = { onChanged: (input: { listener: () => void }) => () => void };

// 19 · Keep · adapt this source contract through the host boundary described below.
export type StickyEditorUi = {
  useT: typeof useT;
  IconButton: ComponentType<ComponentPropsWithRef<'button'> & { label: string; icon: string }>;
  describeFailure: (error: unknown) => string;
  draftControl?: (control: 'text' | 'discard', note: StickyNote, label: string) => Record<string, string | boolean>;
};

// 25 · Keep · adapt this source contract through the host boundary described below.
export type StickyReadUi = {
  useNotesRead: <T>(input: { bridge?: StickyEvents; read: () => Promise<T> }) => { value?: T; error?: string } | undefined;
};

// 28 · Keep · adapt this source contract through the host boundary described below.
export type StickySearchUi = StickyReadUi & {
  useT: typeof useT;
  invoke: <K extends keyof StickyOperations>(id: K, input: StickyOperations[K][0]) => Promise<StickyOperations[K][1]>;
  events?: StickyEvents;
};

// 33 · Keep · adapt this source contract through the host boundary described below.
export type StickyBoardUi = StickyEditorUi & StickySearchUi & {
  navigate: (hash: string) => void;
  EmptyState: ComponentType<{ title: string; hint?: string }>;
  WorkspaceConfirmation: ComponentType<{ title: string; body: ReactNode; confirmLabel: string;
    onCancel: () => void; onConfirm: () => Promise<void> }>;
  useTaskAction: () => { run: (input: { work: () => Promise<void> }) => void; busy: boolean; error: string };
};

// 40 · Keep · adapt this source contract through the host boundary described below.
export type StickyWindowPort = {
  read: () => Promise<StickyNote>;
  save: (input: { text: string; revision: number }) => Promise<StickyNote>;
  unpin: () => Promise<unknown>;
  onChanged: (listener: () => void) => () => void;
};

// Local types referenced by the signatures above
type StickyOperations = {
  'stickies.list': [{ query?: string }, StickiesPage];
  'stickies.create': [z.input<typeof stickyCreateInput>, StickyNote];
  'stickies.update': [z.input<typeof stickyPatch>, StickyNote];
  'stickies.move': [z.input<typeof stickyMoveInput>, StickyNote];
  'stickies.pin': [z.input<typeof stickyWindowBounds>, StickyNote];
  'stickies.unpin': [z.input<typeof stickyId>, StickyNote];
  'stickies.delete': [z.input<typeof stickyId>, null];
  'stickies.to_todo': [z.input<typeof stickyId>, { id: string; noteId: string }];
  'task.open': [{ id: string }, { href: string }];
};
```

**`features/notes-office/src/tools/catalog.ts`**

```ts
// 67 · Keep · preserve behavior at the applicable shared boundary.
export function notesCatalog<C extends Caller>(ports: Ports<C>)

// Local types referenced by the signatures above
type Ports<C extends Caller> = {
  service: DesktopNotes;
  isSticky?: (id: string) => boolean;
  canReadLink: (link: NoteLink, caller: C) => boolean;
  importDocument: () => Promise<ImportedDocument | null>;
  reviewTrash: (name: string) => ApprovalPreview;
};
```

**`features/notes-office/src/tools/document.ts`**

```ts
// 30 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type DocumentReadTarget = z.output<typeof target>;

// 31 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type DocumentSaveInput = z.output<typeof saveInput>;

// 32 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type DocumentExportInput = z.output<typeof exportInput>;

// 33 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type DocumentImportInput = z.output<typeof importInput>;

// 48 · Keep · preserve behavior at the applicable shared boundary.
export function documentReadCommands<C extends Caller>({ chatRun, read, edit }: DocumentReads<C>)

// 62 · Keep · preserve behavior at the applicable shared boundary.
export function documentCatalog<C extends Caller>(ports: DocumentCommands<C>)

// Local types referenced by the signatures above
type DocumentReads<C extends Caller> = {
  chatRun: ChatRun<C>;
  read: (input: DocumentReadTarget, runId: string, signal: AbortSignal) => unknown;
  edit: (id: EditorDocumentCommand, description: string) => Command<C>;
};

type DocumentCommands<C extends Caller> = {
  importFiles(input: DocumentImportInput, caller: C): z.input<typeof jsonOutput> | Promise<z.input<typeof jsonOutput>>;
  saveChat(input: DocumentSaveInput, caller: C): Promise<z.output<typeof saveReply>>;
  saveLocal(input: z.output<typeof localSave>): Promise<{ kind: 'Document' }>;
  exportChat(input: DocumentExportInput, caller: C): Promise<z.output<typeof exportReply>>;
  exportLocal(input: z.output<typeof localExport>): Promise<z.output<typeof downloadReply>>;
};
type EditorDocumentCommand = 'doc.insert' | 'doc.replace_section' | 'doc.rewrite_selection' | 'doc.replace_text' | 'doc.format';
```

**`features/notes-office/src/tools/edits.ts`**

```ts
// 13 · Keep · preserve behavior at the applicable shared boundary.
export function noteEdits<C extends Caller>({ service, reviewTrash, isSticky }: Ports): Command<C>[]

// Local types referenced by the signatures above
type Ports = { service: DesktopNotes; isSticky?: (id: string) => boolean; reviewTrash: (name: string) => ApprovalPreview };
```

**`features/notes-office/src/tools/guidance.ts`**

```ts
// 1 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const embeddedGuidance = …
```

**`features/notes-office/src/tools/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { notesCatalog } from './catalog.js';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { buildNotesTools } from './search.js';

// 3 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export { embeddedGuidance } from './guidance.js';

// 4 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { officeCatalog, officeRendererCommand } from './office.js';

// 5 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { documentCatalog, documentReadCommands, type DocumentSaveInput, type DocumentExportInput, type DocumentImportInput } from './document.js';

// 7 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { stickyCommands } from './stickies.js';

// 8 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { officeExportAction } from './office-export.js';
```

**`features/notes-office/src/tools/office-export.ts`**

```ts
// 8 · Keep · preserve behavior at the applicable shared boundary.
export function officeExportAction<T>({
  read, check, save,
}: {
  read: (input: ExportInput) => Promise<{ file: T; pendingSuggestions: number; validateRevision: () => void }>;
  check: (input: ExportInput, conversationId: string) => void;
  save: (file: T, conversationId: string, validate: () => void) => Promise<object>;
})

// Local types referenced by the signatures above
type ExportInput = typeof editorExportInput._output;
```

- `officeExportAction` has a return site at `features/notes-office/src/tools/office-export.ts:15` with `id`, `description`, `input`, `risk`, `apply`.

**`features/notes-office/src/tools/office.ts`**

```ts
// 119 · Keep · preserve behavior at the applicable shared boundary.
export function officeCatalog<C extends Caller>(ports: RunPorts<C>)

// 123 · Keep · preserve behavior at the applicable shared boundary.
export function officeRendererCommand<C extends Caller>(apply: (command: OfficeCommand) => Promise<OfficeItem | OfficeItem[]>)

// Local types referenced by the signatures above
type RunPorts<C extends Caller> = {
  chatRun: ChatRun<C>;
  openOffice(route: string, runId: string): void;
  editors: {
    officeRequest(command: OfficeCommand): Promise<OfficeItem | OfficeItem[]>;
    createDocument(title: string, markdown: string, quickNote?: boolean): OfficeItem;
    officeItem(id: string): OfficeItem;
  };
  officeSession: OfficeSession<AbortSignal>;
  chatForRun(id: string): string | undefined;
  editorScope(runId: string): {
    activeOfficeId?: string;
    liveDocument?: NonNullable<Parameters<OfficeSession<AbortSignal>['open']>[0]['waitForDocument']>;
    activate(page: ReturnType<typeof officePanel>, id: string): void;
  } | undefined;
  undo(kind: OfficeKind): Command<C>;
};
```

**`features/notes-office/src/tools/scope.ts`**

```ts
// 4 · Keep · shared data or error contract used by the listed surface.
export type ChatRun<C extends Caller> = (caller: C) => { runId: string; signal: AbortSignal };

// 6 · Keep · preserve behavior at the applicable shared boundary.
export function scopedOfficeCommand<C extends Caller>(requireChat: ChatRun<C>)
```

**`features/notes-office/src/tools/search.ts`**

```ts
// 9 · Keep · preserve behavior at the applicable shared boundary.
export function buildNotesTools<C extends Caller>({ service, isSticky, requireChat }: { service: DesktopNotes; isSticky?: (id: string) => boolean; requireChat: (caller: C) => unknown })
```

**`features/notes-office/src/tools/stickies.ts`**

```ts
// 6 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export function stickyTrashPreview(note: { title: string })

// 10 · Keep · preserve behavior at the applicable shared boundary.
export function stickyCommands<C extends Caller>(stickies: Stickies)
```

- `stickyTrashPreview` has a return site at `features/notes-office/src/tools/stickies.ts:7` with `title`, `detail`, `confirmLabel`.

**`packages/contracts/src/live-document.ts`**

```ts
// 7 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const liveDocumentEvent = 'difm.live-document'

// 9 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const docSelection = z.strictObject({ from: z.number().int().nonnegative(), to: z.number().int().nonnegative(), text: z.string().max(40_000) })

// 13 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const maxDeckExportBytes = 64 * 1024 * 1024

// 17 · Drop · retain the combined wire shape in DIFM and extract individual operations.
export const liveDocumentCall = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('read'), token }),
  z.strictObject({ type: z.literal('reply'), token, snapshot: snapshot.nullable() }),
  z.strictObject({ type: z.literal('saved'), token, storedRevision: editorRevision }),
  z.strictObject({ type: z.literal('exported'), token, bytes: z.instanceof(Uint8Array)
    .refine((bytes) => bytes.byteLength > 0 && bytes.byteLength <= maxDeckExportBytes, 'The slide export exceeds its file size limit.') }),
  z.strictObject({ type: z.literal('failed'), token, error: z.string().max(1000) }),
  z.strictObject({ type: z.literal('page-reply'), token, result: z.unknown(), snapshot: pageContextSnapshot.optional() }),
])

// 26 · Drop · retain the combined wire shape in DIFM and extract individual operations.
export type LiveDocumentCall = z.infer<typeof liveDocumentCall>;

// 27 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type LiveDocumentSnapshot = z.infer<typeof snapshot>;

// 28 · Keep · shared data or error contract used by the listed surface.
export type LiveDocumentOperation = LiveEditorRead | ({ address: z.infer<typeof editorAddress> } & (
  { type: 'update'; revision: number; html: string }
  | { type: 'save'; revision?: number; storedRevision: number }
));

// 32 · Keep · adapt this source contract through the host boundary described below.
export type DeckRenderOperation<Deck, Format extends string> = { type: 'exportDeck'; deck: Deck; format: Format; slideId?: string };

// 33 · Keep · adapt this source contract through the host boundary described below.
export type LivePageOperation = { type: 'page-control'; capabilityId: string; input: Record<string, unknown> };

// 34 · Keep · adapt this source contract through the host boundary described below.
export type LiveWorkspaceOperation<Deck, Format extends string> = LiveDocumentOperation | DeckRenderOperation<Deck, Format> | LivePageOperation;

// 35 · Keep · shared data or error contract used by the listed surface.
export type TimedLiveDocumentOperation<Deck, Format extends string> = LiveWorkspaceOperation<Deck, Format> & { expiresAt: number };
```

**`packages/contracts/src/notes.ts`**

```ts
// 3 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const noteId = z.uuid()

// 4 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const noteLink = z.strictObject({ kind: z.enum(['note', 'task', 'pdf', 'document']), id: noteId })

// 5 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const noteBody = z.string().max(120_000)

// 6 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const noteDraft = z.strictObject({
  title: z.string().trim().min(1).max(160),
  body: noteBody,
  tags: z.array(z.string().trim().min(1).max(48)).max(30),
  links: z.array(noteLink).max(40),
})

// 12 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const noteQuery = z.strictObject({ query: z.string().trim().max(240) })

// 13 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const noteUpdate = noteDraft.extend({ id: noteId, revision: z.number().int().positive() })

// 14 · Keep · shared data or error contract used by the listed surface.
export type NoteDraft = z.infer<typeof noteDraft>;

// 15 · Keep · shared data or error contract used by the listed surface.
export type NoteLink = z.infer<typeof noteLink>;

// 16 · Keep · shared data or error contract used by the listed surface.
export type Note = NoteDraft & { id: string; revision: number; updatedAt: number };

// 17 · Keep · shared data or error contract used by the listed surface.
export type NoteSummary = Pick<Note, 'id' | 'title' | 'tags' | 'updatedAt' | 'revision'>;

// 18 · Keep · shared data or error contract used by the listed surface.
export type NotePage = { notes: NoteSummary[]; truncated: boolean };

// 20 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const documentSourceRef = noteLink.extend({ kind: z.enum(['pdf', 'document', 'note']) })

// 21 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const sourceRef = documentSourceRef.extend({ kind: z.enum(['pdf', 'document', 'note', 'library']) })

// 22 · Keep · shared data or error contract used by the listed surface.
export type SourceRef = z.infer<typeof sourceRef>;

// 23 · Keep · shared data or error contract used by the listed surface.
export type DocumentSourceRef = z.infer<typeof documentSourceRef>;

// 25 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const sourceReference = ({ kind, id }: SourceRef) => …

// 27 · Keep · shared data or error contract used by the listed surface.
export type LinkOption = NoteLink & { title: string };

// 28 · Keep · shared data or error contract used by the listed surface.
export type LibraryEntry = DocumentSourceRef & { title: string; image: boolean; format: string; shared?: boolean };

// 29 · Keep · shared data or error contract used by the listed surface.
export type NotesLibraryPreview = { title: string; text: string; truncated: boolean; markdown: boolean };

// 30 · Keep · adapt this source contract through the host boundary described below.
export const notesMutation = z.discriminatedUnion('operation', [
  noteDraft.extend({ operation: z.literal('create') }),
  noteUpdate.extend({ operation: z.literal('update') }),
  z.strictObject({ operation: z.literal('remove'), id: noteId, revision: z.number().int().positive() }),
])

// 35 · Keep · adapt this source contract through the host boundary described below.
export type NotesMutation = z.infer<typeof notesMutation>;

// 36 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export const editTaskDraftInput = z.strictObject({
  id: noteId, expected: z.string().max(16_000), content: z.string().trim().min(1).max(16_000),
})

// 40 · Keep · adapt this source contract through the host boundary described below.
export interface NotesOperations {
  search(input: { query: string }): Promise<NotePage>;
  get(input: { id: string }): Promise<Note>;
  mutate(input: NotesMutation): Promise<Note | null>;
  links(input: { query: string }): Promise<LinkOption[]>;
  backlinks(input: NoteLink): Promise<NoteSummary[]>;
  listLibrary(input: { query: string }): Promise<LibraryEntry[]>;
  image(input: { id: string }): Promise<string>;
  editTaskDraft(input: z.infer<typeof editTaskDraftInput>): Promise<void>;
  onChanged(input: { listener: () => void }): () => void;
}

// 53 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface OfficeNotesReader {
  get(input: { id: string }): Note;
  find(input: { query: string }): NotePage;
}
```

**`packages/contracts/src/office.ts`**

```ts
// 6 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const officeKind = z.enum(['Document', 'Spreadsheet'])

// 7 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const officeTitle = z.string().trim().min(1).max(120)

// 10 · Drop · retain the combined wire shape in DIFM and extract individual operations.
export const officeCommand = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('list'), kind: officeKind, search: z.string().trim().max(240).optional(), trash: z.boolean().optional() }),
  z.strictObject({ type: z.literal('create'), kind: officeKind, title: officeTitle, quickNote: z.boolean().optional() }),
  z.strictObject({ type: z.literal('library'), id }),
  z.strictObject({ type: z.literal('open'), id }),
  target.extend({ type: z.literal('rename'), title: officeTitle }),
  target.extend({ type: z.literal('duplicate') }),
  target.extend({ type: z.literal('trash'), trashed: z.boolean() }),
])

// 19 · Drop · retain the combined wire shape in DIFM and extract individual operations.
export type OfficeCommand = z.infer<typeof officeCommand>;

// 20 · Keep · shared data or error contract used by the listed surface.
export type OfficeKind = z.infer<typeof officeKind>;

// 21 · Keep · shared data or error contract used by the listed surface.
export type OfficeItem = {
  id: string; kind: OfficeKind; title: string; quickNote: boolean; revision: number; trashed: boolean;
  updated: number; opened: number; reference?: string; noteRevision?: number | null;
};

// 25 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type OfficeReply<T extends OfficeCommand> = T extends { type: 'list' } ? OfficeItem[] : OfficeItem;

// 27 · Drop · DIFM wire constant, routing rule or app-specific reference syntax; keep it in the host.
export const officePanel = (kind: OfficeKind): 'office-docs' | 'office-sheets' => …

// 28 · Drop · DIFM wire constant, routing rule or app-specific reference syntax; keep it in the host.
export const officeHref = ({ id, kind }: Pick<OfficeItem, 'id' | 'kind'>) => …

// 29 · Keep · preserve behavior at the applicable shared boundary.
export function officeFileKind(item: { name: string; mime: string }): OfficeKind | undefined

// 35 · Keep · adapt this source contract through the host boundary described below.
export interface OfficeDocumentsPort<Worksheet, Workbook> {
  emptyWorksheet(): Worksheet;
  openWorkbook(input: { id: string }): Promise<Workbook>;
  originalWorkbook(item: LibraryItem): Promise<Uint8Array | undefined>;
}

// 42 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type OfficeEditorInput<Content> = {
  item: OfficeItem;
  extra?: Content;
};

// 46 · Keep · adapt this source contract through the host boundary described below.
export type OfficeDocumentsSlot<Content> = (input: OfficeEditorInput<Content>) => Content;

// 47 · Keep · adapt this source contract through the host boundary described below.
export interface OfficeCatalogPort {
  list(command: Extract<OfficeCommand, { type: 'list' }>): Promise<OfficeItem[]>;
  onChanged(input: { listener: () => void }): () => void;
}

// 52 · Keep · shared data or error contract used by the listed surface.
export type LiveEditorRead = { address: z.infer<typeof editorAddress>; type: 'read'; waitForEditor?: true };

// 53 · Keep · shared data or error contract used by the listed surface.
export type DraftRevision = { revision: number; storedRevision: number; dirty: boolean };

// 54 · Keep · adapt this source contract through the host boundary described below.
export interface OfficeSession<Signal> {
  open(input: {
    navigate: () => void; activate: () => void; documentId?: string; signal: Signal;
    waitForDocument?: (input: LiveEditorRead, signal: Signal) => Promise<DraftRevision | undefined>;
  }): Promise<void>;
  recordDraft(run: object, address: z.infer<typeof editorAddress>, before: DraftRevision, after: DraftRevision): void;
  ownsDraft(run: object, address: z.infer<typeof editorAddress>, draft: DraftRevision): boolean;
}

// 63 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export function currentOfficeId(hash: string)

// 69 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export function legacyOfficeRoute(hash: string)

// 79 · Keep · adapt this source contract through the host boundary described below.
export interface OfficeLibraryPort {
  get(input: { id: string }): LibraryItem | undefined;
  list(input: { kinds: ('document' | 'other')[]; offset: number; limit: number }): { items: LibraryItem[]; more: boolean };
}

// 84 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export const officeTarget = editorAddress.partial().extend({ officeId: id.optional() })

// 86 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function parseOfficeTarget({ id, officeId, node }: z.output<typeof officeTarget>)

// 91 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const editorRevision = z.number().int().positive()

// 92 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const officeExportFile = z.strictObject({
  libraryId: z.uuid(), name: z.string(), reference: z.string(), path: z.string(),
})
```

- `parseOfficeTarget` has a return site at `packages/contracts/src/office.ts:89` with `id`, `node`, `explicitOffice`.

</details>

#### 3. What stays in DIFM

Use `NoteStorage`, `Documents`, `NotesPdfPort`, clock, ID, visibility and transaction callbacks for note operations. DIFM supplies the task and Library projections in `NotesServicePorts`, source link kinds and prefixes, note visibility, deletion and recovery, catalogs, prompt copy, sticky windows and task promotion. Adapt `NotesUi`, `OfficeUi`, `StickyEvents`, `StickyEditorUi`, `StickyReadUi`, `StickySearchUi`, `StickyBoardUi` and `StickyWindowPort` to that host. Inject file selection and `WordProcess` with host worker location and service name.

Keep catalog listing/subscription (`OfficeCatalogPort`), file access (`OfficeLibraryPort`), session ownership (`OfficeSession`), workbook data (`OfficeDocumentsPort`) and editor rendering (`OfficeDocumentsSlot`) distinct. The proposed `OfficeHost` composes these with conversion, editor lookup, live read/write, revision validation, review, export and change notifications. A1 supplies `officeWorkbookPort` and the renderer adapter `officeDocumentEditor`. DIFM supplies the actual embedded editor, drop labels, `office-docs` and `office-sheets` routes, legacy links, desktop events and registration. Keep the existing note, document, sticky and Office migrations readable. Slides belong to A1. Split the shared read, edit and export inputs out of `liveDocumentCall` and `officeCommand`. Keep the combined wire unions, dispatch tokens and caller scope checks with the host.

#### 4. Dependencies

Manifest sources `features/notes-office/package.json`, `packages/contracts/package.json`.

- Jini imports `@jini-ai/core`, `@jini-ai/core/contracts/storage`, `@jini-ai/ui`.
- Third-party/runtime `@ag-ui/core`, `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`, `react`, `yauzl`, `zod`. Native modules `node:crypto`, `node:fs/promises`, `node:path`, `node:sqlite`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/commands`
- `@difm/contracts`
- `@difm/editor`
- `@difm/editor/style.css`
- `packages/contracts/src/editor-address.ts`
- `packages/contracts/src/library-model.ts`
- `packages/contracts/src/page-context.ts`
- `packages/contracts/src/query-params.ts`

#### 5. Edge cases

**Notes.** Enforce UUIDs, 160-character trimmed titles, 120,000-character bodies, 30 tags of up to 48 characters, 40 links and 240-character queries. Lowercase and deduplicate tags, deduplicate links by kind and ID and reject self-links. Use at most 12 Unicode prefix terms joined by AND. Blank queries browse recent rows. Nonblank punctuation-only queries return nothing. Fetch 51 to report truncation after 50. Save notes and links transactionally, check linked note visibility, reject stale writes and deletes, and restore at a new revision. The tool layer guards undo and reviews Trash separately (`packages/contracts/src/notes.ts:3-18`, `features/notes-office/src/core/notes.ts:6-57`, `features/notes-office/src/adapters/sqlite.ts:14-53`, `features/notes-office/src/tools/edits.ts:13-80`).

**Stickies.** Preserve note identity and ordering when moving cards. Conversion requires a title from the first line. The task creation callback removes sticky metadata and retains the note, adding the task link only below the 40-link cap (`features/notes-office/src/core/stickies.ts:26-109`).

**Import.** Office drop classification accepts DOCX, Markdown, text, PDF, images and separately CSV/XLSX. The filesystem picker has its own allowlist including DOC, VTT and SRT. Serialize picker imports, return null on cancellation, close file handles, check 1 byte–8 MiB and reject changed read lengths, invalid UTF-8, NUL, blank text or more than 480,000 trimmed characters. Preview clips at 120,000. Check DOC OLE structure separately from DOCX’s 2,000-entry and 48 MiB expansion limits. The child gets empty environment, ignored stdio, 96 MiB old space and a 12-second timeout. It is killed on message or timeout. Early exit rejects (`features/notes-office/src/core/office-import.ts:1-5`, `features/notes-office/src/adapters/file-import.ts:7-53`, `features/notes-office/src/core/document-port.ts:26-31`, `features/notes-office/src/adapters/word.ts:5-59`).

**Office.** Backfill notes as quick notes and existing text documents as ordinary documents. Admit Library items lazily. A new quick note is opt-in and converts HTML to Markdown. Refuse opening trashed rows, check revisions for rename and Trash, and recheck after reading duplicate content (`features/notes-office/src/adapters/office.ts:21-32,63-169`). Navigate before waiting for the editor and activate only after the abort check. Poll every 25 ms while the route is current and the deadline and signal permit (`features/notes-office/src/core/session.ts:5-36`, `features/notes-office/src/react/live-editor.ts:1-12`).

**Two export paths.** The agent’s `office.export` requires chat scope, blocks pending suggestions and rechecks cancellation, access and revision on save. A user call returns the file directly (`features/notes-office/src/tools/office-export.ts:8-35`). For embedded document export, implicit save needs the same run object, editor ID and node, live and stored revisions, and an unbroken ownership chain from a clean draft. A pre-existing dirty draft from another run stays dirty. The Views code implements selection matching and export enforcement (`features/views-design/src/adapters/views/embedded-documents.ts:163-171`, `features/views-design/src/tools/views/embedded-tools.ts:124-134,270-300`).

#### 6. Existing tests

Move in-memory and SQLite notes persistence and session ownership contracts from `features/notes-office/src/testing/{contracts,memory,sqlite}.ts` with generic fixtures. Leave `development/tool-coverage/behavior-g.test.mjs:58,93,191,749` on DIFM for note edits/backlinks, undo, sticky promotion and reviewed Trash. Keep `development/evals/demo-cloud-run-2026-12-08/regressions/{demo-boundaries,workbook-selection}.mts` and the browser workbook fixture for DIFM glue; translate transferable live-revision and selection cases to Jini. Include the editor fake in `features/notes-office/src/testing/editor.ts` with the host fixtures before retiring the workspace. The testing barrel is `features/notes-office/src/testing/index.ts`.

`features/notes-office/src/testing/index.ts:1-4` re-exports the following helpers. Keep the editor double with the host while its draft contract depends on that bridge.

```ts
// features/notes-office/src/testing/memory.ts
export function createMemoryNoteStorage(): NoteStorage
// features/notes-office/src/testing/sqlite.ts
export function createSqliteNoteFixture()
// features/notes-office/src/testing/editor.ts
export function createOfficeEditorDouble(initial?: DraftRevision)
// features/notes-office/src/testing/contracts.ts
export function runNoteStorageContractTests(factory: () => { storage: NoteStorage; close?: () => void })
export async function runOfficeSessionContractTests(factory: () => OfficeSession<AbortSignal>)
```

#### 7. Deleted afterwards

Retire `features/notes-office/` after replacing it with Jini models, views and adapters and moving DIFM-only shell wiring into desktop composition. Re-export model types temporarily from `packages/contracts/src/{notes,office,live-document}.ts` as needed by compatibility callers. Keep route/IPC helpers there.

Import and re-export sites to update for moved symbols.

- `apps/desktop/scripts/demo/profile.ts:9`
- `apps/desktop/src/main/composition/bridges/library-reader.ts:3`
- `apps/desktop/src/main/composition/bridges/library-transcription.ts:6`
- `apps/desktop/src/main/composition/bridges/notes-office.ts:5,6,7,109`
- `apps/desktop/src/main/composition/bridges/notes-word.ts:2,3`
- `apps/desktop/src/main/composition/bridges/office-documents.ts:2`
- `apps/desktop/src/main/composition/bridges/tasks-sources.ts:4`
- `apps/desktop/src/main/composition/bridges/views-documents.ts:3,4`
- `apps/desktop/src/main/composition/bridges/views-editor-io.ts:15`
- `apps/desktop/src/main/composition/bridges/views-embedded-tools.ts:1`
- `apps/desktop/src/main/composition/slices/notes-office.ts:15`
- `apps/desktop/src/main/desktop-chat-main.ts:7`
- `apps/desktop/src/main/stickies/windows.ts:3`
- `apps/desktop/src/renderer/composition/notes-office.tsx:4,5`
- `apps/desktop/src/renderer/composition/office-drop.ts:1`
- `apps/desktop/src/renderer/composition/office-query.ts:3`
- `apps/desktop/src/renderer/composition/stickies.tsx:2`
- `apps/desktop/src/renderer/i18n/dictionaries.ts:8`
- `apps/desktop/src/renderer/live-document.ts:1`
- `apps/desktop/src/renderer/page-controls.ts:4`
- `apps/desktop/src/renderer/pages/stickies/stickies-i18n.ts:1`
- `apps/desktop/src/web-host/word-process.ts:4`
- `features/notes-office/src/testing/contracts.ts:3,4`
- `features/notes-office/src/testing/memory.ts:2`
- `features/notes-office/src/testing/sqlite.ts:3,4`
- `packages/contracts/src/action-items.ts:2`
- `packages/contracts/src/chat-ports.ts:12`
- `packages/contracts/src/embedded-editors.ts:3,26,27`
- `packages/contracts/src/index.ts:51,52,65`
- `packages/contracts/src/renderer-command.ts:8,9,10`
- `packages/contracts/src/stickies.ts:1`
- `packages/contracts/src/views.ts:1,94`

Also migrate or retarget these consumers and source checks.

- `apps/desktop/src/renderer/page-layout.test.ts:28`
- `development/evals/demo-cloud-run-2026-12-08/regressions/demo-boundaries.mts:4`

Check `features/views-design/src/tools/views/embedded-tools.ts:134,296` for embedded draft ownership.

#### 8. Size and risk

**L**. Preserve live drafts, note links and existing Office rows.

### A3 Rich-text editor

#### 1. Source

**1,846 non-test lines** across 13 files.

- `packages/editor/src/document.tsx:1-233`
- `packages/editor/src/editor.css:1-163`
- `packages/editor/src/editor.tsx:1-63`
- `packages/editor/src/images.tsx:1-56`
- `packages/editor/src/index.ts:1-6`
- `packages/editor/src/presentation-types.ts:1-1`
- `packages/editor/src/simple-controls.tsx:1-336`
- `packages/editor/src/tiptap-ui/icons.tsx:1-486`
- `packages/editor/src/tiptap-ui/toolbar.tsx:1-24`
- `packages/editor/src/tool-primitives.tsx:1-49`
- `packages/editor/src/toolbar.tsx:1-142`
- `packages/editor/src/word-extensions.ts:1-112`
- `packages/editor/src/word-tools.tsx:1-175`

#### 2. Public surface to keep

<details>
<summary>Source declaration inventory</summary>

**`packages/editor/src/document.tsx`**

```ts
// 31 · Keep · shared data or error contract used by the listed surface.
export type WordProcessorHandle = {
  read: () => { html: string; revision: number; selection: Selection | null };
  update: (revision: number, html: string) => boolean;
};

// 124 · Keep · preserve behavior at the applicable shared boundary.
export function WordProcessor({ html, label, readOnly, imageSource, Glyph, handle, allowLocalLink, onChange, onSelection }: Props)

// Local types referenced by the signatures above
type Selection = { from: number; to: number; text: string };

type Props = {
  html: string; readOnly?: boolean; label: string; imageSource?: EditorImageSource; Glyph: EditorIcon;
  handle?: Ref<WordProcessorHandle | null>;
  allowLocalLink?: (href: string) => boolean;
  onChange: (html: string) => void; onSelection: (selection: Selection | null) => void;
};
```

**`packages/editor/src/editor.tsx`**

```ts
// 11 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type RichTextEditorProps = {
  initialMarkdown: string;
  onChange(input: { markdown: string }): void;
  label?: string;
  imageSource?: EditorImageSource;
  translate?: EditorTranslate;
  icon?: EditorIcon;
};

// 20 · Keep · preserve behavior at the applicable shared boundary.
export function RichTextEditor({ initialMarkdown, onChange, label = 'Document content', imageSource, translate: t = english, icon: Icon }: RichTextEditorProps)
```

**`packages/editor/src/images.tsx`**

```ts
// 6 · Keep · shared data or error contract used by the listed surface.
export type EditorImage = { id: string; label: string };

// 7 · Keep · shared data or error contract used by the listed surface.
export type EditorImageSource = {
  images: readonly EditorImage[];
  resolve(input: { id: string }): Promise<string | undefined>;
};

// 12 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const EditorTranslation = createContext<EditorTranslate>((key) => key)

// 15 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const imageReference = ({ id }: { id: string }) => …

// 43 · Keep · preserve behavior at the applicable shared boundary.
export function libraryImage({ resolve, embedded = false }: { resolve: EditorImageSource['resolve']; embedded?: boolean })
```

**`packages/editor/src/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { RichTextEditor } from './editor.js';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type { RichTextEditorProps } from './editor.js';

// 3 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type { EditorImage, EditorImageSource } from './images.js';

// 4 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { WordProcessor, type WordProcessorHandle } from './document.js';

// 5 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type { EditorIcon, EditorTranslate } from './toolbar.js';

// 6 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { ToolMenu, MenuAction } from './simple-controls.js';
```

**`packages/editor/src/presentation-types.ts`**

```ts
// 1 · Keep · shared data or error contract used by the listed surface.
export type EditorTranslate = (key: string, vars?: Record<string, string | number>) => string;
```

**`packages/editor/src/simple-controls.tsx`**

```ts
// 15 · Keep · preserve behavior at the applicable shared boundary.
export { MenuAction, ToolButton, ToolMenu } from './tool-primitives.js';

// 219 · Keep · preserve behavior at the applicable shared boundary.
export function SimpleToolbar({ editor, images, upload, Glyph, extras }: {
  editor: Editor; images: readonly EditorImage[]; upload: () => void; Glyph: EditorIcon; extras: ReactNode;
})

// 326 · Keep · preserve behavior at the applicable shared boundary.
export function SimpleMenus({ editor }: { editor: Editor })
```

**`packages/editor/src/tiptap-ui/icons.tsx`**

```ts
// 4 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const Undo2Icon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => {
    return (
      <svg
        width="24"
        height="24"
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M9.70711 3.70711C10.0976 3.31658 10.0976 2.68342 9.70711 2.29289C9.31658 1.90237 8.68342 1.90237 8.29289 2.29289L3.29289 7.29289C2.90237 7.68342 2.90237 8.31658 3.29289 8.70711L8.29289 13.7071C8.68342 14.0976 9.31658 14.0976 9.70711 13.7071C10.0976 13.3166 10.0976 12.6834 9.70711 12.2929L6.41421 9H14.5C15.0909 9 15.6761 9.1164 16.2221 9.34254C16.768 9.56869 17.2641 9.90016 17.682 10.318C18.0998 10.7359 18.4313 11.232 18.6575 11.7779C18.8836 12.3239 19 12.9091 19 13.5C19 14.0909 18.8836 14.6761 18.6575 15.2221C18.4313 15.768 18.0998 16.2641 17.682 16.682C17.2641 17.0998 16.768 17.4313 16.2221 17.6575C15.6761 17.8836 15.0909 18 14.5 18H11C10.4477 18 10 18.4477 10 19C10 19.5523 10.4477 20 11 20H14.5C15.3536 20 16.1988 19.8319 16.9874 19.5052C17.7761 19.1786 18.4926 18.6998 19.0962 18.0962C19.6998 17.4926 20.1786 16.7761 20.5052 15.9874C20.8319 15.1988 21 14.3536 21 13.5C21 12.6464 20.8319 11.8012 20.5052 11.0126C20.1786 10.2239 19.6998 9.50739 19.0962 8.90381C18.4926 8.30022 17.7761 7.82144 16.9874 7.49478C16.1988 7.16813 15.3536 7 14.5 7H6.41421L9.70711 3.70711Z"
          fill="currentColor"
        />
      </svg>
    )
  }
)

// 29 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const Redo2Icon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => {
    return (
      <svg
        width="24"
        height="24"
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M15.7071 2.29289C15.3166 1.90237 14.6834 1.90237 14.2929 2.29289C13.9024 2.68342 13.9024 3.31658 14.2929 3.70711L17.5858 7H9.5C7.77609 7 6.12279 7.68482 4.90381 8.90381C3.68482 10.1228 3 11.7761 3 13.5C3 14.3536 3.16813 15.1988 3.49478 15.9874C3.82144 16.7761 4.30023 17.4926 4.90381 18.0962C6.12279 19.3152 7.77609 20 9.5 20H13C13.5523 20 14 19.5523 14 19C14 18.4477 13.5523 18 13 18H9.5C8.30653 18 7.16193 17.5259 6.31802 16.682C5.90016 16.2641 5.56869 15.768 5.34254 15.2221C5.1164 14.6761 5 14.0909 5 13.5C5 12.3065 5.47411 11.1619 6.31802 10.318C7.16193 9.47411 8.30653 9 9.5 9H17.5858L14.2929 12.2929C13.9024 12.6834 13.9024 13.3166 14.2929 13.7071C14.6834 14.0976 15.3166 14.0976 15.7071 13.7071L20.7071 8.70711C21.0976 8.31658 21.0976 7.68342 20.7071 7.29289L15.7071 2.29289Z"
          fill="currentColor"
        />
      </svg>
    )
  }
)

// 54 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const HeadingIcon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => {
    return (
      <svg
        width="24"
        height="24"
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          d="M6 3C6.55228 3 7 3.44772 7 4V11H17V4C17 3.44772 17.4477 3 18 3C18.5523 3 19 3.44772 19 4V20C19 20.5523 18.5523 21 18 21C17.4477 21 17 20.5523 17 20V13H7V20C7 20.5523 6.55228 21 6 21C5.44772 21 5 20.5523 5 20V4C5 3.44772 5.44772 3 6 3Z"
          fill="currentColor"
        />
      </svg>
    )
  }
)

// 77 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const ListIcon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => { … }
)

// 132 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const BoldIcon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => {
    return (
      <svg
        width="24"
        height="24"
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M6 2.5C5.17157 2.5 4.5 3.17157 4.5 4V20C4.5 20.8284 5.17157 21.5 6 21.5H15C16.4587 21.5 17.8576 20.9205 18.8891 19.8891C19.9205 18.8576 20.5 17.4587 20.5 16C20.5 14.5413 19.9205 13.1424 18.8891 12.1109C18.6781 11.9 18.4518 11.7079 18.2128 11.5359C19.041 10.5492 19.5 9.29829 19.5 8C19.5 6.54131 18.9205 5.14236 17.8891 4.11091C16.8576 3.07946 15.4587 2.5 14 2.5H6ZM14 10.5C14.663 10.5 15.2989 10.2366 15.7678 9.76777C16.2366 9.29893 16.5 8.66304 16.5 8C16.5 7.33696 16.2366 6.70107 15.7678 6.23223C15.2989 5.76339 14.663 5.5 14 5.5H7.5V10.5H14ZM7.5 18.5V13.5H15C15.663 13.5 16.2989 13.7634 16.7678 14.2322C17.2366 14.7011 17.5 15.337 17.5 16C17.5 16.663 17.2366 17.2989 16.7678 17.7678C16.2989 18.2366 15.663 18.5 15 18.5H7.5Z"
          fill="currentColor"
        />
      </svg>
    )
  }
)

// 157 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const ItalicIcon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => {
    return (
      <svg
        width="24"
        height="24"
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          d="M15.0222 3H19C19.5523 3 20 3.44772 20 4C20 4.55228 19.5523 5 19 5H15.693L10.443 19H14C14.5523 19 15 19.4477 15 20C15 20.5523 14.5523 21 14 21H9.02418C9.00802 21.0004 8.99181 21.0004 8.97557 21H5C4.44772 21 4 20.5523 4 20C4 19.4477 4.44772 19 5 19H8.30704L13.557 5H10C9.44772 5 9 4.55228 9 4C9 3.44772 9.44772 3 10 3H14.9782C14.9928 2.99968 15.0075 2.99967 15.0222 3Z"
          fill="currentColor"
        />
      </svg>
    )
  }
)

// 180 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const UnderlineIcon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => {
    return (
      <svg
        width="24"
        height="24"
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M7 4C7 3.44772 6.55228 3 6 3C5.44772 3 5 3.44772 5 4V10C5 11.8565 5.7375 13.637 7.05025 14.9497C8.36301 16.2625 10.1435 17 12 17C13.8565 17 15.637 16.2625 16.9497 14.9497C18.2625 13.637 19 11.8565 19 10V4C19 3.44772 18.5523 3 18 3C17.4477 3 17 3.44772 17 4V10C17 11.3261 16.4732 12.5979 15.5355 13.5355C14.5979 14.4732 13.3261 15 12 15C10.6739 15 9.40215 14.4732 8.46447 13.5355C7.52678 12.5979 7 11.3261 7 10V4ZM4 19C3.44772 19 3 19.4477 3 20C3 20.5523 3.44772 21 4 21H20C20.5523 21 21 20.5523 21 20C21 19.4477 20.5523 19 20 19H4Z"
          fill="currentColor"
        />
      </svg>
    )
  }
)

// 205 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const StrikeIcon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => {
    return (
      <svg
        width="24"
        height="24"
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          d="M9.00039 3H16.0001C16.5524 3 17.0001 3.44772 17.0001 4C17.0001 4.55229 16.5524 5 16.0001 5H9.00011C8.68006 4.99983 8.36412 5.07648 8.07983 5.22349C7.79555 5.37051 7.55069 5.5836 7.36585 5.84487C7.181 6.10614 7.06155 6.40796 7.01754 6.72497C6.97352 7.04198 7.00623 7.36492 7.11292 7.66667C7.29701 8.18737 7.02414 8.75872 6.50344 8.94281C5.98274 9.1269 5.4114 8.85403 5.2273 8.33333C5.01393 7.72984 4.94851 7.08396 5.03654 6.44994C5.12456 5.81592 5.36346 5.21229 5.73316 4.68974C6.10285 4.1672 6.59256 3.74101 7.16113 3.44698C7.72955 3.15303 8.36047 2.99975 9.00039 3Z"
          fill="currentColor"
        />
        <path
          d="M18 13H20C20.5523 13 21 12.5523 21 12C21 11.4477 20.5523 11 20 11H4C3.44772 11 3 11.4477 3 12C3 12.5523 3.44772 13 4 13H14C14.7956 13 15.5587 13.3161 16.1213 13.8787C16.6839 14.4413 17 15.2044 17 16C17 16.7956 16.6839 17.5587 16.1213 18.1213C15.5587 18.6839 14.7956 19 14 19H6C5.44772 19 5 19.4477 5 20C5 20.5523 5.44772 21 6 21H14C15.3261 21 16.5979 20.4732 17.5355 19.5355C18.4732 18.5979 19 17.3261 19 16C19 14.9119 18.6453 13.8604 18 13Z"
          fill="currentColor"
        />
      </svg>
    )
  }
)

// 232 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const Code2Icon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => {
    return (
      <svg
        width="24"
        height="24"
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          d="M15.4545 4.2983C15.6192 3.77115 15.3254 3.21028 14.7983 3.04554C14.2712 2.88081 13.7103 3.1746 13.5455 3.70175L8.54554 19.7017C8.38081 20.2289 8.6746 20.7898 9.20175 20.9545C9.72889 21.1192 10.2898 20.8254 10.4545 20.2983L15.4545 4.2983Z"
          fill="currentColor"
        />
        <path
          d="M6.70711 7.29289C7.09763 7.68342 7.09763 8.31658 6.70711 8.70711L3.41421 12L6.70711 15.2929C7.09763 15.6834 7.09763 16.3166 6.70711 16.7071C6.31658 17.0976 5.68342 17.0976 5.29289 16.7071L1.29289 12.7071C0.902369 12.3166 0.902369 11.6834 1.29289 11.2929L5.29289 7.29289C5.68342 6.90237 6.31658 6.90237 6.70711 7.29289Z"
          fill="currentColor"
        />
        <path
          d="M17.2929 7.29289C17.6834 6.90237 18.3166 6.90237 18.7071 7.29289L22.7071 11.2929C23.0976 11.6834 23.0976 12.3166 22.7071 12.7071L18.7071 16.7071C18.3166 17.0976 17.6834 17.0976 17.2929 16.7071C16.9024 16.3166 16.9024 15.6834 17.2929 15.2929L20.5858 12L17.2929 8.70711C16.9024 8.31658 16.9024 7.68342 17.2929 7.29289Z"
          fill="currentColor"
        />
      </svg>
    )
  }
)

// 263 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const AlignLeftIcon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => {
    return (
      <svg
        width="24"
        height="24"
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M2 6C2 5.44772 2.44772 5 3 5H21C21.5523 5 22 5.44772 22 6C22 6.55228 21.5523 7 21 7H3C2.44772 7 2 6.55228 2 6Z"
          fill="currentColor"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M2 12C2 11.4477 2.44772 11 3 11H15C15.5523 11 16 11.4477 16 12C16 12.5523 15.5523 13 15 13H3C2.44772 13 2 12.5523 2 12Z"
          fill="currentColor"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M2 18C2 17.4477 2.44772 17 3 17H17C17.5523 17 18 17.4477 18 18C18 18.5523 17.5523 19 17 19H3C2.44772 19 2 18.5523 2 18Z"
          fill="currentColor"
        />
      </svg>
    )
  }
)

// 300 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const AlignCenterIcon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => {
    return (
      <svg
        width="24"
        height="24"
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M2 6C2 5.44772 2.44772 5 3 5H21C21.5523 5 22 5.44772 22 6C22 6.55228 21.5523 7 21 7H3C2.44772 7 2 6.55228 2 6Z"
          fill="currentColor"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M6 12C6 11.4477 6.44772 11 7 11H17C17.5523 11 18 11.4477 18 12C18 12.5523 17.5523 13 17 13H7C6.44772 13 6 12.5523 6 12Z"
          fill="currentColor"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M4 18C4 17.4477 4.44772 17 5 17H19C19.5523 17 20 17.4477 20 18C20 18.5523 19.5523 19 19 19H5C4.44772 19 4 18.5523 4 18Z"
          fill="currentColor"
        />
      </svg>
    )
  }
)

// 337 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const AlignRightIcon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => {
    return (
      <svg
        width="24"
        height="24"
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M2 6C2 5.44772 2.44772 5 3 5H21C21.5523 5 22 5.44772 22 6C22 6.55228 21.5523 7 21 7H3C2.44772 7 2 6.55228 2 6Z"
          fill="currentColor"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M8 12C8 11.4477 8.44772 11 9 11H21C21.5523 11 22 11.4477 22 12C22 12.5523 21.5523 13 21 13H9C8.44772 13 8 12.5523 8 12Z"
          fill="currentColor"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M6 18C6 17.4477 6.44772 17 7 17H21C21.5523 17 22 17.4477 22 18C22 18.5523 21.5523 19 21 19H7C6.44772 19 6 18.5523 6 18Z"
          fill="currentColor"
        />
      </svg>
    )
  }
)

// 374 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const AlignJustifyIcon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => {
    return (
      <svg
        width="24"
        height="24"
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M2 6C2 5.44772 2.44772 5 3 5H21C21.5523 5 22 5.44772 22 6C22 6.55228 21.5523 7 21 7H3C2.44772 7 2 6.55228 2 6Z"
          fill="currentColor"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M2 12C2 11.4477 2.44772 11 3 11H21C21.5523 11 22 11.4477 22 12C22 12.5523 21.5523 13 21 13H3C2.44772 13 2 12.5523 2 12Z"
          fill="currentColor"
        />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M2 18C2 17.4477 2.44772 17 3 17H21C21.5523 17 22 17.4477 22 18C22 18.5523 21.5523 19 21 19H3C2.44772 19 2 18.5523 2 18Z"
          fill="currentColor"
        />
      </svg>
    )
  }
)

// 411 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const ImagePlusIcon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => { … }
)

// 436 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const LinkIcon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => { … }
)

// 463 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const ChevronDownIcon = React.memo(
  ({ className, ...props }: React.SVGProps<SVGSVGElement>) => {
    return (
      <svg
        width="24"
        height="24"
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
        {...props}
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M5.29289 8.29289C5.68342 7.90237 6.31658 7.90237 6.70711 8.29289L12 13.5858L17.2929 8.29289C17.6834 7.90237 18.3166 7.90237 18.7071 8.29289C19.0976 8.68342 19.0976 9.31658 18.7071 9.70711L12.7071 15.7071C12.3166 16.0976 11.6834 16.0976 11.2929 15.7071L5.29289 9.70711C4.90237 9.31658 4.90237 8.68342 5.29289 8.29289Z"
          fill="currentColor"
        />
      </svg>
    )
  }
)
```

**`packages/editor/src/tiptap-ui/toolbar.tsx`**

```ts
// 17 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const Toolbar = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement> & { variant?: 'floating' | 'fixed' }>(
  ({ variant = 'fixed', ...props }, ref) => <div ref={ref} role="toolbar" aria-label="Formatting" data-variant={variant}
    className="tiptap-toolbar" onKeyDown={navigate} {...props} />,
)

// 22 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const ToolbarGroup = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  (props, ref) => <div ref={ref} role="group" className="tiptap-toolbar-group" {...props} />,
)
```

**`packages/editor/src/tool-primitives.tsx`**

```ts
// 4 · Keep · preserve behavior at the applicable shared boundary.
export function ToolButton({ label, icon, onClick, pressed, disabled }: {
  label: string; icon: ReactNode; onClick: () => void; pressed?: boolean; disabled?: boolean;
})

// 11 · Keep · preserve behavior at the applicable shared boundary.
export function ToolMenu({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode })

// 47 · Keep · preserve behavior at the applicable shared boundary.
export function MenuAction({ name, run, active }: { name: string; run: () => void; active?: boolean })
```

**`packages/editor/src/toolbar.tsx`**

```ts
// 6 · Keep · preserve behavior at the applicable shared boundary.
export type { EditorTranslate } from './presentation-types.js';

// 7 · Keep · shared data or error contract used by the listed surface.
export type EditorIcon = (props: { name: string }) => ReactNode;

// 9 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const english: EditorTranslate

// 28 · Keep · preserve behavior at the applicable shared boundary.
export function safeLink({ href }: { href: string })

// 33 · Keep · preserve behavior at the applicable shared boundary.
export function FormatButton({ label, glyph, Icon, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string; glyph: string; Icon?: EditorIcon;
})

// 92 · Keep · preserve behavior at the applicable shared boundary.
export function FormattingToolbar({ editor, images, t, Icon }: { editor: Editor; images: readonly EditorImage[] } & Presentation)

// Local types referenced by the signatures above
type Presentation = { t: EditorTranslate; Icon?: EditorIcon };
```

**`packages/editor/src/word-extensions.ts`**

```ts
// 8 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export const ParagraphOptions = Extension.create({
  name: 'paragraphOptions',
  addGlobalAttributes: () => [{
    types: blockTypes, attributes: {
      align: { default: null, parseHTML: (el) => alignments.find((value) => value === el.style.textAlign) ?? null,
        renderHTML: ({ align }) => align ? { style: `text-align: ${align}` } : {} },
      spacing: { default: null, parseHTML: (el) => spacing.find((value) => value === el.style.lineHeight) ?? null,
        renderHTML: ({ spacing: value }) => value ? { style: `line-height: ${value}` } : {} },
      indent: { default: 0, parseHTML: (el) => Math.min(8, (Number.parseInt(el.style.marginInlineStart, 10) || 0) / 24),
        renderHTML: ({ indent }) => indent ? { style: `margin-inline-start: ${Number(indent) * 24}px` } : {} },
      paragraphStyle: { default: null, parseHTML: (el) => styles.find((value) => value === el.getAttribute('data-paragraph-style')) ?? null,
        renderHTML: ({ paragraphStyle }) => paragraphStyle ? { 'data-paragraph-style': paragraphStyle } : {} },
    },
  }],
  addKeyboardShortcuts() {
    return {
      'Mod-Shift-x': () => this.editor.chain().unsetAllMarks().clearNodes().run(),
      'Mod-Alt-0': () => this.editor.commands.setParagraph(),
      'Mod-Shift-Enter': () => this.editor.commands.insertContent({ type: 'pageBreak' }),
    };
  },
})

// 31 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const Subscript = Mark.create({
  name: 'subscript', excludes: 'superscript',
  parseHTML: () => [{ tag: 'sub' }], renderHTML: () => ['sub', 0],
  addKeyboardShortcuts() { return { 'Mod-,': () => this.editor.commands.toggleMark(this.name) }; },
})

// 36 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const Superscript = Mark.create({
  name: 'superscript', excludes: 'subscript',
  parseHTML: () => [{ tag: 'sup' }], renderHTML: () => ['sup', 0],
  addKeyboardShortcuts() { return { 'Mod-.': () => this.editor.commands.toggleMark(this.name) }; },
})

// 41 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const Highlight = Mark.create({
  name: 'highlight',
  addAttributes: () => ({ color: { default: '#fff09c', parseHTML: (el) => el.style.backgroundColor || '#fff09c',
    renderHTML: ({ color }) => ({ style: `background-color: ${color}` }) } }),
  parseHTML: () => [{ tag: 'mark' }], renderHTML: ({ HTMLAttributes }) => ['mark', HTMLAttributes, 0],
  addKeyboardShortcuts() { return { 'Mod-Shift-h': () => this.editor.commands.toggleMark(this.name) }; },
})

// 49 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const PageBreak = Node.create({
  name: 'pageBreak', group: 'block', atom: true,
  parseHTML: () => [{ tag: 'div[data-page-break]' }],
  renderHTML: () => ['div', { 'data-page-break': 'true', 'aria-label': 'Page break', contenteditable: 'false' }],
})

// 55 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const Columns = Node.create({
  name: 'columns', group: 'block', content: 'block+', defining: true,
  addAttributes: () => ({ count: { default: 2, parseHTML: (element) => element.getAttribute('data-columns') === '3' ? 3 : 2,
    renderHTML: ({ count }) => ({ 'data-columns': count }) } }),
  parseHTML: () => [{ tag: 'section[data-columns]' }],
  renderHTML: ({ HTMLAttributes }) => ['section', HTMLAttributes, 0],
})

// 63 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const PageRegion = Node.create({
  name: 'pageRegion', group: 'block', content: 'inline*', defining: true,
  addAttributes: () => ({ region: { default: 'header', parseHTML: (el) => el.getAttribute('data-page-region') === 'footer' ? 'footer' : 'header',
    renderHTML: ({ region }) => ({ 'data-page-region': region }) } }),
  parseHTML: () => [{ tag: 'div[data-page-region]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', HTMLAttributes, 0],
})

// 71 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pageSizes = ['letter', 'a4', 'legal'] as const

// 72 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pageMargins = ['normal', 'narrow', 'wide'] as const

// 73 · Keep · shared data or error contract used by the listed surface.
export type PageSetup = { size: typeof pageSizes[number]; margin: typeof pageMargins[number]; orientation: 'portrait' | 'landscape' };

// 74 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const defaultPage: PageSetup

// 76 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const PageProperties = Node.create({
  name: 'pageProperties', group: 'block', atom: true, selectable: false,
  addAttributes: () => ({
    size: { default: 'letter', parseHTML: (el) => pageSizes.find((value) => value === el.getAttribute('data-page-size')) ?? 'letter',
      renderHTML: ({ size }) => ({ 'data-page-size': size }) },
    margin: { default: 'normal', parseHTML: (el) => pageMargins.find((value) => value === el.getAttribute('data-page-margin')) ?? 'normal',
      renderHTML: ({ margin }) => ({ 'data-page-margin': margin }) },
    orientation: { default: 'portrait', parseHTML: (el) => el.getAttribute('data-orientation') === 'landscape' ? 'landscape' : 'portrait',
      renderHTML: ({ orientation }) => ({ 'data-orientation': orientation }) },
  }),
  parseHTML: () => [{ tag: 'div[data-page-size]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { hidden: true })],
})

// 90 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const Footnote = Node.create({
  name: 'footnote', inline: true, group: 'inline', atom: true,
  addAttributes: () => ({ text: { default: '', parseHTML: (el) => el.getAttribute('data-footnote'),
    renderHTML: ({ text }) => ({ 'data-footnote': text, title: text }) } }),
  parseHTML: () => [{ tag: 'sup[data-footnote]' }],
  renderHTML: ({ HTMLAttributes }) => ['sup', HTMLAttributes, '†'],
})

// 98 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const Contents = Node.create({
  name: 'tableOfContents', group: 'block', content: 'block+', defining: true,
  parseHTML: () => [{ tag: 'nav[data-document-contents]' }],
  renderHTML: () => ['nav', { 'data-document-contents': 'true', 'aria-label': 'Table of contents' }, 0],
})

// 104 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const Comment = Mark.create({
  name: 'documentComment', inclusive: false,
  addAttributes: () => ({
    text: { default: '', parseHTML: (el) => el.getAttribute('data-document-comment'),
      renderHTML: ({ text }) => ({ 'data-document-comment': text, title: text }) },
  }),
  parseHTML: () => [{ tag: 'span[data-document-comment]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0],
})
```

**`packages/editor/src/word-tools.tsx`**

```ts
// 10 · Keep · preserve behavior at the applicable shared boundary.
export function CharacterMenu({ editor, Glyph }: { editor: Editor; Glyph: EditorIcon })

// 46 · Keep · preserve behavior at the applicable shared boundary.
export function StructureMenu({ editor, Glyph }: { editor: Editor; Glyph: EditorIcon })

// 70 · Keep · preserve behavior at the applicable shared boundary.
export function CommentMenu({ editor, Glyph }: { editor: Editor; Glyph: EditorIcon })

// 137 · Keep · preserve behavior at the applicable shared boundary.
export function PageTools({ editor, Glyph, zoom, setZoom, spellcheck, setSpellcheck }: {
  editor: Editor; Glyph: EditorIcon; zoom: number; setZoom: (zoom: number) => void; spellcheck: boolean; setSpellcheck: (enabled: boolean) => void;
})

// 158 · Keep · preserve behavior at the applicable shared boundary.
export function PaintFormat({ editor, Glyph }: { editor: Editor; Glyph: EditorIcon })

// 171 · Keep · preserve behavior at the applicable shared boundary.
export function ToolbarOverflow({ children, Glyph }: { children: ReactNode; Glyph: EditorIcon })
```

</details>

#### 3. What stays in DIFM

Match `packages/editor/src/index.ts:1-6` on `/react`. Values are `RichTextEditor`, `WordProcessor`, `ToolMenu` and `MenuAction`. Types are `RichTextEditorProps`, `WordProcessorHandle`, `EditorImage`, `EditorImageSource`, `EditorIcon` and `EditorTranslate`. Keep internal Tiptap controls, extension objects and icons private. DIFM supplies image lookup, link permission, localized labels, icons, theme, registration and artifact writes. Preserve existing `library-image:` content via a reference codec. Coordinate product CSS class changes with DOM queries such as Alt+F10. Publish the editor CSS and vendored Tiptap UI license.

#### 4. Dependencies

Manifest sources `packages/editor/package.json`.

- Jini imports none in the scoped sources.
- Third-party/runtime `@tiptap/core`, `@tiptap/extension-image`, `@tiptap/extension-list`, `@tiptap/extension-table`, `@tiptap/markdown`, `@tiptap/pm`, `@tiptap/pm/history`, `@tiptap/pm/model`, `@tiptap/react`, `@tiptap/react/menus`, `@tiptap/starter-kit`, `react`, `react-dom`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Notes exchange Markdown. Returning from raw mode uses `emitUpdate: false` (`packages/editor/src/editor.tsx:29-55`). WordProcessor exchanges HTML. Its nullable imperative handle reads HTML, revision and a selection or null. Update returns false for an unavailable, destroyed, noneditable or stale editor. Equivalent content returns true without dispatch. Replacing only the changed middle blocks and closing history on both sides preserves undo boundaries. Track focused selection, remove the browser listener on cleanup, and retain Alt+F10 toolbar focus (`packages/editor/src/document.tsx:122-172,202-233`).

Accept PNG, JPEG, GIF or WebP uploads up to 2,000,000 bytes and avoid inserting after destruction. Keep asynchronous image lookup cancellation and broken-image display. Preserve the difference between reference images and explicitly enabled embedded images (`packages/editor/src/document.tsx:97-110`, `packages/editor/src/images.tsx:14-47`). Preserve the existing Word marks, page setup, tables, footnotes, contents and comments in round trips (`packages/editor/src/word-extensions.ts`, `packages/editor/src/word-tools.tsx`).

#### 6. Existing tests

There is no package-local test suite in the inspected tree. Keep the desktop Notes/Office behavior scenarios and transfer portable selection, serialized content and image lifecycle assertions when separating the editor. `features/notes-office/src/testing/editor.ts` is a host fake, leave it with desktop live-editor boundary tests. `evals/lib/research.test.mjs:13-26` mounts WordProcessor to check reopened research content and repeated links.

#### 7. Deleted afterwards

Retire `packages/editor/`, including its style-copy script and workspace manifest, once callers use `@jini-ai/documents/react` and the equivalent editor CSS subpath. Publish the existing stylesheet and `packages/editor/TIPTAP-UI-LICENSE` with the replacement.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/renderer/shared/notes.ts:4`
- `features/notes-office/src/react/NoteEditor.tsx:2,7`
- `features/notes-office/src/react/TaskArtifactDraft.tsx:2,5`
- `features/notes-office/src/react/ports.ts:3`
- `features/views-design/src/react/views/EmbeddedEditor.tsx:3,4`
- `features/views-design/src/react/views/EmbeddedSheet.tsx:6`
- `features/views-design/src/react/views/editor-ports.ts:2`

Also migrate or retarget these consumers and source checks.

- `development/scripts/lib/guard-workspaces.mjs:100`
- `evals/lib/research.test.mjs:22`

#### 8. Size and risk

**L**. Preserve the Tiptap schema and round trips.

### A4 PDF package

#### 1. Source

**1,923 non-test lines** across 21 files.

- `packages/pdf/src/adapters/browser.ts:1-80`
- `packages/pdf/src/adapters/node-document.ts:1-24`
- `packages/pdf/src/adapters/node.ts:1-58`
- `packages/pdf/src/adapters/page-layout.ts:1-142`
- `packages/pdf/src/adapters/pages.ts:1-21`
- `packages/pdf/src/adapters/pdf-lib-fields.ts:1-105`
- `packages/pdf/src/adapters/pdf-lib-load.ts:1-119`
- `packages/pdf/src/adapters/pdf-lib-signing.ts:1-232`
- `packages/pdf/src/adapters/pdf-lib-widgets.ts:1-56`
- `packages/pdf/src/adapters/pdf-lib.ts:1-245`
- `packages/pdf/src/adapters/pdfjs-text.ts:1-86`
- `packages/pdf/src/adapters/raster.ts:1-42`
- `packages/pdf/src/adapters/signing-geometry.ts:1-44`
- `packages/pdf/src/adapters/signing-text.ts:1-51`
- `packages/pdf/src/adapters/text-pdf.ts:1-35`
- `packages/pdf/src/adapters/worker.ts:1-1`
- `packages/pdf/src/form-labels.ts:1-82`
- `packages/pdf/src/form-types.ts:1-44`
- `packages/pdf/src/index.ts:1-202`
- `packages/pdf/src/signing-placement.ts:1-140`
- `packages/pdf/src/signing.ts:1-114`

#### 2. Public surface to keep

<details>
<summary>Source declaration inventory</summary>

**`packages/pdf/src/adapters/browser.ts`**

```ts
// 6 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type { PdfAssetRequest } from '../index.js';

// 78 · Keep · preserve behavior at the applicable shared boundary.
export function createBrowserPdf(ports: BrowserPorts): PdfViewerPort<HTMLCanvasElement>

// Local types referenced by the signatures above
interface BrowserPorts {
  createWorker: () => Worker;
  loadAsset: (input: PdfAssetRequest) => Promise<Uint8Array>;
}
```

- `createBrowserPdf` has a return site at `packages/pdf/src/adapters/browser.ts:79` with `open`.

**`packages/pdf/src/adapters/node-document.ts`**

```ts
// 6 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pdfAssetFolders = { cMapUrl: 'cmaps', standardFontDataUrl: 'standard_fonts', wasmUrl: 'wasm' } as const

// 8 · Keep · preserve behavior at the applicable shared boundary.
export function pdfAssetPath({ folder }: { folder: string })

// 12 · Keep · preserve behavior at the applicable shared boundary.
export async function loadNodePdf()
```

- `loadNodePdf` has a return site at `packages/pdf/src/adapters/node-document.ts:14` with `OPS`, `load`.

**`packages/pdf/src/adapters/node.ts`**

```ts
// 12 · Keep · preserve behavior at the applicable shared boundary.
export { openPdfRaster } from './raster.js';

// 14 · Keep · preserve behavior at the applicable shared boundary.
export async function readPdfViewerAsset({ kind, filename }: PdfAssetRequest): Promise<Uint8Array>

// 43 · Keep · preserve behavior at the applicable shared boundary.
export function createNodePdf({ loadFont = defaultFont }: { loadFont?: () => Promise<Uint8Array> } = {}): PdfApi

// 58 · Keep · preserve behavior at the applicable shared boundary.
export { createTextPdf } from './text-pdf.js';
```

**`packages/pdf/src/adapters/page-layout.ts`**

```ts
// 6 · Keep · shared data or error contract used by the listed surface.
export interface PdfPathOperators {
  readonly save: number; readonly restore: number; readonly transform: number;
  readonly constructPath: number; readonly endPath: number;
}

// 135 · Keep · preserve behavior at the applicable shared boundary.
export async function readPageLayout({ page, ops, forSigning }: { page: PDFPageProxy; ops?: PdfPathOperators; forSigning?: boolean }): Promise<PdfPageLayout>
```

- `readPageLayout` has a return site at `packages/pdf/src/adapters/page-layout.ts:139` with `page`, `height`, `text`, `lines`, `...forSigning && { placementText: runs.flatMap(printedBoxes) }`.

**`packages/pdf/src/adapters/pages.ts`**

```ts
// 3 · Keep · preserve behavior at the applicable shared boundary.
export function invalid({ message }: { message: string }): PdfFailure

// 7 · Keep · preserve behavior at the applicable shared boundary.
export function pageSelection({ pages, pageCount }: { pages: readonly number[]; pageCount: number }): PdfFailure | undefined

// 14 · Keep · preserve behavior at the applicable shared boundary.
export function validRange({ range, pageCount }: { range: PdfRange; pageCount: number })

// 19 · Keep · preserve behavior at the applicable shared boundary.
export function allPages({ pageCount }: { pageCount: number })
```

- `invalid` has a return site at `packages/pdf/src/adapters/pages.ts:4` with `kind`, `message`.

**`packages/pdf/src/adapters/pdf-lib-fields.ts`**

```ts
// 32 · Keep · preserve behavior at the applicable shared boundary.
export function describeField({ field }: { field: PDFField }): PdfField

// 62 · Keep · shared data or error contract used by the listed surface.
export type ChoiceWrite = { field: Choice; values: readonly string[] };

// 76 · Keep · preserve behavior at the applicable shared boundary.
export function writeChoiceExports({ field, values }: ChoiceWrite)

// 87 · Keep · preserve behavior at the applicable shared boundary.
export function setField({ field, value }: { field: PDFField; value: PdfValue }): ChoiceWrite | PdfFailure | void

// 100 · Keep · preserve behavior at the applicable shared boundary.
export function appearanceText({ field }: { field: PDFField }): string[]

// Local types referenced by the signatures above
type Choice = PDFDropdown | PDFOptionList;
```

- `describeField` has a return site at `packages/pdf/src/adapters/pdf-lib-fields.ts:40` with `...base`, `type`, `value`.

**`packages/pdf/src/adapters/pdf-lib-load.ts`**

```ts
// 28 · Keep · preserve behavior at the applicable shared boundary.
export async function loadPdf(input: PdfBytes): Promise<PdfResult<PDFDocument>>

// 40 · Keep · preserve behavior at the applicable shared boundary.
export function documentForm({ doc }: { doc: PDFDocument })

// 66 · Keep · preserve behavior at the applicable shared boundary.
export function protection({ doc }: { doc: PDFDocument })

// 78 · Keep · preserve behavior at the applicable shared boundary.
export function prepareEditableCopy({ doc, acroFormFallback }: { doc: PDFDocument; acroFormFallback: boolean })

// 97 · Keep · preserve behavior at the applicable shared boundary.
export async function inspectStructure(input: PdfBytes): Promise<PdfResult<PdfStructure>>
```

- `protection` has a return site at `packages/pdf/src/adapters/pdf-lib-load.ts:75` with `signed`, `xfa`, `acroFormFallback`.

**`packages/pdf/src/adapters/pdf-lib-signing.ts`**

```ts
// 39 · Keep · preserve behavior at the applicable shared boundary.
export function findSignatureWidgets(doc: PDFDocument): PdfSigningSuggestion[]

// 63 · Keep · preserve behavior at the applicable shared boundary.
export function removeBlankSignatureWidgets(doc: PDFDocument)

// 206 · Keep · preserve behavior at the applicable shared boundary.
export async function renderSignedCopy({ doc, input, fonts }: { doc: PDFDocument; input: PdfSignInput; fonts: Fonts })

// Local types referenced by the signatures above
type Fonts = {
  loadFont?: () => Promise<Uint8Array>;
  loadSignatureFont?: (font: PdfSignatureFont) => Promise<Uint8Array>;
};
```

**`packages/pdf/src/adapters/pdf-lib-widgets.ts`**

```ts
// 23 · Keep · preserve behavior at the applicable shared boundary.
export function inspectFormWidgets(doc: PDFDocument, form?: PDFForm)
```

- `inspectFormWidgets` has a return site at `packages/pdf/src/adapters/pdf-lib-widgets.ts:55` with `fields`, `pageSizes`.

**`packages/pdf/src/adapters/pdf-lib.ts`**

```ts
// 215 · Keep · preserve behavior at the applicable shared boundary.
export function createPdfLibEdits({ loadFont, loadSignatureFont }: {
  loadFont?: FontLoader; loadSignatureFont?: (font: PdfSignatureFont) => Promise<Uint8Array>;
}): PdfEditPort

// Local types referenced by the signatures above
type FontLoader = () => Promise<Uint8Array>;
```

- `createPdfLibEdits` has a return site at `packages/pdf/src/adapters/pdf-lib.ts:218` with `inspectStructure`, `signatureWidgets`, `signCopy`, `fillForm`, `merge`, `split`, `addImage`, `rotate`, `reorder`, `deletePages`.

**`packages/pdf/src/adapters/pdfjs-text.ts`**

```ts
// 11 · Keep · preserve behavior at the applicable shared boundary.
export function pdfJsFailure({ error }: { error: unknown }): PdfFailure

// 17 · Keep · preserve behavior at the applicable shared boundary.
export async function readPageText({ page }: { page: PDFPageProxy }): Promise<string>

// 64 · Keep · preserve behavior at the applicable shared boundary.
export function createPdfJsText({ load, imageOperators, pathOperators }: { load: Load; imageOperators: ReadonlySet<number>; pathOperators?: PdfPathOperators }): PdfTextPort

// Local types referenced by the signatures above
type Load = (input: PdfBytes) => PDFDocumentLoadingTask;
```

- `createPdfJsText` has a return site at `packages/pdf/src/adapters/pdfjs-text.ts:65` with `layout`, `signatureLines`, `profile`, `extractText`.

**`packages/pdf/src/adapters/raster.ts`**

```ts
// 8 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type PdfRasterOptions = { page: number; longEdge?: number; format?: 'jpeg' | 'png' };

// 28 · Keep · preserve behavior at the applicable shared boundary.
export async function openPdfRaster({ bytes }: { bytes: Uint8Array })
```

**`packages/pdf/src/adapters/signing-geometry.ts`**

```ts
// 5 · Keep · preserve behavior at the applicable shared boundary.
export function signingRect({ first, second }: { first: Point; second: Point }): PdfSigningRect | undefined

// 14 · Keep · preserve behavior at the applicable shared boundary.
export function pageGeometry(page: PDFPage)

// Local types referenced by the signatures above
type Point = [number, number];
```

- `pageGeometry` has a return site at `packages/pdf/src/adapters/signing-geometry.ts:42` with `angle`, `toPage`, `toScreen`, `width`, `height`.

**`packages/pdf/src/adapters/signing-text.ts`**

```ts
// 34 · Keep · preserve behavior at the applicable shared boundary.
export async function detectPageSignatures({ page, limit, ops }: { page: PDFPageProxy; limit: number; ops?: PdfPathOperators })
```

**`packages/pdf/src/adapters/text-pdf.ts`**

```ts
// 9 · Keep · preserve behavior at the applicable shared boundary.
export async function createTextPdf(text: string)
```

**`packages/pdf/src/form-labels.ts`**

```ts
// 73 · Keep · preserve behavior at the applicable shared boundary.
export function labelFormFields(fields: readonly PdfField[], pages: readonly PdfPageLayout[] = []): PdfField[]
```

**`packages/pdf/src/form-types.ts`**

```ts
// 3 · Keep · shared data or error contract used by the listed surface.
export type PdfValue = string | boolean | readonly string[] | null;

// 5 · Keep · shared data or error contract used by the listed surface.
export interface PdfFormWidget extends PdfSigningRect {
  readonly page: number;
  readonly label?: string;
  /** Exact export value for a radio widget, not its display label. */
  readonly option?: string;
  readonly optionLabel?: string;
}

// 13 · Keep · shared data or error contract used by the listed surface.
export interface PdfField {
  /** Canonical index used for a generic label when the PDF supplies none. */
  readonly labelSource?: 'document' | 'fallback';
  readonly alternateName?: string;
  readonly name: string;
  readonly label?: string;
  readonly widgets?: readonly PdfFormWidget[];
  readonly type: 'text' | 'checkbox' | 'radio' | 'dropdown' | 'list' | 'button' | 'signature' | 'unknown';
  readonly options: readonly string[];
  readonly optionLabels?: readonly string[];
  readonly value: PdfValue;
  readonly required: boolean;
  readonly readOnly: boolean;
  readonly multiple?: boolean;
  readonly maxLength?: number;
  readonly multiline?: boolean;
  readonly password?: boolean;
  readonly editable?: boolean;
}

// 34 · Keep · shared data or error contract used by the listed surface.
export interface PdfLayoutText { readonly text: string; readonly x: number; readonly y: number; readonly width: number; readonly height: number }

// 36 · Keep · shared data or error contract used by the listed surface.
export interface PdfLayoutLine { readonly source: 'underscore' | 'rule'; readonly x: number; readonly y: number; readonly width: number; readonly near?: string; readonly blank?: string }

// 37 · Keep · shared data or error contract used by the listed surface.
export interface PdfPageLayout {
  readonly page: number;
  readonly height?: number;
  readonly text: readonly PdfLayoutText[];
  readonly lines: readonly PdfLayoutLine[];
  /** Uncapped text boxes for placement. Underscore writing guides are excluded. */
  readonly placementText?: readonly PdfSigningRect[];
}
```

**`packages/pdf/src/index.ts`**

```ts
// 5 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export * from './signing.js';

// 6 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { avoidPrintedText } from './signing-placement.js';

// 7 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type * from './form-types.js';

// 9 · Keep · shared data or error contract used by the listed surface.
export type PdfUnsupportedReason =
  | 'encrypted' | 'signed' | 'xfa' | 'no-text-layer' | 'malformed' | 'unsupported-field' | 'unsupported-glyph';

// 12 · Keep · shared data or error contract used by the listed surface.
export type PdfFailure =
  | { readonly kind: 'unsupported'; readonly reason: PdfUnsupportedReason; readonly message: string }
  | { readonly kind: 'invalid-input' | 'error'; readonly message: string };

// 16 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type PdfResult<T> = { readonly kind: 'ok'; readonly value: T } | PdfFailure;

// 17 · Keep · shared data or error contract used by the listed surface.
export type PdfBytes = { readonly bytes: Uint8Array };

// 18 · Keep · shared data or error contract used by the listed surface.
export interface PdfStructure {
  readonly pageCount: number | null;
  readonly pageSizes?: readonly { width: number; height: number }[];
  readonly metadata: {
    readonly title?: string;
    readonly author?: string;
    readonly subject?: string;
    readonly keywords?: string;
    readonly creator?: string;
    readonly producer?: string;
    readonly createdAt?: string;
    readonly modifiedAt?: string;
  };
  readonly fields: readonly PdfField[];
  readonly encrypted: boolean;
  /** Presence of an applied signature, without validation of its trust or integrity. */
  readonly signed: boolean | null;
  readonly xfa: boolean | null;
  readonly acroFormFallback?: boolean;
}

// 39 · Keep · shared data or error contract used by the listed surface.
export interface PdfInspection extends PdfStructure {
  /** An image was found and the document had no extractable text. Null when unreadable. */
  readonly scanned: boolean | null;
  readonly hasTextLayer: boolean | null;
}

// 46 · Keep · shared data or error contract used by the listed surface.
export interface PdfRange { readonly start: number; readonly end: number }

// 47 · Keep · shared data or error contract used by the listed surface.
export interface PdfPageText { readonly page: number; readonly text: string }

// 48 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfTextInput extends PdfBytes { readonly pages?: readonly number[] }

// 49 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfLayoutInput extends PdfTextInput { readonly includeRules?: boolean; readonly forSigning?: boolean }

// 50 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfFillInput extends PdfBytes {
  readonly values: Readonly<Record<string, PdfValue>>;
  readonly flatten?: boolean;
}

// 54 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfMergeInput { readonly files: readonly PdfBytes[] }

// 55 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfSplitInput extends PdfBytes { readonly ranges: readonly PdfRange[] }

// 56 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfPageInput extends PdfBytes { readonly pages: readonly number[] }

// 57 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfRotateInput extends PdfPageInput { readonly degrees: 90 | 180 | 270 | -90 | -180 | -270 }

// 58 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfImageInput extends PdfBytes {
  readonly image: Uint8Array;
  readonly format: 'png' | 'jpeg';
  readonly page: number;
  /** Coordinates in PDF points from the unrotated page's lower-left origin. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

// 69 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfEditPort {
  inspectStructure(input: PdfBytes): Promise<PdfResult<PdfStructure>>;
  fillForm(input: PdfFillInput): Promise<PdfResult<Uint8Array>>;
  merge(input: PdfMergeInput): Promise<PdfResult<Uint8Array>>;
  split(input: PdfSplitInput): Promise<PdfResult<Uint8Array[]>>;
  signatureWidgets?(input: PdfBytes): Promise<PdfResult<PdfSigningSuggestion[]>>;
  signCopy?(input: PdfSignInput): Promise<PdfResult<Uint8Array>>;
  addImage(input: PdfImageInput): Promise<PdfResult<Uint8Array>>;
  rotate(input: PdfRotateInput): Promise<PdfResult<Uint8Array>>;
  reorder(input: PdfPageInput): Promise<PdfResult<Uint8Array>>;
  deletePages(input: PdfPageInput): Promise<PdfResult<Uint8Array>>;
}

// 82 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfTextPort {
  layout?(input: PdfLayoutInput): Promise<PdfResult<PdfPageLayout[]>>;
  signatureLines?(input: PdfBytes): Promise<PdfResult<PdfSigningSuggestion[]>>;
  profile(input: PdfBytes): Promise<PdfResult<{ hasTextLayer: boolean; scanned: boolean }>>;
  extractText(input: PdfTextInput): Promise<PdfResult<PdfPageText[]>>;
}

// 89 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfApi extends Omit<PdfEditPort, 'inspectStructure' | 'signCopy' | 'signatureWidgets'> {
  detectSignFields(input: PdfBytes): Promise<PdfResult<PdfSigningSuggestion[]>>;
  signCopy(input: PdfSignInput): Promise<PdfResult<Uint8Array>>;
  inspect(input: PdfBytes): Promise<PdfResult<PdfInspection>>;
  extractText(input: PdfTextInput): Promise<PdfResult<PdfPageText[]>>;
  layout(input: PdfLayoutInput): Promise<PdfResult<PdfPageLayout[]>>;
}

// 97 · Keep · shared data or error contract used by the listed surface.
export interface PdfViewDocument<Surface> {
  readonly pageCount: number;
  text(input: { page: number }): Promise<PdfResult<PdfPageText>>;
  render(input: { page: number; surface: Surface; maxWidth: number; signal?: AbortSignal; interactiveForms?: boolean }): Promise<PdfResult<void>>;
  close(): Promise<void>;
}

// 104 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfViewerPort<Surface> {
  open(input: PdfBytes): Promise<PdfResult<PdfViewDocument<Surface>>>;
}

// 108 · Keep · preserve behavior at the applicable shared boundary.
export function createPdf({ edits, text }: { edits: PdfEditPort; text: PdfTextPort }): PdfApi

// 195 · Keep · preserve behavior at the applicable shared boundary.
export function unsupported({ reason }: { reason: PdfUnsupportedReason }): PdfFailure

// 199 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfAssetRequest {
  readonly kind: 'cMapUrl' | 'standardFontDataUrl' | 'wasmUrl';
  readonly filename: string;
}
```

- `createPdf` has a return site at `packages/pdf/src/index.ts:109` with `detectSignFields`, `signCopy`, `inspect`, `extractText`, `layout`, `fillForm`, `merge`, `split`, `addImage`, `rotate`, `reorder`, `deletePages`.
- `unsupported` has a return site at `packages/pdf/src/index.ts:196` with `kind`, `reason`, `message`.

**`packages/pdf/src/signing-placement.ts`**

```ts
// 125 · Keep · preserve behavior at the applicable shared boundary.
export function avoidPrintedText(placement: Placement): PdfSigningRect | undefined

// Local types referenced by the signatures above
type Placement = {
  rect: PdfSigningRect; kind: PdfSigningKind; page: PdfPageLayout; anchor?: PdfSigningRect;
  rightEdge?: number; onBlank?: boolean; occupied?: readonly PdfSigningRect[];
};
```

**`packages/pdf/src/signing.ts`**

```ts
// 1 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pdfSigningKinds = ['signature', 'initials', 'date', 'name', 'text', 'checkbox', 'email'] as const

// 2 · Keep · shared data or error contract used by the listed surface.
export type PdfSigningKind = typeof pdfSigningKinds[number];

// 3 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pdfSigningLabels: Record<PdfSigningKind, string>

// 7 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pdfSigningDateFormats = ['YYYY-MM-DD', 'MM/DD/YYYY', 'DD/MM/YYYY'] as const

// 8 · Keep · shared data or error contract used by the listed surface.
export type PdfSigningDateFormat = typeof pdfSigningDateFormats[number];

// 13 · Keep · shared data or error contract used by the listed surface.
export class InvalidPdfSigningDate extends Error {
  constructor()
}

// 58 · Keep · preserve behavior at the applicable shared boundary.
export function formatPdfSigningDate(input: string, format?: PdfSigningDateFormat, locale?: string)

// 70 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pdfSignatureFonts = ['Great Vibes', 'Allura', 'Sacramento'] as const

// 71 · Keep · shared data or error contract used by the listed surface.
export type PdfSignatureFont = typeof pdfSignatureFonts[number];

// 74 · Keep · shared data or error contract used by the listed surface.
export interface PdfSigningRect { x: number; y: number; width: number; height: number }

// 75 · Keep · shared data or error contract used by the listed surface.
export interface PdfSigningPosition extends PdfSigningRect { page: number }

// 76 · Keep · shared data or error contract used by the listed surface.
export interface PdfSigningSuggestion extends PdfSigningPosition {
  source: 'widget' | 'text';
  kind: 'signature' | 'date';
  label: string;
}

// 81 · Keep · shared data or error contract used by the listed surface.
export type PdfSignatureImage = { kind: 'image'; png: string };

// 82 · Keep · shared data or error contract used by the listed surface.
export type PdfSignatureAppearance =
  | { kind: 'type'; name: string; initials: string; font: PdfSignatureFont }
  | { kind: 'draw' | 'upload'; name: string; signature: PdfSignatureImage; initials: PdfSignatureImage };

// 86 · Keep · shared data or error contract used by the listed surface.
export type PdfSigningValue =
  | { kind: 'mark'; appearanceId: string; at: string }
  | { kind: 'text'; text: string; at: string }
  | { kind: 'checkbox'; checked: boolean; at: string };

// 91 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfSigningFieldInput extends PdfSigningPosition {
  kind: PdfSigningKind;
  label?: string;
  dateFormat?: PdfSigningDateFormat;
  signer: string;
  required: boolean;
  blank?: { id: string; fontSize: number };
}

// 99 · Keep · shared data or error contract used by the listed surface.
export interface PdfSigningField extends PdfSigningFieldInput {
  id: string;
  value?: PdfSigningValue;
}

// 103 · Keep · shared data or error contract used by the listed surface.
export interface PdfSigningCertificate {
  id: string;
  finalizedAt: string;
  sourceHash: string;
}

// 108 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface PdfSignInput {
  bytes: Uint8Array;
  fields: readonly PdfSigningField[];
  appearances: Readonly<Record<string, PdfSignatureAppearance>>;
  certificate: PdfSigningCertificate;
  includeCertificate?: boolean;
}
```

</details>

#### 3. What stays in DIFM

Keep `PdfEditPort`, `PdfTextPort`, `PdfApi`, `PdfViewerPort<Surface>`, `PdfViewDocument<Surface>` and `PdfAssetRequest` on `/pdf`. The browser factory takes the local `BrowserPorts` contract. The Node entry exports `createNodePdf`, `readPdfViewerAsset`, `openPdfRaster` and `createTextPdf`. The worker is a side-effect entry, with no callable export. A1 supplies the reusable viewer and signing UI. DIFM supplies worker construction, asset transport, Library policy, signature approval, downloads, IPC and localized failure messages.

#### 4. Dependencies

Manifest sources `packages/pdf/package.json`.

- Jini imports none in the scoped sources.
- Third-party/runtime `@napi-rs/canvas`, `@pdf-lib/fontkit`, `dejavu-fonts-ttf`, `pdf-lib`, `pdfjs-dist`, `pdfjs-dist/build/pdf.worker.min.mjs`, `pdfjs-dist/legacy/build/pdf.mjs`. Native modules `node:fs/promises`, `node:module`, `node:path`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

Keep the PDF.js `cmaps`, `standard_fonts` and `wasm` directories resolvable from `pdfjs-dist/package.json` (`packages/pdf/src/adapters/node-document.ts:5-9`). The default text font resolves through the DejaVu package. The three signature fonts load relative to the Node module (`packages/pdf/src/adapters/node.ts:21-23,35-41`).

#### 5. Edge cases

Preserve `ok`, `unsupported`, `invalid-input` and `error`. Inspection can succeed on an encrypted PDF with unknown page count and null scan/text flags. XFA without an AcroForm fallback also skips text profiling. Extraction blocks encryption and unsupported XFA. Layout checks encryption and handles a missing layout port. Editing refuses signed and unsupported protected inputs. Missing signing support returns `unsupported-field` (`packages/pdf/src/index.ts:9-17,108-147`, `packages/pdf/src/adapters/pdf-lib-load.ts:28-36,97-119`, `packages/pdf/src/adapters/pdf-lib.ts:15-30`).

Use unique, in-range page selections, a full permutation for reorder, quarter turns for rotation and at least one remaining page after deletion. Keep typed failures for unknown, read-only, invalid or unsupported form fields and insufficient glyph coverage. Preserve widget rotation and normalized geometry. Signature detection needs usable layout to place widgets, avoids overlap when adding lines and sorts by page, y and x. Signing checks marks, required fields and page bounds (`packages/pdf/src/adapters/pages.ts`, `packages/pdf/src/adapters/pdf-lib.ts:45-241`, `packages/pdf/src/adapters/pdf-lib-fields.ts:44-97`, `packages/pdf/src/index.ts:150-183`, `packages/pdf/src/adapters/pdf-lib-signing.ts:198-209`).

The browser returns a worker-unavailable result when worker creation fails. It caps PDF.js image size at 32,000,000 pixels, copies input bytes, delegates asset fetching, disables worker rendering and XFA, and tears down the PDF.js task, worker and port on close or load failure. Node restricts asset kind and filename, loads signature fonts separately and caches text-engine initialization including failure. Preserve raster close ownership and text task cleanup (`packages/pdf/src/adapters/browser.ts:49-80`, `packages/pdf/src/adapters/node.ts:12-58`, `packages/pdf/src/adapters/raster.ts:24-40`, `packages/pdf/src/adapters/pdfjs-text.ts:13-40`).

#### 6. Existing tests

Move `packages/pdf/fixtures/pdf.test.mjs` and its fixture assets/generator. It exercises plain, scanned, rotated, signed, encrypted, XFA, Unicode, malformed and large PDFs, structure/forms, fills and edit operations that produce fresh bytes, text/multi-page ordering, typed failures and visible glyph rendering across signature fonts. Feature-level field/viewer/signing tests move with A1 and desktop signing policy tests stay.

- `features/documents/src/testing/PdfFields.test.tsx` covers AcroForm controls and the grouped field list prefer tooltips, page text and readable fallback names (L105) and AcroForm controls keep technical keys out of fallback labels (L134) and viewer edits and AI fill use the same draft command and reopen with all values on their pages (L171) and inspect and split explain why an inaccessible PDF cannot be used without disclosing the file (L212).
- `features/documents/src/testing/PdfSigningPage.test.tsx` covers the signing handles capture different drags, hold the preview through persistence and send the current revision (L42).
- `features/documents/src/testing/PdfViewer.test.tsx` covers Escape in Find closes it and returns focus before Escape collapses the viewer sheet (L10).
- `features/documents/src/tools/pdf/signing-autofill.test.ts` covers fill_fields reviews normalized values once, writes nothing before approval, and undoes the whole draft revision (L89) and fill_fields decline makes no change (L106) and fill_fields rejects invalid dates before showing approval or changing any fields (L115) and fill_fields rejects a revision conflict while waiting and refuses a completed field (L131).

#### 7. Deleted afterwards

Retire `packages/pdf/` once equivalent core, `/pdf/node`, `/pdf/browser` and `/pdf/worker` exports plus licensed signature font assets are packaged in Jini. Swap the dynamic worker and packaged font/asset paths along with the imports below.

Import and re-export sites to update for moved symbols.

- `apps/desktop/scripts/demo/profile.ts:12`
- `apps/desktop/src/main/composition/bridges/chat-phone-artifacts.ts:3`
- `apps/desktop/src/main/composition/bridges/library-resources.ts:7`
- `apps/desktop/src/main/composition/bridges/notes-office.ts:17`
- `apps/desktop/src/main/composition/bridges/tasks-sources.ts:1`
- `apps/desktop/src/main/composition/slices/documents.ts:1`
- `apps/desktop/src/main/composition/transport/pdf.ts:1`
- `apps/desktop/src/renderer/pages/pdf/adapter.ts:2,3`
- `evals/lib/checks.mjs:205`
- `evals/lib/demo/artifacts.mjs:19`
- `features/documents/src/adapters/pdf/signing-blanks.ts:2`
- `features/documents/src/adapters/pdf/signing-fields.ts:3,4`
- `features/documents/src/adapters/pdf/signing-store.ts:4`
- `features/documents/src/adapters/pdf/signing.ts:5`
- `features/documents/src/core/pdf-catalog.ts:2`
- `features/documents/src/core/pdf-signing-service.ts:2`
- `features/documents/src/react/pdf/PdfFields.tsx:4`
- `features/documents/src/react/pdf/PdfFile.tsx:3`
- `features/documents/src/react/pdf/PdfSigningPage.tsx:3,4`
- `features/documents/src/react/pdf/PdfSigningWorkspace.tsx:4`
- `features/documents/src/react/pdf/PdfViewer.tsx:3`
- `features/documents/src/react/pdf/SignatureDialog.tsx:3`
- `features/documents/src/react/pdf/SigningControls.tsx:2`
- `features/documents/src/react/pdf/SigningFieldDialogs.tsx:3`
- `features/documents/src/react/pdf/field-geometry.ts:1`
- `features/documents/src/react/pdf/signing-images.tsx:3`
- `features/documents/src/react/pdf/signing-state.ts:3`
- `features/documents/src/react/ports.ts:6`
- `features/documents/src/testing/persistence.ts:4`
- `features/documents/src/tools/pdf/arrange-commands.ts:2`
- `features/documents/src/tools/pdf/drafts.ts:1`
- `features/documents/src/tools/pdf/form-review.ts:1`
- `features/documents/src/tools/pdf/signing-commands.ts:1`
- `features/documents/src/tools/pdf/signing-placements.ts:2`
- `features/documents/src/tools/pdf/signing-questions.ts:4`
- `features/documents/src/tools/pdf/signing-schemas.ts:1`
- `features/documents/src/tools/pdf/tools.ts:2`
- `features/documents/src/tools/pdf/view-commands.ts:3`
- `features/documents/src/tools/pdf/viewer-tools.ts:5,6`
- `packages/contracts/src/documents-pdf.ts:1,92,94`

Also migrate or retarget these consumers and source checks.

- `features/documents/src/testing/PdfFields.test.tsx:10,11`
- `features/documents/src/testing/PdfSigningPage.test.tsx:6`
- `features/documents/src/testing/PdfViewer.test.tsx:4`
- `features/documents/src/tools/pdf/signing-autofill.test.ts:7,8,9`

Check `apps/desktop/src/renderer/styles/themes.css:17,22,27`, `development/quality/guard-baseline.json:8-37`, `development/coverage/run.mjs:37` for font URLs, worker guard entries and native coverage selection.

#### 8. Size and risk

**L**. PDF.js worker assets, form fidelity and identical mark placement.

### A5 Sheets package

#### 1. Source

**973 non-test lines** across 12 files.

- `packages/sheets/src/adapters/calculate.ts:1-33`
- `packages/sheets/src/adapters/csv.ts:1-54`
- `packages/sheets/src/adapters/duckdb.ts:1-142`
- `packages/sheets/src/adapters/node.ts:1-60`
- `packages/sheets/src/adapters/univer.ts:1-152`
- `packages/sheets/src/adapters/workbook.ts:1-191`
- `packages/sheets/src/adapters/xlsx.ts:1-175`
- `packages/sheets/src/index.ts:1-3`
- `packages/sheets/src/limits.ts:1-25`
- `packages/sheets/src/ports.ts:1-44`
- `packages/sheets/src/service.ts:1-49`
- `packages/sheets/src/table.ts:1-45`

#### 2. Public surface to keep

**`packages/sheets/src/adapters/calculate.ts`**

```ts
// 12 · Keep · preserve behavior at the applicable shared boundary.
export async function calculateWorkbook(document: SheetDocument): Promise<SheetDocument>
```

**`packages/sheets/src/adapters/csv.ts`**

```ts
// 6 · Keep · preserve behavior at the applicable shared boundary.
export function readCsv({ bytes }: { bytes: Uint8Array })

// 32 · Keep · preserve behavior at the applicable shared boundary.
export function saveCsv({ bytes, edits }: { bytes: Uint8Array; edits: SheetEdit[] })

// 45 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function encodeResult({ result }: { result: SheetResult })

// 50 · Keep · preserve behavior at the applicable shared boundary.
export function exportCsv(sheet: ReturnType<typeof readCsv>)
```

- `readCsv` has a return site at `packages/sheets/src/adapters/csv.ts:21` with `name`, `rows`, `columns`, `cells`.

**`packages/sheets/src/adapters/duckdb.ts`**

```ts
// 122 · Keep · preserve behavior at the applicable shared boundary.
export function createDuckDbAnalysis(_input: Record<string, never>): SheetAnalysis
```

- `createDuckDbAnalysis` has a return site at `packages/sheets/src/adapters/duckdb.ts:124` with `query`.

**`packages/sheets/src/adapters/node.ts`**

```ts
// 6 · Keep · preserve behavior at the applicable shared boundary.
export { writeSheetRows } from './xlsx.js';

// 7 · Keep · preserve behavior at the applicable shared boundary.
export { createDuckDbAnalysis } from './duckdb.js';

// 37 · Keep · preserve behavior at the applicable shared boundary.
export function createNodeSheetCodec(_input: Record<string, never>): SheetCodec

// 56 · Keep · preserve behavior at the applicable shared boundary.
export { calculateWorkbook } from './calculate.js';

// 57 · Keep · preserve behavior at the applicable shared boundary.
export { exportCsv } from './csv.js';

// 58 · Keep · preserve behavior at the applicable shared boundary.
export { exportXlsx } from './xlsx.js';

// 60 · Keep · preserve behavior at the applicable shared boundary.
export { applyNumberFormat, captureWorkbook, numberFormats } from './workbook.js';
```

- `createNodeSheetCodec` has a return site at `packages/sheets/src/adapters/node.ts:38` with `open`, `save`, `result`.

**`packages/sheets/src/adapters/univer.ts`**

```ts
// 106 · Keep · preserve behavior at the applicable shared boundary.
export function mountSheetGrid({ container, name, document, onChange, onEditing, onSelection, initialSelection, full = false, dark = false, locale = 'en' }: GridOptions)

// Local types referenced by the signatures above
type GridOptions = {
  container: HTMLElement; name: string; document: SheetDocument; onChange?: () => void;
  onEditing?: () => void; onSelection?: (selection: Selection) => void; initialSelection?: Selection; full?: boolean; dark?: boolean; locale?: string;
};
type Selection = { sheet: string; range?: string };
```

**`packages/sheets/src/adapters/workbook.ts`**

```ts
// 5 · Keep · preserve behavior at the applicable shared boundary.
export function idFor({ index }: { index: number })

// 7 · Keep · preserve behavior at the applicable shared boundary.
export function toGridCell({ formula, value }: SheetCell): ICellData

// 24 · Keep · preserve behavior at the applicable shared boundary.
export function initialWorkbook({ name, worksheets }: { name: string; worksheets: Worksheet[] }): Partial<IWorkbookData>

// 33 · Keep · preserve behavior at the applicable shared boundary.
export function readGridCell({ row, column, cell }: { row: number; column: number; cell: ICellData }): SheetCell

// 86 · Keep · preserve behavior at the applicable shared boundary.
export function restoreWorkbook(document: SheetDocument, name: string): Partial<IWorkbookData>

// 133 · Keep · preserve behavior at the applicable shared boundary.
export function captureWorkbook(grid: string, format: SheetDocument['format']): SheetDocument

// 161 · Keep · preserve behavior at the applicable shared boundary.
export function applyNumberFormat(document: SheetDocument, name: string, range: CellArea, pattern: string)

// 170 · Keep · shared data or error contract used by the listed surface.
export type NumberFormat = { row: number; column: number; pattern: string };

// 177 · Keep · preserve behavior at the applicable shared boundary.
export function numberFormats(document: SheetDocument)

// Local types referenced by the signatures above
type CellArea = { start: { row: number; column: number }; end: { row: number; column: number } };
```

- `toGridCell` returns a formula with its value, a forced string, a numeric Boolean with type metadata or a plain value (`packages/sheets/src/adapters/workbook.ts:7-12`).
- `initialWorkbook` has a return site at `packages/sheets/src/adapters/workbook.ts:30` with `name`, `sheets`, `sheetOrder`.
- `readGridCell` has a return site at `packages/sheets/src/adapters/workbook.ts:35` with `row`, `column`, `value`, `formula`.
- `restoreWorkbook` has a return site at `packages/sheets/src/adapters/workbook.ts:95` with `...rest`, `name`, `sheetOrder`, `sheets`.
- `captureWorkbook` has a return site at `packages/sheets/src/adapters/workbook.ts:141` with `format`, `grid`, `worksheets`.
- `applyNumberFormat` has a return site at `packages/sheets/src/adapters/workbook.ts:167` with `...document`, `grid`.

**`packages/sheets/src/adapters/xlsx.ts`**

```ts
// 80 · Keep · preserve behavior at the applicable shared boundary.
export async function readXlsx({ bytes }: { bytes: Uint8Array })

// 114 · Keep · preserve behavior at the applicable shared boundary.
export async function saveXlsx({ bytes, edits }: { bytes: Uint8Array; edits: SheetEdit[] })

// 123 · Keep · preserve behavior at the applicable shared boundary.
export async function exportXlsx(sheets: ReturnType<typeof readSheets>, original?: Uint8Array, formats?: Map<string, NumberFormat[]>)

// 152 · Keep · preserve behavior at the applicable shared boundary.
export async function writeSheetRows({ columns, rows }: {
  columns: string[]; rows: (SheetValue | Date)[][];
})
```

**`packages/sheets/src/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { checkSheetSize, sheetFormat, sheetLimits } from './limits.js';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createSheets, type Sheets } from './service.js';

// 3 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type { SheetAnalysis, SheetCell, SheetCodec, SheetDocument, SheetEdit, SheetFormat, SheetResult, SheetValue, Worksheet } from './ports.js';
```

**`packages/sheets/src/limits.ts`**

```ts
// 1 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const sheetLimits = {
  bytes: 12 * 1024 * 1024,
  workbookBytes: 48 * 1024 * 1024,
  sheets: 20,
  rows: 50_000,
  columns: 256,
  cells: 200_000,
  cellChars: 32_767,
  formulaChars: 8_192,
  queryRows: 100,
  saveRows: 1_000,
  sqlChars: 8_000,
} as const

// 15 · Keep · preserve behavior at the applicable shared boundary.
export function sheetFormat({ name, mime }: { name: string; mime: string })

// 21 · Keep · preserve behavior at the applicable shared boundary.
export function checkSheetSize({ rows, columns }: { rows: number; columns: number })
```

**`packages/sheets/src/ports.ts`**

```ts
// 1 · Keep · shared data or error contract used by the listed surface.
export type SheetFormat = 'csv' | 'xlsx';

// 2 · Keep · shared data or error contract used by the listed surface.
export type SheetValue = string | number | boolean | null;

// 4 · Keep · shared data or error contract used by the listed surface.
export interface SheetCell {
  row: number;
  column: number;
  value: SheetValue;
  formula?: string;
}

// 11 · Keep · shared data or error contract used by the listed surface.
export interface Worksheet {
  name: string;
  rows: number;
  columns: number;
  cells: SheetCell[];
}

// 18 · Keep · shared data or error contract used by the listed surface.
export type SheetDocument = { format: SheetFormat; worksheets: Worksheet[]; grid?: string };

// 20 · Keep · shared data or error contract used by the listed surface.
export interface SheetEdit extends SheetCell {
  sheet: string;
}

// 24 · Keep · shared data or error contract used by the listed surface.
export interface SheetCodec {
  open(input: { format: SheetFormat; bytes: Uint8Array }): Promise<Worksheet[]>;
  save(input: { format: SheetFormat; bytes: Uint8Array; edits: SheetEdit[] }): Promise<Uint8Array>;
  result(input: { result: SheetResult }): Uint8Array;
}

// 30 · Keep · shared data or error contract used by the listed surface.
export type ColumnType = 'VARCHAR' | 'DOUBLE' | 'BOOLEAN';

// 31 · Keep · shared data or error contract used by the listed surface.
export interface SheetTable {
  columns: Array<{ name: string; type: ColumnType }>;
  rows: SheetValue[][];
}

// 36 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface SheetResult {
  columns: string[];
  rows: SheetValue[][];
  truncated: boolean;
}

// 42 · Keep · shared data or error contract used by the listed surface.
export interface SheetAnalysis {
  query(input: { table: SheetTable; sql: string; limit: number; signal: AbortSignal }): Promise<SheetResult>;
}
```

**`packages/sheets/src/service.ts`**

```ts
// 24 · Keep · preserve behavior at the applicable shared boundary.
export function createSheets({ codec, analysis }: { codec: SheetCodec; analysis: SheetAnalysis })

// 49 · Keep · shared data or error contract used by the listed surface.
export type Sheets = ReturnType<typeof createSheets>;
```

- `createSheets` has a return site at `packages/sheets/src/service.ts:31` with `open`, `save`, `inspect`, `query`, `encodeResult`.

**`packages/sheets/src/table.ts`**

```ts
// 32 · Keep · preserve behavior at the applicable shared boundary.
export function sheetTable({ sheet, csv }: { sheet: Worksheet; csv: boolean }): SheetTable
```

- `sheetTable` has a return site at `packages/sheets/src/table.ts:44` with `columns`, `rows`.

#### 3. What stays in DIFM

Preserve `SheetCodec`, `SheetAnalysis`, `Sheets` and their data model via `packages/sheets/src/index.ts:1-3`. Keep `SheetTable` and `ColumnType` available to implementers of the analysis port. They currently live in `ports.ts` outside the root barrel. Keep codec, query, calculation, capture, number-format and export helpers on `/sheets/node` (`packages/sheets/src/adapters/node.ts:6-7,37-60`). Preset dependencies and CSS belong on `/sheets/univer`. The headless engine also uses Univer. DIFM retains Library IDs, tags, naming, routes, chat approvals, live editor revisions and the wrapper in `features/views-design/src/react/views/EmbeddedSheet.tsx`.

#### 4. Dependencies

Manifest sources `packages/sheets/package.json`.

- Jini imports none in the scoped sources.
- Third-party/runtime `@duckdb/node-api`, `@univerjs/core`, `@univerjs/core/facade`, `@univerjs/engine-formula`, `@univerjs/engine-formula/facade`, `@univerjs/preset-sheets-core`, `@univerjs/preset-sheets-core/lib/index.css`, `@univerjs/preset-sheets-core/locales/en-US`, `@univerjs/preset-sheets-core/locales/es-ES`, `@univerjs/presets`, `@univerjs/sheets`, `@univerjs/sheets-formula`, `@univerjs/sheets-formula/facade`, `@univerjs/sheets/facade`, `csv-parse`, `csv-parse/sync`, `csv-stringify`, `csv-stringify/sync`, `exceljs`, `rxjs`, `yauzl`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

**Model and limits.** Sparse zero-based cells cross the package and Univer interfaces. ExcelJS gets one-based indices. Accept CSV MIME, plain text with a CSV extension or XLSX MIME. Limits are 12 MiB input, 48 MiB expanded workbook, 20 worksheets, 50,000 rows, 256 columns, 200,000 cells including the rectangular size check, 32,767 characters per cell and 8,192 per formula. Inspect samples five rows and adds an ellipsis after 120 characters. Query caps at 100 rows or 1,000 for saving (`packages/sheets/src/ports.ts:1-44`, `packages/sheets/src/limits.ts:1-25`, `packages/sheets/src/service.ts:9-46`).

**Files.** Empty edit sets return the input bytes. CSV tolerates BOM and ragged rows, ignores empty cells and allows only values on Sheet1. Query-result and export CSV escape formula-like strings. The ordinary copy path leaves strings unchanged. Refuse saving truncated query results. XLSX rejects excess ZIP entries, duplicate names, expansion overflow and missing workbook metadata. Resolve shared formulas and drop cached results before edits. Recheck worksheet limits afterward. Reject writes to a non-master merged cell. Export can reuse the original workbook, removes absent sheets, clears missing cells, applies formats and writes supplied formula results. This is a rewrite, without a byte identity guarantee (`packages/sheets/src/adapters/node.ts:37-53`, `packages/sheets/src/adapters/csv.ts:6-54`, `packages/sheets/src/adapters/xlsx.ts:8-151`).

**Grid.** `mountSheetGrid` returns `selection`, `setLocale`, `choose`, `setDark`, `activeSheet`, `editing`, `capture`, `edits` and `dispose`. Capture serializes the workbook. Edit collection finishes active editing, checks original worksheet IDs and names, compares formula text before values and emits null for deletions. Dispose subscriptions and the grid. Headless calculation skips formula-free inputs and otherwise waits for application of results with a 6,000 ms argument, then disposes the engine (`packages/sheets/src/adapters/univer.ts:34-55,106-152`, `packages/sheets/src/adapters/calculate.ts:12-33`).

**Analysis.** Preserve the isolated in-memory DuckDB configuration, disabled external access, extension autoload/install and persistent secrets, single thread, 128 MB memory, `max_execution_time` set to `4000` and five-second abort deadline. Check the 8,000-character SQL limit, opening keyword (`SELECT`, `WITH`, `FROM`, `PIVOT`, `SUMMARIZE` or `VALUES`), single prepared SELECT and absence of parameters. Load the table as `sheet`, enforce output budgets and interrupt on abort. Close the stream, appender, connection and database. A second query on the same adapter stays blocked until the first operation actually settles, even after the abort race returns (`packages/sheets/src/adapters/duckdb.ts:5-139`).

#### 6. Existing tests

Move formula, copy isolation, XLSX style/cell fidelity and CSV result assertions from `development/tool-coverage/behavior-c.test.mjs:165,235` into portable fixtures; keep its chat/navigation/review cases in DIFM. Keep the host fixture `apps/desktop/test/workbook/{browser.mts,renderer.tsx}` and `development/evals/demo-cloud-run-2026-12-08/regressions/workbook-selection.mts`, which binds current runtime selection and update behavior.

#### 7. Deleted afterwards

Retire `packages/sheets/` when core, Node and Univer entry points ship. Change the Office and embedded workbook host bridges and desktop harness imports listed below.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/main/composition/bridges/library-resources.ts:8`
- `apps/desktop/src/main/composition/bridges/sheet-library.ts:2,3`
- `apps/desktop/src/main/composition/bridges/views-editor-io.ts:13`
- `apps/desktop/src/main/slides/assets.ts:2`
- `apps/desktop/src/renderer/composition/embedded-editor.tsx:17`
- `apps/desktop/test/workbook/renderer.tsx:2`
- `features/documents/src/core/sheets-service.ts:3`
- `features/documents/src/core/slide-chart.ts:2`
- `features/documents/src/tools/sheets/local.ts:1`
- `features/documents/src/tools/sheets/tools.ts:3`
- `features/views-design/src/adapters/views/embedded-sheets.ts:1,2`
- `features/views-design/src/adapters/views/embedded.ts:10`
- `features/views-design/src/react/playground/data.ts:2`
- `features/views-design/src/react/views/EmbeddedSheet.tsx:7`
- `features/views-design/src/react/views/editor-ports.ts:6`
- `packages/contracts/src/documents-sheets.ts:2`
- `packages/contracts/src/embedded-editors.ts:1`

Check `scripts/seed-demo.mjs:52` for the built workspace probe.

#### 8. Size and risk

**L**. XLSX formula caches, formatting and browser/Node split.

## Group B · 12-18 swap requirements

Match the observed DIFM behavior before deleting the local implementation. The suggested API shapes provide one way to carry that behavior into a shared Jini contract.

### B1 File drop target and passive status

#### 1. Source

**57 non-test lines** across 2 files.

- `apps/desktop/src/renderer/components/FileDrop.tsx:1-41`
- `apps/desktop/src/renderer/components/file-drop.css:1-16`

#### 2. Public surface to keep

Suggested Jini additions for coordination

```ts
type FileDropTargetOptions = {
  disabled?: boolean;
  expandDirectories?: boolean;
  dropEffect?: DataTransfer['dropEffect'];
};
type PassiveFileDropzoneProps = {
  passive: true;
  label: React.ReactNode;
  over?: boolean;
  busy?: boolean;
  overLabel?: React.ReactNode;
  busyLabel?: React.ReactNode;
  icon?: React.ReactNode;
};
```

Defaults for existing Jini consumers stay compatible. After migration DIFM should pass `expandDirectories: false` and `dropEffect: 'copy'`; a disabled target overrides the latter with none. Passive mode is controlled by the outer hook and contains no independent drop surface.

**`apps/desktop/src/renderer/components/FileDrop.tsx`**

```ts
// 7 · Rename · fold into useFileDropTarget while retaining the observed capture and status contract.
export function useFileDrop(receive: (files: File[]) => void, disabled = false)

// 35 · Rename · fold into FileDropzone passive mode while retaining the observed capture and status contract.
export function FileDropHint({ label, over, busy }: { label: string; over?: boolean; busy?: boolean })
```

- `useFileDrop` has a return site at `apps/desktop/src/renderer/components/FileDrop.tsx:10` with `over`, `handlers`.

#### 3. What stays in DIFM

Expose drop capture options and passive status props. DIFM supplies the icon, translated idle/over/busy phrases and wrapper styling. Library/Office/Slides decide when their import callbacks are busy or unavailable and which files they accept.

#### 4. Dependencies

- Jini imports `@jini-ai/ui`.
- Third-party/runtime `react`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `apps/desktop/src/renderer/shared/IconButton.tsx`

#### 5. Edge cases

Add `disabled`, `expandDirectories` (support false), an enabled `dropEffect` option, and a status-only FileDropzone mode. The current hook reads the flat FileList and sets copy directly. Only drags advertising Files are intercepted in capture. During dragover prevent default even when disabled, set none when disabled, and set hover only when enabled. On dragleave clear only when relatedTarget is outside or absent. On native file drop always prevent default and stop propagation, clear hover, convert FileList in order, invoke only for nonempty enabled drops. Leave internal editor drags intact. The status element is a live `role="status"` paragraph with busy before over before caller label and no input, click action, handlers or recursive file walk (`apps/desktop/src/renderer/components/FileDrop.tsx:6-41`).

#### 6. Existing tests

No focused hook or dropzone test was located. Cover those events and nested dragleave at the Jini component boundary, with host workflows retained at their existing import surfaces.

#### 7. Deleted afterwards

Replace `apps/desktop/src/renderer/components/FileDrop.tsx` with Jini imports after extracting the status and capture contract. Keep `apps/desktop/src/renderer/components/file-drop.css` only if the host continues its custom presentation and migrate its stylesheet import to composition.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/renderer/composition/documents.tsx:8`
- `apps/desktop/src/renderer/composition/files-workspace.tsx:6`
- `apps/desktop/src/renderer/composition/library.tsx:8`
- `apps/desktop/src/renderer/composition/office-drop.ts:5`

- `apps/desktop/src/renderer/composition/office-drop.ts`. Use the new options for disabled and flat drops and own the import callback.

#### 8. Size and risk

**S**. Preserve capture behavior inside editors.

### B2 Translator outside React

#### 1. Source

**377 non-test lines** across 9 files.

- `apps/desktop/src/renderer/i18n/diagnostics.ts:1-27`
- `apps/desktop/src/renderer/i18n/dialog-i18n.ts:1-166`
- `apps/desktop/src/renderer/i18n/dictionaries.ts:1-84`
- `apps/desktop/src/renderer/i18n/index.ts:1-26`
- `apps/desktop/src/renderer/i18n/locales.ts:1-10`
- `apps/desktop/src/renderer/i18n/numbers.ts:1-7`
- `apps/desktop/src/renderer/i18n/plugin-text.ts:1-26`
- `apps/desktop/src/renderer/i18n/recovery-i18n.ts:1-25`
- `apps/desktop/src/renderer/i18n/shell-chrome-i18n.ts:1-6`

#### 2. Public surface to keep

Suggested pure core surface

```ts
type TranslationValues = Readonly<Record<string, string | number | boolean | null | undefined>>;
type TranslationCatalogs = Readonly<Record<string, Readonly<Record<string, string>>>>;
type Translate = (key: string, values?: TranslationValues) => string;
declare function createTranslator(input: {
  getLocale: () => string;
  catalogs: TranslationCatalogs;
  fallbackLocale?: string;
}): Translate;
declare function interpolate(template: string, values?: TranslationValues): string;
```

Default the fallback to en. Choose the active locale per call, synchronize React/native wrappers by supplying their own locale getters, and preserve the separate plugin-locale chain in C42.

**`apps/desktop/src/renderer/i18n/diagnostics.ts`**

```ts
// 15 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export function diagnostic(message: string, t: Translate, number: (value: number) => string = String)
```

**`apps/desktop/src/renderer/i18n/dialog-i18n.ts`**

```ts
// 1 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export const dialogEs = { … }
```

**`apps/desktop/src/renderer/i18n/dictionaries.ts`**

```ts
// 35 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export const dictionaries = {
  // Jini fills {name} with the transport wrapper's tool id (often a bare "Invoke"), so the running label drops it.
  en: mergeCatalogs(SETTINGS_DIALOG_DICTIONARIES.en, actionModesEn, recoveryEn, { 'Running {name}…': 'Working…', Stickies: 'Stickies' }),
  es: mergeCatalogs(
    SETTINGS_DIALOG_DICTIONARIES.es,
    recoveryEs,
    filesEs,
    examplesEs,
    shellEs,
    settingsEs,
    apiKeysEs,
    publishedChatEs,
    chatEs,
    pluginsEs,
    agentPluginsEs,
    integrationsEs,
    secretsEs,
    libraryEs,
    memoryEs,
    learningEs,
    messagingEs,
    notesEs,
    notificationsEs,
    pdfEs,
    pdfsEs,
    sheetsEs,
    schedulesEs,
    calendarHostEs,
    calendarEs,
    taskRunnerEs,
    tasksEs,
    stickiesEs,
    viewsEs,
    audioEs,
    activityEs,
    skillsEs,
    trashEs,
    officeEs,
    slidesEs,
    browserEs,
    dialogEs,
    shellChromeEs,
    playgroundEs,
    workspaceEs,
    actionModesEs,
    meetingEs,
    dashboardEs,
    memoryDiagnosticsEs,
  ),
}
```

**`apps/desktop/src/renderer/i18n/index.ts`**

```ts
// 5 · Keep · React-independent text contract.
export type Translate = I18nContextValue['t'];

// 7 · Keep · React-independent text contract.
export function interpolate(template: string, values?: Parameters<Translate>[1])

// 12 · Rename · use createTranslator with an injected locale getter; retain browserText as the DIFM wrapper.
export const browserText: Translate

// 18 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export function useFormats()
```

- `useFormats` has a return site at `apps/desktop/src/renderer/i18n/index.ts:20` with `locale`, `t`, `number`, `date`, `list`.

**`apps/desktop/src/renderer/i18n/locales.ts`**

```ts
// 4 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export const locales = { en: 'English', es: 'Español' } as const

// 5 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export const fallbackLocale = 'en'

// 7 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export function resolveLocale(preference: DisplaySettings['locale'])
```

**`apps/desktop/src/renderer/i18n/numbers.ts`**

```ts
// 3 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export function displayValue(value: number, locale: string, unit?: string)
```

**`apps/desktop/src/renderer/i18n/plugin-text.ts`**

```ts
// 5 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export function pluginMessage(catalogs: PluginCatalogs | undefined, locale: string, key: string)

// 16 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export function pluginTranslator(catalogs: PluginCatalogs | undefined, { locale, t }: Pick<ReturnType<typeof useI18n>, 'locale' | 't'>)

// 24 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export function usePluginText(catalogs: PluginCatalogs | undefined)
```

**`apps/desktop/src/renderer/i18n/recovery-i18n.ts`**

```ts
// 1 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export const recoveryEn = {
  'Page recovery': 'Page recovery',
  'DIFM could not open the workspace. Reload to try again.': 'DIFM could not open the workspace. Reload to try again.',
  'This page stopped rendering. Reload the page to try again.': 'This page stopped rendering. Reload the page to try again.',
  'Error ID': 'Error ID',
  'Reload page': 'Reload page',
  'Copy details': 'Copy details',
  'Error ID copied.': 'Error ID copied.',
  'Keep this ID. DIFM could not save it to the local error log.': 'Keep this ID. DIFM could not save it to the local error log.',
  'Select the error ID to copy it.': 'Select the error ID to copy it.',
  'Clipboard permission was denied. Select the error ID to copy it.': 'Clipboard permission was denied. Select the error ID to copy it.',
}

// 14 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export const recoveryEs: Record<keyof typeof recoveryEn, string>
```

**`apps/desktop/src/renderer/i18n/shell-chrome-i18n.ts`**

```ts
// 2 · Drop · retain the DIFM catalog, locale/display preference, formatting or diagnostic binding in its host module.
export const shellChromeEs = {
  'Collapse the {section} section': 'Contraer la sección {section}',
  'Expand the {section} section': 'Expandir la sección {section}',
  'Reload this page': 'Volver a cargar esta página',
} as const satisfies Record<string, string>
```

#### 3. What stays in DIFM

Expose a React-independent translator factory taking `getLocale`, dictionaries and fallback locale; host adapters own dictionary assembly, `document.documentElement.lang`, system preference/navigator resolution, Spanish catalogs, Intl formatting hooks and diagnostic wording. The plugin-specific resolution policy has its own section C42.

#### 4. Dependencies

- Jini imports `@jini-ai/ui`.
- Third-party/runtime no external package imports.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/admin`
- `@difm/chat`
- `@difm/contracts`
- `@difm/documents/react`
- `@difm/extensions`
- `@difm/learning`
- `@difm/library-media`
- `@difm/messaging-notify`
- `@difm/notes-office`
- `@difm/secrets-vault`
- `@difm/tasks`
- `@difm/views-design`
- `apps/desktop/src/contracts/app-data.ts`
- `apps/desktop/src/contracts/plugin-i18n.ts`
- `apps/desktop/src/renderer/composition/optional-plugin-locales.ts`
- `apps/desktop/src/renderer/examples/examples-i18n.ts`
- `apps/desktop/src/renderer/pages/stickies/stickies-i18n.ts`

#### 5. Edge cases

Read current locale on each call, require an own locale entry in the dictionary map, use message lookup current → English → supplied key via nullish fallback, so a deliberately empty translation is preserved. Replace `{word}` tokens with `String(value)` for provided values, including 0 and false, leave unknown/undefined/null tokens literal. The current lookup checks ownership of the locale only. It indexes message keys directly. C42 checks message ownership too. No React context is required for browser events. Locale preference accepts explicit setting and otherwise resolves navigator languages against supported locale tags, falling back to en (`apps/desktop/src/renderer/i18n/index.ts:5-26`, `apps/desktop/src/renderer/i18n/locales.ts:4-10`).

#### 6. Existing tests

No dedicated core translator test was found. Keep the product catalog completeness and localized surface tests in DIFM and add a pure fallback/interpolation matrix in Jini.

#### 7. Deleted afterwards

Remove the local generic implementation of `interpolate` and lookup from `apps/desktop/src/renderer/i18n/index.ts` once imports switch; keep browser wrapper, formats, dictionaries, locales and product catalogs in that directory. C42 covers removal of the plugin translator implementation.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/renderer/App.tsx:26`
- `apps/desktop/src/renderer/components/SettingsMenu.tsx:8`
- `apps/desktop/src/renderer/composition/admin-presentation.tsx:6`
- `apps/desktop/src/renderer/composition/admin-ui.ts:3,4,5`
- `apps/desktop/src/renderer/composition/chat-charts.tsx:4,5`
- `apps/desktop/src/renderer/composition/chat.tsx:13`
- `apps/desktop/src/renderer/composition/documents.tsx:10,11`
- `apps/desktop/src/renderer/composition/extensions.tsx:10,11`
- `apps/desktop/src/renderer/composition/files-workspace.tsx:7`
- `apps/desktop/src/renderer/composition/learning.tsx:8`
- `apps/desktop/src/renderer/composition/messaging-notify.tsx:9,10`
- `apps/desktop/src/renderer/composition/notes-task-links.tsx:7`
- `apps/desktop/src/renderer/composition/office-drop.ts:7`
- `apps/desktop/src/renderer/composition/tasks.tsx:11,12,13`
- `apps/desktop/src/renderer/composition/vault-ui.tsx:13,14`
- `apps/desktop/src/renderer/composition/view-controls.tsx:10`
- `apps/desktop/src/renderer/composition/views-design.tsx:11`
- `apps/desktop/src/renderer/hooks/use-interface-preferences.ts:4`
- `apps/desktop/src/renderer/main.tsx:5,6`
- `apps/desktop/src/renderer/shared/library-ui.ts:1,2`
- `apps/desktop/src/renderer/views/ViewCanvas.tsx:3,4`
- `apps/desktop/src/renderer/views/ViewEditor.tsx:2`
- `apps/desktop/src/renderer/web/browser-events.ts:1`

- `apps/desktop/src/renderer/i18n/index.ts`. Bind the locale getter and official fallback through core/text.

#### 8. Size and risk

**S**. Locale getter and shared interpolation contract.

### B3 Isolated file-reader worker

#### 1. Source

**126 non-test lines** across 3 files.

- `apps/desktop/src/main/composition/bridges/library-reader-child.cts:1-17`
- `apps/desktop/src/main/composition/bridges/library-reader.ts:1-53`
- `features/library-media/src/adapters/file-reader.ts:1-56`

#### 2. Public surface to keep

Suggested worker ports

```ts
type FileReaderReply = FileExcerpt | { error: string };
interface IsolatedReaderChild {
  postMessage(request: FileExcerptRequest): void;
  once(event: 'spawn' | 'exit', listener: () => void): void;
  once(event: 'message', listener: (reply: FileReaderReply) => void): void;
  kill(): void;
}
interface IsolatedReaderProcess {
  fork(entry: string, options: {
    env: Record<string, string>;
    stdio: 'ignore';
    execArgv: string[];
    serviceName?: string;
  }): IsolatedReaderChild;
}
declare function createIsolatedFileReader(options: {
  process: IsolatedReaderProcess;
  worker: string;
  report?: (error: unknown) => void;
  maxReaders?: number;
  memoryMiB?: number;
  timeoutMs?: number;
}): ReadFileExcerpt;
```

This proposed two-argument fork needs an adapter for the current generic `WordProcess.fork(file, args, options)` with an empty argument list and host service name (`features/notes-office/src/core/word-process.ts:1-9`). Ship an executable worker entry and supply a Node fork adapter. Take the worker entry as an injected host resource when using Electron.

**`apps/desktop/src/main/composition/bridges/library-reader.ts`**

```ts
// 35 · Rename · createIsolatedFileReader; inject process/worker/reporter, preserve ReadFileExcerpt call shape.
export function bindHostFileReader(process: WordProcess, report: ChatFailureReporter): ReadFileExcerpt
```

**`features/library-media/src/adapters/file-reader.ts`**

```ts
// 5 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const maxExcerptInputBytes = 8 * 1024 * 1024

// 7 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type FileExcerptRequest = { bytes: Uint8Array; name: string; mime: string; maxChars: number };

// 8 · Keep · shared data or error contract used by the listed surface.
export type FileExcerpt = { text: string; truncated: boolean; detail?: string; pageLimitReached?: boolean };

// 9 · Keep · shared data or error contract used by the listed surface.
export type ReadFileExcerpt = (input: FileExcerptRequest, signal?: AbortSignal) => Promise<FileExcerpt>;

// 11 · Keep · preserve behavior at the applicable shared boundary.
export function supportsFileExcerpt(mime: string)

// 13 · Keep · preserve behavior at the applicable shared boundary.
export function noFileExcerpt(detail: string): FileExcerpt

// 46 · Keep · preserve behavior at the applicable shared boundary.
export async function extractFileExcerpt({ bytes, name, mime, maxChars }: FileExcerptRequest): Promise<FileExcerpt>
```

- `noFileExcerpt` has a return site at `features/library-media/src/adapters/file-reader.ts:14` with `text`, `truncated`, `detail`.
- `extractFileExcerpt` has a return site at `features/library-media/src/adapters/file-reader.ts:55` with `...excerpt`, `text`, `truncated`.

#### 3. What stays in DIFM

Expose `ReadFileExcerpt` and `IsolatedReaderProcess` for forking and one-shot IPC, plus failure reporting and configurable limits. DIFM owns Library authorization, matching and read-before-fork, operation name, child path and Electron utilityProcess vs Node child process wiring. Use raw authorized bytes only with empty roots, and keep format-specific extractors on the worker side.

#### 4. Dependencies

Manifest sources `features/library-media/package.json`.

- Jini imports `@jini-ai/file-processor`, `@jini-ai/file-processor/read/docx`, `@jini-ai/file-processor/read/pdf`, `@jini-ai/file-processor/read/xlsx`.
- Third-party/runtime no external package imports. Native modules `node:url`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `@difm/library-media/adapters`
- `@difm/notes-office`

#### 5. Edge cases

Two concurrent readers, FIFO waiters with slot hand-off in finally; an aborted waiter stays queued until its turn and is checked before spawning, and a running cancel kills the worker and propagates the signal reason. One child handles one request; 96 MiB V8 old-space, empty env, ignored stdio, 12 s timer, post after spawn, first completion wins, detach listener and kill on message, timeout or cancel. Early exit gives detail, non-cancel errors are reported and converted to an empty excerpt; child supports Electron parentPort and Node IPC and returns an error envelope when extraction rejects (`apps/desktop/src/main/composition/bridges/library-reader.ts:8-53`, `apps/desktop/src/main/composition/bridges/library-reader-child.cts:3-17`). The 96 MiB cap concerns V8 old space.
Only DOCX/PDF/XLSX, maximum input 8 MiB. Non-Word output max 512 KiB; DOCX max expansion 48 MiB, lines 480,000 and output 3 MiB. Verify sniffed MIME matches, map text cursor to truncation; PDF pages are joined with blank lines and expose pageLimitReached; workbook renders tab-separated cells and is truncated on sheet count/cursors. Slice final text by requested character count and retain the truncation bit (`features/library-media/src/adapters/file-reader.ts:3-56`).

#### 6. Existing tests

No dedicated child or queue test located. Specify Jini adapter tests for both IPC transports, active/queued abort, early exit/timeout, FIFO capacity, MIME mismatch and truncation; keep desktop Library access checks.

#### 7. Deleted afterwards

Remove `features/library-media/src/adapters/file-reader.ts` and `apps/desktop/src/main/composition/bridges/library-reader-child.cts` once the Jini worker asset is wired. Remove the queue/supervision code from `apps/desktop/src/main/composition/bridges/library-reader.ts`, retaining a host fork/report shim if required.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/main/composition/index.ts:16`
- `features/library-media/src/adapters/index.ts:14`
- `features/library-media/src/adapters/text.ts:5`

- `apps/desktop/src/main/composition/index.ts`. Replace queue/worker binding at application startup.
- `features/library-media/src/adapters/text.ts`. Use Jini excerpt types and delegate only after Library admission.

Check `apps/desktop/tsconfig.web.json:4` for the web host child entry.

#### 8. Size and risk

**M**. Worker host parity and cancellation with queued requests.

### B4 Higgsfield bundle and OAuth executable

#### 1. Source

**206 non-test lines** across 6 files.

- `features/extensions/src/adapters/plugins/oauth-proxy.ts:1-48`
- `plugins/agent/higgsfield/mcp.json:1-16`
- `plugins/agent/higgsfield/plugin.json:1-58`
- `plugins/agent/higgsfield/rpc.mjs:1-40`
- `plugins/agent/higgsfield/server.mjs:1-36`
- `plugins/agent/higgsfield/skills/generate-media/SKILL.md:1-8`

#### 2. Public surface to keep

The executable implements `proxy_list({ credential })` and `proxy_call({ credential, tool, args })`. It boots a scoped remote federation session, uses a 25 s request deadline, returns `{ value }` or `{ signInRequired: true }`, and closes the remote session even on failure. Preserve the existing host-facing `McpSessionPort` shape and implement dependency injection through the following proposed ports.

```ts
interface PluginOAuthProxyHost<Source> {
  bearerFor(source: Source): ((input: { url: string }, options: {
    signal: AbortSignal;
  }) => Promise<string | undefined>) | undefined;
  call(input: {
    id: string; server: string; tool: 'proxy_list' | 'proxy_call';
    args: Record<string, unknown>; signal: AbortSignal;
  }): Promise<unknown>;
  rememberSecret(value: string): void;
  scrub(result: unknown, exactSecrets: readonly string[]): unknown;
}
```

Package export should resolve from `@jini-ai/agent-plugins/higgsfield-media` or offer an equivalent explicit bundle accessor yielding the complete executable directory. Preserve version 1.2.0, both server names and the credential-card read allowlist. Passing just the HTTP descriptor loses the executable.

**`features/extensions/src/adapters/plugins/oauth-proxy.ts`**

```ts
// 40 · Keep · federation decorator and auth boundary; replace DIFM dependency types with PluginOAuthProxyHost.
export function withPluginOAuthProxy({ connect, declarations, adapter, call }: {
  connect: ReturnType<typeof bindMcpConnection>; declarations: () => OAuthDeclaration[]; adapter: McpConnectionAdapter; call: LocalPluginMcp;
}): ReturnType<typeof bindMcpConnection>
```

**`plugins/agent/higgsfield/rpc.mjs`**

```js
// 3 · Keep · preserve the stdio tool contract via one shared RPC runner with equivalent schemas, cancellation and shutdown.
export function serve(tools)
```

**`plugins/agent/higgsfield/server.mjs`**

- **Keep** `proxy_list` at `plugins/agent/higgsfield/server.mjs:32` to preserve the executable protocol. Input schema `props`.
- **Keep** `proxy_call` at `plugins/agent/higgsfield/server.mjs:34` to preserve the executable protocol. Input schema `props`.

#### 3. What stays in DIFM

Publish the full portable `higgsfield-media` bundle at `1.2.0`, including `plugin.json`, `mcp.json`, `server.mjs`, `rpc.mjs` and the `generate-media` skill. Expose `PluginOAuthProxyHost` for bearer lookup, resolving a trusted bundle executable, call/session/abort, credential masking and auth errors. DIFM retains bundle enablement, user connection card, locale, write/approval policy, registry inventory and aliases; retain the published plugin and server IDs for upgrades.

#### 4. Dependencies

Manifest sources `features/extensions/package.json`.

- Jini imports `@jini-ai/mcp/federation`.
- Third-party/runtime `zod`. Native modules `node:readline`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `features/extensions/src/adapters/external-mcp-adapter.ts`
- `features/extensions/src/adapters/external-mcp-connection.ts`
- `features/extensions/src/adapters/external-mcp-credentials.ts`
- `features/extensions/src/adapters/external-mcp-oauth.ts`
- `features/extensions/src/adapters/external-mcp-store.ts`
- `features/extensions/src/adapters/plugins/local-mcp.ts`

#### 5. Edge cases

Provider is streamable HTTP `https://mcp.higgsfield.ai/mcp`, and local-proxy is stdio `node ./server.mjs`. Keep the manifest’s discovery/status/read declarations and credit review in the host overlay (`plugins/agent/higgsfield/mcp.json:3-15`, `plugins/agent/higgsfield/plugin.json:1-58`). Select proxy only for matching source plugin + endpoint with a proxy declaration; otherwise fall through to native connect. Fetch current bearer for each operation, combine per-call cancellation with session close, parse a max-128 tool list and reply envelope, map absent bearer or upstream signInRequired to auth failure, and redact the exact credential from result (`features/extensions/src/adapters/plugins/oauth-proxy.ts:11-48`). Local executable bridges proxy_list and proxy_call with redirects disabled and converts unauthorized remote responses to reconnect; keep OAuth tokens out of receipts and logs (`plugins/agent/higgsfield/server.mjs:3-36`).

#### 6. Existing tests

No direct Higgsfield proxy fixture located. The adjacent `features/extensions/src/adapters/plugins/bundled-stdio-oauth.test.ts` covers managed stdio prerequisites/cancel for another connector and stays with DIFM host policy. Add a no-network Jini executable/proxy fixture with origin match, abort, reconnect, result filtering and read/write approval wiring.

#### 7. Deleted afterwards

Remove `plugins/agent/higgsfield/` and replace proxy orchestration in `features/extensions/src/adapters/plugins/oauth-proxy.ts` after DIFM bundled registry, packaging and OAuth composition resolve the published executable. Keep product contribution overrides.

Import and re-export sites to update for moved symbols.

- `features/extensions/src/adapters/index.ts:30`
- `features/extensions/src/adapters/mcp.ts:7`

- `apps/desktop/scripts/bundle-agent-plugins.ts`. Stop staging the local directory when the upstream bundle resolves. Verify the proxy entry at `plugins/agent/higgsfield/mcp.json:12`.
- `apps/desktop/src/main/plugins/bundled-catalog.ts`. Resolve the upstream catalog export by the stable plugin ID.
- `plugins/agent/catalog.json`. Add catalog upstream admission for higgsfield-media, preserving local defaults.

#### 8. Size and risk

**M**. Ship executable and preserve the credit approval boundary.

### B5 Skill publication hook

#### 1. Source

**388 non-test lines** across 6 files.

- `features/extensions/src/adapters/skills/compatibility.ts:1-63`
- `features/extensions/src/adapters/skills/file-policy.ts:1-96`
- `features/extensions/src/adapters/skills/frontmatter.ts:1-37`
- `features/extensions/src/adapters/skills/package.ts:1-44`
- `features/extensions/src/adapters/skills/service.ts:1-108`
- `features/extensions/src/adapters/skills/source.ts:1-40`

#### 2. Public surface to keep

Suggested publication surface

```ts
interface SkillInstallPublisher<Installed> {
  installImported(input: { sourceDir: string; imported: ImportedSkill }): Promise<Installed>;
}
```

The hook runs after compatibility and staging, with the initial grants array empty. Resolve the promise only after durable registration succeeds; ordinary preview, incompatible and declined paths do not publish. Keep prompt selection and tool restrictions under host authority.

**`features/extensions/src/adapters/skills/compatibility.ts`**

```ts
// 29 · Keep · portable behavior; inject host capability vocabulary, path/product policy and package publisher.
export function findSkillCommand(command: string, env = process.env)

// 47 · Keep · portable behavior; inject host capability vocabulary, path/product policy and package publisher.
export function checkSkill({ skill, unsupported, capabilities, granted = false }: {
  skill: Pick<SourceSkill, 'platforms' | 'prerequisites' | 'body'>; unsupported?: string; capabilities: SkillCapability[]; granted?: boolean;
}): Pick<SkillCatalogEntry, 'status' | 'reasons'>
```

**`features/extensions/src/adapters/skills/file-policy.ts`**

```ts
// 10 · Keep · shared data or error contract used by the listed surface.
export class SkillFileError extends Error {}

// 12 · Keep · preserve behavior at the applicable shared boundary.
export function fileFailure(error: unknown): never

// 23 · Keep · preserve behavior at the applicable shared boundary.
export function isLocalPath(file: string)

// 52 · Keep · preserve behavior at the applicable shared boundary.
export function fileIdentity(info: Stats | undefined)

// 74 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type SkillFileTarget = ReturnType<typeof resolveTarget>;

// 76 · Keep · preserve behavior at the applicable shared boundary.
export function sameFile(expected: Stats | undefined, actual: Stats | undefined)

// 80 · Keep · portable behavior; inject host capability vocabulary, path/product policy and package publisher.
export function bindSkillFilePolicy(userData: string)
```

- `bindSkillFilePolicy` has a return site at `features/extensions/src/adapters/skills/file-policy.ts:82` with `resolve`, `visible`.

**`features/extensions/src/adapters/skills/frontmatter.ts`**

```ts
// 23 · Keep · preserve behavior at the applicable shared boundary.
export function parseSkillDocument({ text, source }: { text: string; source: string })

// 31 · Keep · shared data or error contract used by the listed surface.
export type SourceSkill = ReturnType<typeof parseSkillDocument>;

// 33 · Keep · preserve behavior at the applicable shared boundary.
export function formatSkill({ skill, body, capabilities }: { skill: SourceSkill; body: string; capabilities: SkillCapability[] })
```

- `parseSkillDocument` has a return site at `features/extensions/src/adapters/skills/frontmatter.ts:28` with `...parsed`, `tags`, `category`, `body`.

**`features/extensions/src/adapters/skills/package.ts`**

```ts
// 9 · Keep · shared data or error contract used by the listed surface.
export type ImportedSkill = {
  source: string; name: string; capabilities: SkillCapability[]; grants: SkillCapability[];
  prerequisites: SourceSkill['prerequisites']; platforms: string[];
};

// 14 · Keep · preserve behavior at the applicable shared boundary.
export function importedId({ source, skill }: { source: string; skill: string })

// 20 · Keep · portable behavior; inject host capability vocabulary, path/product policy and package publisher.
export async function withSkillPackage<T>({ source, title, selected, work }: {
  source: string; title: string; selected: ImportedSourceSkill; work: (sourceDir: string) => Promise<T>;
})
```

**`features/extensions/src/adapters/skills/service.ts`**

```ts
// 10 · Keep · preserve behavior at the applicable shared boundary.
export function selectedSkillName(prompt: string)

// 46 · Keep · portable behavior; inject host capability vocabulary, path/product policy and package publisher.
export function bindSkillImports(packages: PluginPackages)

// 76 · Drop · retain app-specific effective-file/engine and grant policy in the DIFM binding over Jini catalog/registry queries.
export function enabledImportedSkill(packages: PluginPackages, name: string)

// 97 · Drop · retain app-specific effective-file/engine and grant policy in the DIFM binding over Jini catalog/registry queries.
export async function selectedSkillInstructions(packages: PluginPackages, prompt: string, scopedTools: boolean)
```

- `bindSkillImports` has a return site at `features/extensions/src/adapters/skills/service.ts:56` with `load`, `catalog`, `install`.

**`features/extensions/src/adapters/skills/source.ts`**

```ts
// 17 · Keep · preserve behavior at the applicable shared boundary.
export function skillSourceCatalog({ bundledDir, source }: { bundledDir: string; source: string })

// 25 · Keep · preserve behavior at the applicable shared boundary.
export function readSourceSkill({ bundledDir, source, root, row }: {
  bundledDir: string; source: string; root: string; row: z.output<typeof entry>;
})

// 40 · Keep · shared data or error contract used by the listed surface.
export type ImportedSourceSkill = ReturnType<typeof readSourceSkill>;
```

- `skillSourceCatalog` has a return site at `features/extensions/src/adapters/skills/source.ts:22` with `root`, `name`, `entries`.
- `readSourceSkill` has a return site at `features/extensions/src/adapters/skills/source.ts:35` with `skill`, `capabilities`, `body`, `row`, `notices`.

#### 3. What stays in DIFM

Expose `SkillInstallPublisher` accepting staged package directory and imported metadata. DIFM injects its catalog source registry, manifest namespace, installed/bundled queries, selected-skill prompt wording, capability review/engine restrictions and `PluginPackages.installImported` adapter. The stage directory only lives during the publisher call. Keep the ID formatter, temporary prefix, keyword command names and manifest extension key in the host. The 80-character check currently occurs after directory creation and before the cleanup guard. Move validation ahead of staging or extend the guard to manifest construction (`features/extensions/src/adapters/skills/package.ts:14-44`).

#### 4. Dependencies

Manifest sources `features/extensions/package.json`.

- Jini imports none in the scoped sources.
- Third-party/runtime `yaml`, `zod`. Native modules `node:fs`, `node:fs/promises`, `node:os`, `node:path`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `features/extensions/src/adapters/failures.ts`
- `features/extensions/src/adapters/plugins/packages.ts`
- `features/extensions/src/adapters/plugins/search-metadata.ts`
- `features/extensions/src/core/skills/tool-map.ts`

#### 5. Edge cases

Discover via source catalog and AND-filter lowercase words against name, description, category and tags. Bad frontmatter/missing source yields unsupported with a report; unknown skill throws. Only `works` or `needs capability` can install. A bounded deterministic `skill-${source}-${skill}` ID, semver fallback, SKILL.md + notices, capability/prerequisite/platform metadata and empty initial grants must survive publishing. The existing finally removes the stage after file preparation or publisher success or failure. Cover earlier setup failures in the proposed hook too. Enabled imported skills require all grants and precede enabled bundled selection. `/skill` is recognized only at the start, enforces slug vocabulary and length, and fails closed without required scoped commands (`features/extensions/src/adapters/skills/service.ts:7-108`, `features/extensions/src/adapters/skills/package.ts:13-44`). Preserve YAML limits and source catalog entry validation, apply bundled mapping and declared capabilities, merge inferred tool capabilities with the catalog, and keep host platform/prerequisite checks. Command search uses the configured agent PATH when present, otherwise the system path. Consider absolute directories only. Require executable access on POSIX and try .EXE/.COM for extensionless commands on Windows. A granted file operation still refuses paths inside protected app data, key/database names, symlinks and multiply-linked files; normalize macOS NFD and Windows case before rooted checks (`features/extensions/src/adapters/skills/compatibility.ts:7-63`, `features/extensions/src/adapters/skills/frontmatter.ts:1-37`, `features/extensions/src/adapters/skills/file-policy.ts:5-96`, `features/extensions/src/adapters/skills/source.ts:9-40`).

#### 6. Existing tests

`development/tool-coverage/behavior-e.test.mjs:597,620,653` checks compatibility, exact reviewed import, and capability-bound file/terminal use. Keep host tool approval and allowed operations in DIFM; port package staging, cleanup, metadata and granted-vs-ungranted cases.

#### 7. Deleted afterwards

Remove shared implementations in `features/extensions/src/adapters/skills/{package,compatibility,frontmatter,file-policy,service,source}.ts` after replacing with Jini plus a DIFM source/catalog and `installImported` shim. Keep DIFM source catalog and bundle notices in host assets.

Import and re-export sites to update for moved symbols.

- `features/extensions/src/adapters/index.ts:41,42,43,44,45,46`
- `features/extensions/src/adapters/plugins/package-install.ts:2`
- `features/extensions/src/adapters/plugins/packages.ts:6`
- `features/extensions/src/adapters/plugins/registry.ts:1`
- `features/extensions/src/tools/skills/access.ts:14,15,16`
- `features/extensions/src/tools/skills/imports.ts:5,6`

- `features/extensions/src/adapters/plugins/packages.ts`. Inject the existing installImported operation into the publisher.

#### 8. Size and risk

**M**. Host registry publication and exact grant semantics.

### B6 Plugin archive entry stream

#### 1. Source

**175 non-test lines** across 2 files.

- `features/extensions/src/adapters/plugins/agent-packages.ts:1-150`
- `features/extensions/src/adapters/plugins/archive.ts:1-25`

#### 2. Public surface to keep

Suggested archive reader surface

```ts
interface PluginArchiveEntry {
  path: string;
  kind: 'file' | 'directory';
  uncompressedSize: number;
  externalFileAttributes?: number;
  versionMadeBy?: number;
}
interface PluginArchiveEntryStream {
  entries(): AsyncIterable<PluginArchiveEntry>;
  open(entry: PluginArchiveEntry): Promise<AsyncIterable<Uint8Array>>;
  close(): void | Promise<void>;
}
type OpenPluginArchive = (input: { archive: Uint8Array; signal?: AbortSignal }) =>
  Promise<PluginArchiveEntryStream>;
```

Both enumeration and install consume the same adapter so path, type and size decisions cannot diverge. Preserve opaque identity of the underlying entry even after path normalization. Reject special entries before any entry stream is opened and close on early exit or parse failure.

**`features/extensions/src/adapters/plugins/agent-packages.ts`**

```ts
// 20 · Drop · DIFM lifecycle configuration; switch its file/list/install reader to the shared entry stream.
export function bindAgentPackages({ userData }: { userData: string })

// 58 · Keep · portable server admission with host manifest namespace and OAuth/local executable policy as inputs.
export function readAgentPackageServers({ files, id }: { files: ReadonlyMap<string, Buffer>; id: string }, { namespace = 'difm', bundled = false, localDirectory }: { namespace?: string; bundled?: boolean; localDirectory?: string } = {}): PluginServerRecord[]
```

- `bindAgentPackages` has a return site at `features/extensions/src/adapters/plugins/agent-packages.ts:31` with `rank`, `pack`, `files`, `load`, `remove`.

**`features/extensions/src/adapters/plugins/archive.ts`**

```ts
// 25 · Rename · openPluginArchive with the injectable PluginArchiveEntryStream contract.
export const archiveReader = createYauzlAgentPluginArchiveReader({ yauzl: guarded })
```

#### 3. What stays in DIFM

Expose a `PluginArchiveEntryStream` port consumable by both archive listing and lifecycle install, using the same validated entry source. DIFM supplies ZIP vs bundled source reader selection, `DIFMPKG1\n` packed archive format, workspace/namespace/layout, pointer formatter, lock/effects, and plugin MCP source approvals.

#### 4. Dependencies

Manifest sources `features/extensions/package.json`.

- Jini imports `@jini-ai/agent-plugins/lifecycle`, `@jini-ai/agent-plugins/lifecycle/yauzl`, `@jini-ai/node-adapters/agent-plugins`, `@jini-ai/platform/fs`, `@jini-ai/platform/fs/file-lock`, `@jini-ai/plugins/host/node`.
- Third-party/runtime `yauzl`. Native modules `node:crypto`, `node:path`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `features/extensions/src/adapters/failures.ts`
- `features/extensions/src/adapters/plugins/bundled-stdio.ts`
- `features/extensions/src/adapters/plugins/contributions.ts`
- `features/extensions/src/adapters/plugins/credential-declarations.ts`

#### 5. Edge cases

Accept a lazy iterable with entry metadata, an opener returning a stream for an admitted file, and a close/dispose effect; wire to yauzl eachEntry, openReadStreamPromise and close. Reject Unix origin 3 entries whose upper mode nibble is neither unspecified, regular nor directory (including links), before directory spelling/normalization; preserve library path and size validation. The guard delegates opening and closing to the lifecycle reader. Require cleanup on abandoned iteration in the proposed stream. Listing and install use the same reader selection, with the bundled reader separate from ZIP. The bundle byte hash and previewOnly are passed to installation and superseded revisions are retained. For portable stdio reject cwd or populated env. A bundled local entry needs `node`, no cwd or populated env and exactly one root `./<name>.mjs` argument present in the archive (`features/extensions/src/adapters/plugins/archive.ts:4-25`, `features/extensions/src/adapters/plugins/agent-packages.ts:18-41,49-150`).

#### 6. Existing tests

`features/extensions/src/testing/folder-package.test.ts:38` exercises portable ZIP round trip including UTF-8 entry names. `development/tool-coverage/behavior-e.test.mjs:505` binds archive preview to reviewed install. Move archive-specific fixture and add early-failure/close, links/special entries and stream-vs-list parity coverage; keep reviewed host install scenario.

#### 7. Deleted afterwards

Remove `features/extensions/src/adapters/plugins/archive.ts` once the guard and stream bindings are in Jini. Keep `agent-packages.ts` as host lifecycle/metadata composition with Jini imports replacing the local reader and duplicated portable server admission rules only when those rules are available.

Import and re-export sites to update for moved symbols.

- `features/extensions/src/adapters/index.ts:13,14`
- `features/extensions/src/adapters/plugins/bundled-catalog.ts:8`
- `features/extensions/src/adapters/plugins/package-install.ts:8`
- `features/extensions/src/adapters/plugins/packages.ts:11`
- `features/extensions/src/adapters/plugins/regular-packages.ts:6`

- `features/extensions/src/adapters/plugins/agent-packages.ts`. Inject the same typed stream factory for list and lifecycle install.

Also migrate or retarget these consumers and source checks.

- `features/extensions/src/adapters/plugins/setup-status.test.ts:4`

#### 8. Size and risk

**M**. Stream lifecycle, archive validation and bundled/unbundled distinction.

## Group C · Additional 12-17 moves

For C01–C06 use the C07 `ChannelAdapter` contract at `features/messaging-notify/src/core/messaging/ports.ts:22-31`. Adapt MCP `channel_receive` to optional `poll`, `channel_deliver` to `send`, and provider shutdown to optional `stopPolling`. Webhook and attachment capabilities are optional. Audio loading is separate. The provider exports below have their own argument lists. Keep catalog IDs, credential names and pairing settings out of the generic adapter.

**Bundled plugins, including B4.** Local directories with manifests are staged by `apps/desktop/scripts/bundle-agent-plugins.ts:91-97,136-140`. The loader enumerates those directories independently of the explicit upstream entries in `plugins/agent/catalog.json`. Adding an upstream entry leaves local discovery in place. Switch both together. The loader resolves the upstream ID, validates the preview and version and checks replacement eligibility before publishing contributions (`features/extensions/src/adapters/plugins/bundled-catalog.ts:17-38,41-68`). Keep the manifest ID, server and tool names, stdio boundary, notices, install defaults and approval policy compatible. Confirm how the upstream namespace affects existing references.

Follow package initialization through `features/extensions/src/adapters/plugins/packages.ts:107-110,135` and `apps/desktop/src/main/composition/bridges/extensions-adapters.ts:32-33`. The resolver uses the manifest ID as an export of `@jini-ai/agent-plugins` (`apps/desktop/src/main/plugins/bundled-catalog.ts:4-7`). Local directory names can differ. A local wrapper that still owns a manifest needs only the portable implementation. Keep it out of the upstream catalog until the whole bundle moves.

### C01 Slack connector

#### 1. Source

**312 non-test lines** across 7 files.

- `plugins/agent/slack/inbox.mjs:1-18`
- `plugins/agent/slack/mcp.json:1-12`
- `plugins/agent/slack/plugin.json:1-53`
- `plugins/agent/slack/rpc.mjs:1-40`
- `plugins/agent/slack/server.mjs:1-13`
- `plugins/agent/slack/skills/channel-setup/SKILL.md:1-13`
- `plugins/agent/slack/slack.mjs:1-163`

#### 2. Public surface to keep

**`plugins/agent/slack/inbox.mjs`**

```js
// 1 · Keep · preserve behavior at the applicable shared boundary.
export function createInbox()
```

- `createInbox` has a return site at `plugins/agent/slack/inbox.mjs:4` with `push`, `read`.

**`plugins/agent/slack/rpc.mjs`**

```js
// 3 · Keep · preserve the stdio tool contract via one shared RPC runner with equivalent schemas, cancellation and shutdown.
export function serve(tools, close = () => {})
```

**`plugins/agent/slack/server.mjs`**

- **Keep** `channel_inspect` at `plugins/agent/slack/server.mjs:9` to preserve the executable protocol. Input schema `args()`.
- **Keep** `channel_receive` at `plugins/agent/slack/server.mjs:10` to preserve the executable protocol. Input schema `args({ cursor: { type: 'integer' } })`.
- **Keep** `channel_deliver` at `plugins/agent/slack/server.mjs:11` to preserve the executable protocol. Input schema `args({ peer: { type: 'object' }, text: { type: 'string' }, requestReply: { type: 'boolean' }, context: { type: 'string' } }, ['peer', 'text'])`.

**`plugins/agent/slack/slack.mjs`**

```js
// 49 · Keep · preserve behavior at the applicable shared boundary.
export async function inspect({ credential }, signal)

// 136 · Keep · preserve behavior at the applicable shared boundary.
export function receive({ credential, cursor })

// 141 · Keep · preserve behavior at the applicable shared boundary.
export function close()

// 146 · Keep · preserve behavior at the applicable shared boundary.
export async function deliver({ credential, peer, text, context }, signal)
```

- `deliver` has a return site at `plugins/agent/slack/slack.mjs:162` with `kind`.

#### 3. What stays in DIFM

Adapt the provider’s inspect, receive, deliver and close functions to `ChannelAdapter`. DIFM owns `slack` install/default state, vault references, channel allowlists/approved peers and help text.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:readline`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Keep `channel_inspect`, `channel_receive`, `channel_deliver` and shutdown. Check bot/app credentials separately, Slack ID shape and workspace identity; require a Slack-owned secure socket URL. Acknowledge Socket Mode envelopes and buffer approved message shapes only, ignoring edits/bot/self messages. Reconnect with backoff and preserve monotonic cursor and account scoping. Deliver to an addressed peer with approved thread timestamp; 8 s HTTP and 12 s socket open, plus confirmed-no-effect on rate limit, permanent-failure on rejected input/auth, delivered only with an accepted timestamp, uncertain otherwise (`plugins/agent/slack/slack.mjs:3-58,60-141,143-163`).

The in-process inbox holds 200 messages, drops the oldest on overflow, removes acknowledged entries and returns up to eight without consuming them (`plugins/agent/slack/inbox.mjs:1-18`). Keep peer approval and localized errors in DIFM. Preserve C07’s delivery outcomes `delivered`, `confirmed-no-effect`, `permanent-failure` and `uncertain`. Keep provider polling state distinct from C07’s account cursor.

#### 6. Existing tests

`development/tool-coverage/behavior-f.test.mjs:293` is host pairing and delivery policy. Keep it in DIFM; provider transport-specific cases were not located.

#### 7. Deleted afterwards

Remove `plugins/agent/slack/` after switching the import or executable entry and moving the portable tests.

The local executable is selected at `plugins/agent/slack/mcp.json:8`. Follow the Group C bundle steps. Add an upstream entry to `plugins/agent/catalog.json` for the manifest ID and stop staging the local directory in the same migration. Retain host contributions and approval wiring.

#### 8. Size and risk

**M**. Socket Mode reconnect and threaded reply fidelity.

### C02 Discord connector

#### 1. Source

**344 non-test lines** across 7 files.

- `plugins/agent/discord/discord.mjs:1-195`
- `plugins/agent/discord/inbox.mjs:1-18`
- `plugins/agent/discord/mcp.json:1-12`
- `plugins/agent/discord/plugin.json:1-53`
- `plugins/agent/discord/rpc.mjs:1-40`
- `plugins/agent/discord/server.mjs:1-13`
- `plugins/agent/discord/skills/channel-setup/SKILL.md:1-13`

#### 2. Public surface to keep

**`plugins/agent/discord/discord.mjs`**

```js
// 30 · Keep · preserve behavior at the applicable shared boundary.
export async function inspect({ credential }, signal)

// 168 · Keep · preserve behavior at the applicable shared boundary.
export function receive({ credential, cursor })

// 173 · Keep · preserve behavior at the applicable shared boundary.
export function close()

// 175 · Keep · preserve behavior at the applicable shared boundary.
export async function deliver({ credential, peer, text, context }, signal)
```

- `deliver` has a return site at `plugins/agent/discord/discord.mjs:194` with `kind`.

**`plugins/agent/discord/inbox.mjs`**

```js
// 1 · Keep · preserve behavior at the applicable shared boundary.
export function createInbox()
```

- `createInbox` has a return site at `plugins/agent/discord/inbox.mjs:4` with `push`, `read`.

**`plugins/agent/discord/rpc.mjs`**

```js
// 3 · Keep · preserve the stdio tool contract via one shared RPC runner with equivalent schemas, cancellation and shutdown.
export function serve(tools, close = () => {})
```

**`plugins/agent/discord/server.mjs`**

- **Keep** `channel_inspect` at `plugins/agent/discord/server.mjs:9` to preserve the executable protocol. Input schema `args()`.
- **Keep** `channel_receive` at `plugins/agent/discord/server.mjs:10` to preserve the executable protocol. Input schema `args({ cursor: { type: 'integer' } })`.
- **Keep** `channel_deliver` at `plugins/agent/discord/server.mjs:11` to preserve the executable protocol. Input schema `args({ peer: { type: 'object' }, text: { type: 'string' }, requestReply: { type: 'boolean' }, context: { type: 'string' } }, ['peer', 'text'])`.

#### 3. What stays in DIFM

Expose `ChannelAdapter` with `GatewaySocket`, credential probe, receive, send and teardown; DIFM supplies `discord` contribution, approval/recipient configuration and vault.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:readline`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Keep the channel inspect/receive/deliver MCP names. Validate IDs as snowflakes; validate secure gateway/resume URL; identify or resume using sequence, heartbeat timeouts and close-code handling. Admit eligible configured channel or DM events and ignore bots or wrong audience. Receive reads buffered arrivals after the acknowledged cursor. Send replies through REST with allowed_mentions suppressed, scoped reference where present, 8 s request cancel and rate-limit, rejection, accepted-ID and uncertain outcomes (`plugins/agent/discord/discord.mjs:3-195`).

The in-process inbox holds 200 messages, drops the oldest on overflow, removes acknowledged entries and returns up to eight without consuming them (`plugins/agent/discord/inbox.mjs:1-18`). Keep peer approval and localized errors in DIFM. Preserve C07’s delivery outcomes `delivered`, `confirmed-no-effect`, `permanent-failure` and `uncertain`. Keep provider polling state distinct from C07’s account cursor.

#### 6. Existing tests

Keep the shared `development/tool-coverage/behavior-f.test.mjs:293` host channel test. No focused gateway integration was located.

#### 7. Deleted afterwards

Remove `plugins/agent/discord/` after switching the import or executable entry and moving the portable tests.

The local executable is selected at `plugins/agent/discord/mcp.json:8`. Follow the Group C bundle steps. Add an upstream entry to `plugins/agent/catalog.json` for the manifest ID and stop staging the local directory in the same migration. Retain host contributions and approval wiring.

#### 8. Size and risk

**M**. Gateway resume, heartbeat and message dedupe.

### C03 Signal connector

#### 1. Source

**260 non-test lines** across 7 files.

- `plugins/agent/signal/inbox.mjs:1-18`
- `plugins/agent/signal/mcp.json:1-12`
- `plugins/agent/signal/plugin.json:1-52`
- `plugins/agent/signal/rpc.mjs:1-40`
- `plugins/agent/signal/server.mjs:1-13`
- `plugins/agent/signal/signal.mjs:1-114`
- `plugins/agent/signal/skills/channel-setup/SKILL.md:1-11`

#### 2. Public surface to keep

**`plugins/agent/signal/inbox.mjs`**

```js
// 1 · Keep · preserve behavior at the applicable shared boundary.
export function createInbox()
```

- `createInbox` has a return site at `plugins/agent/signal/inbox.mjs:4` with `push`, `read`.

**`plugins/agent/signal/rpc.mjs`**

```js
// 3 · Keep · preserve the stdio tool contract via one shared RPC runner with equivalent schemas, cancellation and shutdown.
export function serve(tools, close = () => {})
```

**`plugins/agent/signal/server.mjs`**

- **Keep** `channel_inspect` at `plugins/agent/signal/server.mjs:9` to preserve the executable protocol. Input schema `args()`.
- **Keep** `channel_receive` at `plugins/agent/signal/server.mjs:10` to preserve the executable protocol. Input schema `args({ cursor: { type: 'integer' } })`.
- **Keep** `channel_deliver` at `plugins/agent/signal/server.mjs:11` to preserve the executable protocol. Input schema `args({ peer: { type: 'object' }, text: { type: 'string' }, requestReply: { type: 'boolean' }, context: { type: 'string' } }, ['peer', 'text'])`.

**`plugins/agent/signal/signal.mjs`**

```js
// 45 · Keep · preserve behavior at the applicable shared boundary.
export async function inspect({ credential }, signal)

// 74 · Keep · preserve behavior at the applicable shared boundary.
export async function receive({ credential, cursor }, signal)

// 97 · Keep · preserve behavior at the applicable shared boundary.
export async function deliver({ credential, peer, text }, signal)
```

- `receive` has a return site at `plugins/agent/signal/signal.mjs:94` with `updates`, `problem`.
- `deliver` has a return site at `plugins/agent/signal/signal.mjs:113` with `kind`.

#### 3. What stays in DIFM

Expose `ChannelAdapter` and injected signal-cli endpoint/transport. DIFM retains account linking, vault and selection/peer authorization plus Signal setup copy.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:readline`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Keep inspect/receive/deliver MCP tools. Allow HTTPS origins and restrict HTTP to loopback. Reject URL credentials, query, fragment or non-root path. Probe the linked number or ACI in normal or native mode. Receive normalizes contact/ACI and rejects irrelevant/non-text envelopes. Give inbox entries a local monotonic cursor and poll only when the buffer is empty and the two-second delay has elapsed (eight seconds after problems). HTTP requests combine cancellation with 12 s, and an uncertain send must stay distinguishable from rejected delivery (`plugins/agent/signal/signal.mjs:3-114`).

The in-process inbox holds 200 messages, drops the oldest on overflow, removes acknowledged entries and returns up to eight without consuming them (`plugins/agent/signal/inbox.mjs:1-18`). Keep peer approval and localized errors in DIFM. Preserve C07’s delivery outcomes `delivered`, `confirmed-no-effect`, `permanent-failure` and `uncertain`. Keep provider polling state distinct from C07’s account cursor.

#### 6. Existing tests

Keep host pairing coverage in `development/tool-coverage/behavior-f.test.mjs:293`. No isolated signal-cli test was located.

#### 7. Deleted afterwards

Remove `plugins/agent/signal/` after switching the import or executable entry and moving the portable tests.

The local executable is selected at `plugins/agent/signal/mcp.json:8`. Follow the Group C bundle steps. Add an upstream entry to `plugins/agent/catalog.json` for the manifest ID and stop staging the local directory in the same migration. Retain host contributions and approval wiring.

#### 8. Size and risk

**M**. Local signal-cli compatibility and delivery ambiguity.

### C04 WhatsApp connector

#### 1. Source

**348 non-test lines** across 8 files.

- `plugins/agent/whatsapp/audio.mjs:1-47`
- `plugins/agent/whatsapp/mcp.json:1-12`
- `plugins/agent/whatsapp/plugin.json:1-50`
- `plugins/agent/whatsapp/rpc.mjs:1-40`
- `plugins/agent/whatsapp/server.mjs:1-17`
- `plugins/agent/whatsapp/skills/channel-setup/SKILL.md:1-12`
- `plugins/agent/whatsapp/webhook.mjs:1-69`
- `plugins/agent/whatsapp/whatsapp.mjs:1-101`

#### 2. Public surface to keep

**`plugins/agent/whatsapp/audio.mjs`**

```js
// 28 · Keep · preserve behavior at the applicable shared boundary.
export async function loadAudio({ mediaId: id, credential }, signal)
```

- `loadAudio` has a return site at `plugins/agent/whatsapp/audio.mjs:46` with `mime`, `base64`.

**`plugins/agent/whatsapp/rpc.mjs`**

```js
// 3 · Keep · preserve the stdio tool contract via one shared RPC runner with equivalent schemas, cancellation and shutdown.
export function serve(tools)
```

**`plugins/agent/whatsapp/server.mjs`**

- **Keep** `channel_inspect` at `plugins/agent/whatsapp/server.mjs:11` to preserve the executable protocol. Input schema `args()`.
- **Keep** `channel_webhook` at `plugins/agent/whatsapp/server.mjs:12` to preserve the executable protocol. Input schema `args({ request: { type: 'object' } }, ['request'])`.
- **Keep** `channel_attach` at `plugins/agent/whatsapp/server.mjs:13` to preserve the executable protocol. Input schema `args({ peer: { type: 'object' }, attachment: { type: 'object' } }, ['peer', 'attachment'])`.
- **Keep** `channel_audio` at `plugins/agent/whatsapp/server.mjs:14` to preserve the executable protocol. Input schema `args({ mediaId: { type: 'string' } }, ['mediaId'])`.
- **Keep** `channel_deliver` at `plugins/agent/whatsapp/server.mjs:15` to preserve the executable protocol. Input schema `args({ peer: { type: 'object' }, text: { type: 'string' }, requestReply: { type: 'boolean' } }, ['peer', 'text'])`.

**`plugins/agent/whatsapp/webhook.mjs`**

```js
// 38 · Keep · preserve behavior at the applicable shared boundary.
export function webhook({ credential, request })
```

- `webhook` has a return site at `plugins/agent/whatsapp/webhook.mjs:68` with `status`, `messages`, `receipts`.

**`plugins/agent/whatsapp/whatsapp.mjs`**

```js
// 2 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const phoneId = /^[1-9]\d{0,30}$/u

// 3 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const recipientId = /^[1-9]\d{3,19}$/u

// 4 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const mediaId = /^[1-9]\d{0,30}$/u

// 5 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const messageId = /^wamid\.[A-Za-z0-9_+\/=-]{1,122}$/u

// 7 · Keep · preserve behavior at the applicable shared boundary.
export function readCredential(credential)

// 27 · Keep · preserve behavior at the applicable shared boundary.
export async function inspect({ credential }, signal)

// 66 · Keep · preserve behavior at the applicable shared boundary.
export async function deliver({ credential, peer, text }, signal)

// 74 · Keep · preserve behavior at the applicable shared boundary.
export async function attach({ credential, peer, attachment }, signal)
```

#### 3. What stays in DIFM

Expose `ChannelAdapter`, signed `WebhookRequest`, voice loader and binary attachment sender. DIFM owns verification/credential persistence, listening settings, approved-peer mapping, voice transcription and pairing UX.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:crypto`, `node:readline`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Keep inspect, webhook, attachment, audio and deliver MCP operations. GET verifies challenge/token; POST uses original request bytes for signature verification and normalizes text, audio refs and delivery receipts for the configured account. Reject malformed/invalid signatures or JSON and cap webhook batch at 50 messages and 100 receipts. Cloud sends use validated peer, attachment format and size; classify rejected vs uncertain results. Audio resolve and fetch is limited to 2 MiB, server-declared allowed MIME, approved media origin, and abort/deadline without redirects (`plugins/agent/whatsapp/{webhook,whatsapp,audio}.mjs`; ranges above).

Keep peer approval and localized errors in DIFM. Preserve C07’s delivery outcomes `delivered`, `confirmed-no-effect`, `permanent-failure` and `uncertain`. Webhook delivery uses message and receipt arrays. There is no poll cursor.

#### 6. Existing tests

Keep platform-independent webhook routing, paired peers and delivery assertions from `features/messaging-notify/test/messaging.test.mjs` and `development/tool-coverage/behavior-f.test.mjs:293` at the host boundary. No Cloud fixture was located for the provider audio fetch.

#### 7. Deleted afterwards

Remove `plugins/agent/whatsapp/` after switching the import or executable entry and moving the portable tests.

The local executable is selected at `plugins/agent/whatsapp/mcp.json:8`. Follow the Group C bundle steps. Add an upstream entry to `plugins/agent/catalog.json` for the manifest ID and stop staging the local directory in the same migration. Retain host contributions and approval wiring.

#### 8. Size and risk

**M**. Webhook authenticity, tenant scoping and bounded media.

### C05 Telegram connector

#### 1. Source

**344 non-test lines** across 8 files.

- `plugins/agent/telegram/audio.mjs:1-39`
- `plugins/agent/telegram/mcp.json:1-12`
- `plugins/agent/telegram/plugin.json:1-49`
- `plugins/agent/telegram/rpc.mjs:1-40`
- `plugins/agent/telegram/server.mjs:1-17`
- `plugins/agent/telegram/skills/channel-setup/SKILL.md:1-6`
- `plugins/agent/telegram/telegram-message.mjs:1-46`
- `plugins/agent/telegram/telegram.mjs:1-135`

#### 2. Public surface to keep

**`plugins/agent/telegram/audio.mjs`**

```js
// 26 · Keep · preserve behavior at the applicable shared boundary.
export function bindAudio({ call, fetch, timeout })
```

**`plugins/agent/telegram/rpc.mjs`**

```js
// 3 · Keep · preserve the stdio tool contract via one shared RPC runner with equivalent schemas, cancellation and shutdown.
export function serve(tools)
```

**`plugins/agent/telegram/server.mjs`**

- **Keep** `channel_inspect` at `plugins/agent/telegram/server.mjs:11` to preserve the executable protocol. Input schema `args`.
- **Keep** `channel_receive` at `plugins/agent/telegram/server.mjs:12` to preserve the executable protocol. Input schema `args`.
- **Keep** `channel_attach` at `plugins/agent/telegram/server.mjs:13` to preserve the executable protocol. Input schema `{ ...args, properties: { ...args.properties, attachment: { type: 'object' } }, required: ['credential', 'peer', 'attachment'] }`.
- **Keep** `channel_audio` at `plugins/agent/telegram/server.mjs:15` to preserve the executable protocol. Input schema `{ ...args, required: ['credential', 'mediaId'] }`.
- **Keep** `channel_deliver` at `plugins/agent/telegram/server.mjs:16` to preserve the executable protocol. Input schema `args`.

**`plugins/agent/telegram/telegram-message.mjs`**

```js
// 1 · Keep · preserve behavior at the applicable shared boundary.
export function record({ value })

// 4 · Keep · preserve behavior at the applicable shared boundary.
export function telegramId({ value })

// 37 · Keep · preserve behavior at the applicable shared boundary.
export function parseUpdate({ value })
```

- `parseUpdate` has a return site at `plugins/agent/telegram/telegram-message.mjs:45` with `cursor`, `at`, `message`.

**`plugins/agent/telegram/telegram.mjs`**

```js
// 11 · Keep · shared data or error contract used by the listed surface.
export class TelegramError extends Error {
  reason;
  status;
  constructor({ reason, status })
}

// 132 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createTelegramAdapter(ports)
```

- `createTelegramAdapter` has a return site at `plugins/agent/telegram/telegram.mjs:134` with `inspect`, `poll`, `send`, `attach`, `loadAudio`.

#### 3. What stays in DIFM

Inject fetch and timeout through the Telegram factory’s ports and the common `ChannelAdapter` with attachments/audio. DIFM supplies token storage, connector enablement, paired conversation mapping and UI copy.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:readline`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Use the bot token on the Telegram endpoint with timeout/abort and no redirects. Probe getMe and webhook configuration; poll getUpdates with offset cursor + 1, long poll 8 s, limit 50 and message-only updates. Sort deduplicated updates by update ID and process private messages with exact reply address. Keep cursor progress for ignored updates, private text and voice handling, and the 2 MiB voice cap with type and path checks. Enforce token syntax. The host must authorize the peer before dispatch. Text send checks the returned message ID and chat ID and treats mismatches as uncertain. Request budgets are 13 seconds for polling, 20 for multipart and six otherwise (`plugins/agent/telegram/telegram.mjs:27-135`, `plugins/agent/telegram/telegram-message.mjs:14-46`, `plugins/agent/telegram/audio.mjs:1-39`). Keep MCP inspect, receive, attach, audio and deliver names.

Keep peer approval and localized errors in DIFM. Preserve C07’s delivery outcomes `delivered`, `confirmed-no-effect`, `permanent-failure` and `uncertain`. Keep provider polling state distinct from C07’s account cursor.

#### 6. Existing tests

`development/tool-coverage/behavior-f.test.mjs:293-348` uses Telegram as the other channel in receipt and pairing isolation assertions. Retain that host case. Use a fake fetch for provider protocol coverage.

#### 7. Deleted afterwards

Remove `plugins/agent/telegram/` after switching the import or executable entry and moving the portable tests.

The local executable is selected at `plugins/agent/telegram/mcp.json:8`. Follow the Group C bundle steps. Add an upstream entry to `plugins/agent/catalog.json` for the manifest ID and stop staging the local directory in the same migration. Retain host contributions and approval wiring.

#### 8. Size and risk

**M**. Bot offset and media path/type validation.

### C06 Email connector

#### 1. Source

**433 non-test lines** across 8 files.

- `plugins/agent/email/email.mjs:1-163`
- `plugins/agent/email/inbox.mjs:1-18`
- `plugins/agent/email/mail-message.mjs:1-117`
- `plugins/agent/email/mcp.json:1-12`
- `plugins/agent/email/plugin.json:1-53`
- `plugins/agent/email/rpc.mjs:1-40`
- `plugins/agent/email/server.mjs:1-13`
- `plugins/agent/email/skills/channel-setup/SKILL.md:1-17`

#### 2. Public surface to keep

**`plugins/agent/email/email.mjs`**

```js
// 67 · Keep · preserve behavior at the applicable shared boundary.
export async function inspect({ credential }, signal)

// 114 · Keep · preserve behavior at the applicable shared boundary.
export async function receive({ credential, cursor }, signal)

// 137 · Keep · preserve behavior at the applicable shared boundary.
export async function deliver({ credential, peer, text, context }, signal)
```

- `receive` has a return site at `plugins/agent/email/email.mjs:126` with `updates`, `problem`.
- `deliver` has a return site at `plugins/agent/email/email.mjs:162` with `kind`.

**`plugins/agent/email/inbox.mjs`**

```js
// 1 · Keep · preserve behavior at the applicable shared boundary.
export function createInbox()
```

- `createInbox` has a return site at `plugins/agent/email/inbox.mjs:4` with `push`, `read`.

**`plugins/agent/email/mail-message.mjs`**

```js
// 6 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const hostname = (value) => …

// 8 · Keep · preserve behavior at the applicable shared boundary.
export function address(value)

// 15 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const messageId = (value) => …

// 82 · Keep · preserve behavior at the applicable shared boundary.
export async function incoming({ source, internalDate }, config)

// 108 · Keep · preserve behavior at the applicable shared boundary.
export function replyHeaders(context)
```

- `incoming` has a return site at `plugins/agent/email/mail-message.mjs:98` with `chatId`, `userId`, `text`, `...parent && parent.length <= 128 ? { replyTo: { userId: config.address, messageId: parent } } : {}`, `event`.
- `replyHeaders` has a return site at `plugins/agent/email/mail-message.mjs:113` with `subject`, `inReplyTo`, `references`.

**`plugins/agent/email/rpc.mjs`**

```js
// 3 · Keep · preserve the stdio tool contract via one shared RPC runner with equivalent schemas, cancellation and shutdown.
export function serve(tools, close = () => {})
```

**`plugins/agent/email/server.mjs`**

- **Keep** `channel_inspect` at `plugins/agent/email/server.mjs:9` to preserve the executable protocol. Input schema `args()`.
- **Keep** `channel_receive` at `plugins/agent/email/server.mjs:10` to preserve the executable protocol. Input schema `args({ cursor: { type: 'integer' } })`.
- **Keep** `channel_deliver` at `plugins/agent/email/server.mjs:11` to preserve the executable protocol. Input schema `args({ peer: { type: 'object' }, text: { type: 'string' }, requestReply: { type: 'boolean' }, context: { type: 'string' } }, ['peer', 'text'])`.

#### 3. What stays in DIFM

Expose `ChannelAdapter` plus an injectable IMAP/SMTP transport, credential parser and trust-domain configuration. DIFM keeps credential setup/default port UI, approved peer authority, privacy copy and plugin enablement.

#### 4. Dependencies

Manifest sources `plugins/agent/email/package.json`.

- Jini imports none in the scoped sources.
- Third-party/runtime `imapflow`, `mailparser`, `nodemailer`. Native modules `node:crypto`, `node:readline`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Use validated host/config, encrypted transport and TLS minimum 1.2. Probe INBOX and SMTP without sending. Read recent bounded messages up to 128 KiB each, select the newest 64 eligible UIDs and fetch batches of up to 8, reset the IMAP starting UID on UIDVALIDITY change and advance the in-memory checkpoint separately from inbox acknowledgment. A 24-hour search precedes the incoming message time filter of five minutes past to one minute future. Parse plain text, single valid sender, trusted Authentication-Results, Message-ID, References/In-Reply-To and sanitized subject. Never let headers encode another destination. SMTP delivery uses 18 s with abort, separates definite refusal from uncertain and sets thread headers when safe (`plugins/agent/email/email.mjs:7-163`, `plugins/agent/email/mail-message.mjs:4-117`).

The in-process inbox holds 200 messages, drops the oldest on overflow, removes acknowledged entries and returns up to eight without consuming them (`plugins/agent/email/inbox.mjs:1-18`). Keep peer approval and localized errors in DIFM. Preserve C07’s delivery outcomes `delivered`, `confirmed-no-effect`, `permanent-failure` and `uncertain`. Keep provider polling state distinct from C07’s account cursor.

#### 6. Existing tests

No focused IMAP/SMTP suite was located. Keep `development/tool-coverage/behavior-f.test.mjs:293` in DIFM. Build transport-independent MIME/reply/cursor fixtures in Jini.

#### 7. Deleted afterwards

Remove `plugins/agent/email/` after switching the import or executable entry and moving the portable tests.

The local executable is selected at `plugins/agent/email/mcp.json:8`. Follow the Group C bundle steps. Add an upstream entry to `plugins/agent/catalog.json` for the manifest ID and stop staging the local directory in the same migration. Retain host contributions and approval wiring.

#### 8. Size and risk

**L**. TLS, authenticated sender parsing and UID validity.

### C07 Messaging routing and persistence

#### 1. Source

**898 non-test lines** across 10 files.

- `features/messaging-notify/src/adapters/messaging-webhook.ts:1-121`
- `features/messaging-notify/src/adapters/messaging.ts:1-190`
- `features/messaging-notify/src/adapters/messaging/messaging-migration.ts:1-26`
- `features/messaging-notify/src/adapters/messaging/sqlite.ts:1-51`
- `features/messaging-notify/src/core/messaging/event-messages.ts:1-98`
- `features/messaging-notify/src/core/messaging/inbound.ts:1-53`
- `features/messaging-notify/src/core/messaging/outbound.ts:1-75`
- `features/messaging-notify/src/core/messaging/ports.ts:1-83`
- `features/messaging-notify/src/core/messaging/service.ts:1-158`
- `features/messaging-notify/src/core/messaging/webhook.ts:1-43`

#### 2. Public surface to keep

**`features/messaging-notify/src/adapters/messaging-webhook.ts`**

```ts
// 72 · Keep · preserve behavior at the applicable shared boundary.
export function bindWebhookListener(ports: ListenerPorts)

// Local types referenced by the signatures above
type ListenerPorts = {
  id: string; config: { port: number; signatureHeader: string }; active: () => boolean; signal: AbortSignal;
  report?: ChatFailureReporter;
  receive: (input: { request: WebhookRequest; signal: AbortSignal }) => Promise<WebhookResponse>;
};
```

- `bindWebhookListener` has a return site at `features/messaging-notify/src/adapters/messaging-webhook.ts:105` with `problem`, `stop`, `drain`.

**`features/messaging-notify/src/adapters/messaging.ts`**

```ts
// 146 · Keep · preserve behavior at the applicable shared boundary.
export function startDesktopMessaging<Audio extends NoteAudio>(ports: Ports<Audio>)

// Local types referenced by the signatures above
type Ports<Audio extends NoteAudio> = {
  db: DatabaseSync;
  listChannels: () => readonly Channel[];
  channelEnabled: (id: string) => boolean;
  openVault: (input: { id: string; binding: string }) => ChannelVault & { close: () => void; last4: () => string | null };
  openPlugin: (input: Pick<PluginChannel, 'server' | 'continuous' | 'attachments'> & { id: string; enabled: () => boolean; useWebhook: boolean }) =>
    ChannelAdapter & { loadAudio: (input: { mediaId: string; credential: string; signal: AbortSignal }) => Promise<Audio> };
  taskApprovals: ApprovalsPort;
  phone: Phone;
  receive: (input: IncomingText) => Promise<void>;
  usePhoneTasks: () => boolean;
  audio: VoiceAudio<Audio>;
  changed: () => void;
  report?: ChatFailureReporter;
};
type Channel = { id: string; name: string; config: PluginChannel; i18n?: PluginCatalogs };

type Phone = Pick<PhoneRunIngress, 'receive'> & {
  reviews: {
    isPending: (target: ApprovalTarget) => boolean;
    decide: (input: ApprovalTarget & { decision: Decision; pairingId: string }) => boolean;
  };
};
```

- `startDesktopMessaging` has a return site at `features/messaging-notify/src/adapters/messaging.ts:160` with `settings`, `credential`, `notifications`, `deliveryTargets`, `target`, `send`, `receipt`, `stop`, `drain`, `close`.

**`features/messaging-notify/src/adapters/messaging/messaging-migration.ts`**

```ts
// 3 · Keep · preserve behavior at the applicable shared boundary.
export function migrateMessaging({ db }: { db: Pick<DatabaseSync, 'exec'> })
```

**`features/messaging-notify/src/adapters/messaging/sqlite.ts`**

```ts
// 4 · Keep · preserve behavior at the applicable shared boundary.
export { migrateMessaging } from './messaging-migration.js';

// 49 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createSqliteMessagingStore(ports: Ports): MessagingStore

// Local types referenced by the signatures above
type Ports = { db: Pick<DatabaseSync, 'prepare'>; namespace?: string };
```

- `createSqliteMessagingStore` has a return site at `features/messaging-notify/src/adapters/messaging/sqlite.ts:50` with `...bindPairing(ports)`, `...bindCursor(ports)`, `...bindReplies(ports)`.

**`features/messaging-notify/src/core/messaging/event-messages.ts`**

```ts
// 5 · Keep · shared data or error contract used by the listed surface.
export type Sessions = { read: () => Session | undefined; activeChallenge: () => Challenge | undefined; consume: () => void };

// 6 · Keep · shared data or error contract used by the listed surface.
export type VoiceSession = { credential: string; signal: AbortSignal };

// 7 · Keep · shared data or error contract used by the listed surface.
export type ReceiveEventMessage = (input: {
  account: Account; message: ReceivedMessage; signal: AbortSignal; voiceSession?: VoiceSession;
}) => Promise<void>;

// 69 · Keep · preserve behavior at the applicable shared boundary.
export function bindEventMessages(ports: MessagingPorts & { sessions: Sessions; deliver: EventDelivery }): ReceiveEventMessage

// Local types referenced by the signatures above
type EventDelivery = (input: Outbound) => Promise<Delivery>;
```

**`features/messaging-notify/src/core/messaging/inbound.ts`**

```ts
// 3 · Keep · shared data or error contract used by the listed surface.
export type Challenge = { accountId: string; code: string; createdAt: number; expiresAt: number };

// 38 · Keep · preserve behavior at the applicable shared boundary.
export function bindInbound(ports: InboundPorts)

// 51 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function isApprovalReply(text: string)

// Local types referenced by the signatures above
type InboundPorts = Pick<MessagingPorts, 'store' | 'approvals' | 'now' | 'newId' | 'logIgnored' | 'pairingCommand'>;
```

**`features/messaging-notify/src/core/messaging/outbound.ts`**

```ts
// 3 · Keep · shared data or error contract used by the listed surface.
export type Outbound = {
  pairingId: string; text: string; approval?: ApprovalTarget; signal?: AbortSignal;
  reply?: { peer: Peer; context?: string };
};

// 7 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type SendResult = Delivery;

// 8 · Keep · shared data or error contract used by the listed surface.
export type Session = { account: Account; pairing: Pairing | undefined; signal: AbortSignal };

// 50 · Keep · preserve behavior at the applicable shared boundary.
export function bindOutbound(ports: SendPorts)

// 67 · Keep · preserve behavior at the applicable shared boundary.
export function bindAttachment(ports: SendPorts)

// Local types referenced by the signatures above
type SendPorts = MessagingPorts & { read: () => Session | undefined };
```

**`features/messaging-notify/src/core/messaging/ports.ts`**

```ts
// 3 · Keep · shared data or error contract used by the listed surface.
export type Peer = { chatId: string; userId: string };

// 4 · Keep · shared data or error contract used by the listed surface.
export type Account = { id: string; label: string };

// 5 · Keep · shared data or error contract used by the listed surface.
export type Pairing = Peer & { id: string; pairedAt: number };

// 6 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type ApprovalTarget = PhoneApprovalTarget;

// 7 · Keep · shared data or error contract used by the listed surface.
export type Decision = PhoneDecision;

// 8 · Keep · shared data or error contract used by the listed surface.
export type Delivery = PhoneDelivery;

// 9 · Keep · shared data or error contract used by the listed surface.
export type ChannelAttachment = PhoneAttachment;

// 10 · Keep · shared data or error contract used by the listed surface.
export type VoiceReference = { id: string; at: number };

// 14 · Keep · shared data or error contract used by the listed surface.
export type Incoming = { cursor: number; at?: number; message?: Message & { event?: MessageEvent } };

// 15 · Keep · shared data or error contract used by the listed surface.
export type ReceivedMessage = Message & MessageEvent;

// 16 · Keep · shared data or error contract used by the listed surface.
export type WebhookMessage = NonNullable<Incoming['message']> & { id: string; at: number };

// 17 · Keep · shared data or error contract used by the listed surface.
export type WebhookReceipt = { messageId: string; chatId: string; state: 'sent' | 'delivered' | 'read' | 'failed'; at: number };

// 18 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type WebhookRequest = { method: 'GET'; query: string } | { method: 'POST'; signature: string; body: string };

// 19 · Keep · shared data or error contract used by the listed surface.
export type WebhookResponse = { status: 200 | 400 | 403 | 413 | 503; body?: string };

// 20 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type WebhookResult = WebhookResponse & { messages?: WebhookMessage[]; receipts?: WebhookReceipt[] };

// 22 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface ChannelAdapter {
  inspect(input: { credential: string; signal: AbortSignal }): Promise<Account>;
  poll?(input: { credential: string; cursor?: number; signal: AbortSignal }): Promise<readonly Incoming[]>;
  stopPolling?(): void;
  webhook?(input: { credential: string; request: WebhookRequest; signal: AbortSignal }): Promise<WebhookResult>;
  attach?(input: { credential: string; peer: Peer; attachment: ChannelAttachment; signal: AbortSignal }): Promise<Delivery>;
  send(input: {
    credential: string; peer: Peer; text: string; requestReply: boolean; context?: string; signal: AbortSignal;
  }): Promise<Delivery>;
}

// 34 · Keep · shared data or error contract used by the listed surface.
export interface ChannelVault {
  account(input: Record<string, never>): Account | undefined;
  save(input: { account: Account; credential: string }): Promise<void>;
  open(input: { account: Account }): Promise<string | undefined>;
  remove(input: { account: Account }): Promise<void>;
}

// 41 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface MessagingStore {
  pairing(input: { accountId: string }): Pairing | undefined;
  pair(input: { accountId: string; pairing: Pairing }): void;
  unpair(input: { accountId: string }): void;
  cursor(input: { accountId: string; at: number }): number | undefined;
  advance(input: { accountId: string; cursor: number; at: number }): void;
  replyTarget(input: { pairingId: string; messageId: string; at: number }): ApprovalTarget | undefined;
  recordReply(input: { pairingId: string; messageId: string; approval: ApprovalTarget; at: number }): void;
}

// 51 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface ApprovalsPort {
  pending(input: ApprovalTarget): boolean;
  decide(input: ApprovalTarget & { decision: Decision }): boolean;
}

// 56 · Keep · shared data or error contract used by the listed surface.
export type IgnoredMessage = 'unsupported-message' | 'pairing-code-required' | 'unpaired-sender'
  | 'unsupported-reply' | 'review-unavailable';

// 59 · Keep · shared data or error contract used by the listed surface.
export type MessagingPorts = {
  channel: ChannelAdapter;
  vault: ChannelVault;
  store: MessagingStore;
  approvals: ApprovalsPort;
  now: () => number;
  newId: () => string;
  pairingCommand?: (code: string) => string;
  newCode: () => string;
  logIgnored: (input: { reason: IgnoredMessage }) => void;
  signal: AbortSignal;
  report?: ChatFailureReporter;
  enabled?: () => boolean;
  replyResults?: boolean;
  allowPairedSenderAcrossChats?: boolean;
  events?: {
    claim: (input: { accountId: string; id: string; at: number }) => boolean;
    release: (input: { accountId: string; id: string }) => void;
    receive: (input: {
      pairing: Pairing; text: string; signal: AbortSignal; reply?: (text: string) => Promise<Delivery>;
    }) => Promise<void>;
    voice?: (input: { voice: VoiceReference; credential: string; signal: AbortSignal }) => void;
    receipt: (input: WebhookReceipt & { pairingId: string }) => void;
  };
};

// Local types referenced by the signatures above
type Message = Peer & { text: string; voice?: VoiceReference; replyTo?: { messageId: string; userId: string } };

type MessageEvent = { id: string; at: number; context?: string };
```

**`features/messaging-notify/src/core/messaging/service.ts`**

```ts
// 121 · Keep · preserve behavior at the applicable shared boundary.
export function createMessaging(ports: MessagingPorts)
```

- `createMessaging` has a return site at `features/messaging-notify/src/core/messaging/service.ts:137` with `...bindConfiguration({ ...ports, sessions })`, `pairing`, `pair`, `unpair`, `status`, `poll`, `webhook`, `drainSends`, `send`, `sendWithReceipt`, `attach`.

**`features/messaging-notify/src/core/messaging/webhook.ts`**

```ts
// 8 · Keep · preserve behavior at the applicable shared boundary.
export function bindWebhook({ channel, vault, store, events, sessions, sending, receive, enabled = () => true }: MessagingPorts & {
  sessions: Sessions; sending: ReadonlySet<Promise<unknown>>; receive: ReceiveEventMessage;
})
```

#### 3. What stays in DIFM

Expose `MessagingPorts`, `ChannelAdapter`, `MessagingStore`, `WebhookListener` and approved-peer/receipt and voice ports. DIFM supplies vault, catalog extension parsing, plugin calls, settings keys, command/approval cards, reported copy and target chat/phone orchestration. Preserve existing channel and pairing IDs on migration.

#### 4. Dependencies

Manifest sources `features/messaging-notify/package.json`.

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:crypto`, `node:http`, `node:sqlite`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `features/messaging-notify/src/adapters/messaging-events.ts`
- `features/messaging-notify/src/adapters/messaging-notifications.ts`
- `features/messaging-notify/src/adapters/messaging-voice.ts`
- `features/messaging-notify/src/core/index.ts`

#### 5. Edge cases

Namespace pairing and cursor keys when configured. Pairing challenges expire after five minutes. Accept approval replies only from the paired peer against the referenced, unexpired prompt. Check session identity after vault access and pending approval before sending. Keep reply recording distinct from transport delivery (`features/messaging-notify/src/core/messaging/service.ts:8-158`, `features/messaging-notify/src/core/messaging/inbound.ts:1-53`, `features/messaging-notify/src/core/messaging/outbound.ts:1-75`).

SQLite stores pairings, cursors newer than six days at lookup, and pairing/message reply references. Polling checks eligibility before each update, handles it and then advances the cursor. These are separate operations. Do not assume atomic delivery, durable provider inboxes or exactly-once processing. Keep the 32 KiB webhook body cap, request admission, 20-second processing signal and disconnect handling (`features/messaging-notify/src/adapters/messaging/sqlite.ts:7-51`, `features/messaging-notify/src/adapters/messaging-webhook.ts:5-71`, `features/messaging-notify/src/core/messaging/webhook.ts:1-43`).

#### 6. Existing tests

Move portable pairing, exact reply-reference, expiry and revocation cases in `features/messaging-notify/test/messaging.test.mjs:39,63`; keep the real registry/channel fixture in `development/tool-coverage/behavior-f.test.mjs:293`.

#### 7. Deleted afterwards

Retire `features/messaging-notify/src/core/messaging/`, `features/messaging-notify/src/adapters/messaging/`, `features/messaging-notify/src/adapters/messaging.ts`, `features/messaging-notify/src/adapters/messaging-webhook.ts` after relocating the existing schema baselines and leaving thin host plugin, vault, approval and webhook listener bindings.

Import and re-export sites to update for moved symbols.

- `features/messaging-notify/src/adapters/index.ts:1,3`
- `features/messaging-notify/src/adapters/messaging-events.ts:3`
- `features/messaging-notify/src/adapters/messaging-notifications.ts:2,3`
- `features/messaging-notify/src/adapters/messaging-voice.ts:1`
- `features/messaging-notify/src/core/index.ts:2,3`
- `features/messaging-notify/src/testing/messaging.ts:3,4`
- `features/messaging-notify/src/tools/message-send.ts:5`
- `features/messaging-notify/src/tools/messaging-settings.ts:4`

#### 8. Size and risk

**L**. Cursor and receipt persistence across revocation and retry.

### C08 Notification React controls

#### 1. Source

**391 non-test lines** across 4 files.

- `features/messaging-notify/src/react/notifications/NotificationBell.tsx:1-127`
- `features/messaging-notify/src/react/notifications/NotificationSettings.tsx:1-152`
- `features/messaging-notify/src/react/notifications/notification-inbox.ts:1-43`
- `features/messaging-notify/src/react/notifications/notifications.css:1-69`

#### 2. Public surface to keep

**`features/messaging-notify/src/react/notifications/NotificationBell.tsx`**

```ts
// 97 · Keep · preserve behavior at the applicable shared boundary.
export function NotificationBell({ ui, reads }: { ui: BellUi; reads: NotificationReads })
```

**`features/messaging-notify/src/react/notifications/NotificationSettings.tsx`**

```ts
// 100 · Keep · preserve behavior at the applicable shared boundary.
export function useDesktopPermission(ui: Pick<NotificationSettingsUi, 'permission' | 'errorText'>)

// 124 · Keep · preserve behavior at the applicable shared boundary.
export function usePreferences(reads: PreferenceReads | undefined, errorText: NotificationSettingsUi['errorText'])

// 145 · Keep · preserve behavior at the applicable shared boundary.
export function NotificationSettings({ reads, ui }: { reads: PreferenceReads | undefined; ui: NotificationSettingsUi })
```

- `useDesktopPermission` has a return site at `features/messaging-notify/src/react/notifications/NotificationSettings.tsx:109` with `state`, `error`.
- `usePreferences` has a return site at `features/messaging-notify/src/react/notifications/NotificationSettings.tsx:142` with `initial`, `error`.

**`features/messaging-notify/src/react/notifications/notification-inbox.ts`**

```ts
// 38 · Keep · preserve behavior at the applicable shared boundary.
export function useNotificationInbox({ reads, setOpen, actions }: { reads: NotificationReads; setOpen: (open: boolean) => void; actions: InboxActions })
```

- `useNotificationInbox` has a return site at `features/messaging-notify/src/react/notifications/notification-inbox.ts:42` with `snapshot`, `error`, `report`.

#### 3. What stays in DIFM

Expose `NotificationInboxPort` for query, refresh subscription and mark-read, `NotificationSettingsPort` for trigger/quiet hours updates, and translated labels/navigation actions. DIFM keeps notification destinations, display/settings catalog and host bell placement and routing.

#### 4. Dependencies

Manifest sources `features/messaging-notify/package.json`.

- Jini imports none in the scoped sources.
- Third-party/runtime `marked`, `react`, `zod`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `@difm/notifications`
- `features/messaging-notify/src/react/ports.ts`

#### 5. Edge cases

Keep unread summary, current-entry navigation, mark-one/all and settings outcomes, and event-driven refresh with cleanup for subscriptions and pending reads. Translate labels and error states and format event time in host locale. Preserve pointer, keyboard and accessible notice/bell behavior and scoped preference updates (`features/messaging-notify/src/react/notifications/{NotificationBell.tsx,notification-inbox.ts,NotificationSettings.tsx}`; ranges above).

#### 6. Existing tests

`development/tool-coverage/behavior-g.test.mjs:448` proves bell navigation, single mark-read, decoy retention and scoped preferences. Keep the DIFM path and port the isolated view/model cases.

#### 7. Deleted afterwards

Retire `features/messaging-notify/src/react/notifications/` after exporting equivalents and CSS from Jini; leave the feature index as the DIFM adapter entry until its callers migrate.

Import and re-export sites to update for moved symbols.

- `features/messaging-notify/src/react/index.ts:3,4,5`

#### 8. Size and risk

**M**. Preserve unread navigation and subscriptions.

### C09 Notification inbox and fenced outbox

#### 1. Source

**327 non-test lines** across 6 files.

- `packages/notifications/src/fenced-outbox.ts:1-12`
- `packages/notifications/src/index.ts:1-6`
- `packages/notifications/src/migration.ts:1-82`
- `packages/notifications/src/service.ts:1-84`
- `packages/notifications/src/sqlite.ts:1-93`
- `packages/notifications/src/types.ts:1-50`

#### 2. Public surface to keep

**`packages/notifications/src/fenced-outbox.ts`**

```ts
// 7 · Keep · preserve behavior at the applicable shared boundary.
export function createNotificationOutbox<E extends NotificationEvent>({ kernel, newId }: {
  kernel: KyselyKernel<unknown>; newId: () => string;
}): FencedOutboxPort<E>
```

**`packages/notifications/src/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createNotifications } from './service.js';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { notificationSeverities } from './types.js';

// 3 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export type {
  DeliveryStatus, NotificationChannel, NotificationEntry, NotificationEvent, NotificationPreferences,
  NotificationStore, NotificationSeverity, QuietHours,
} from './types.js';
```

**`packages/notifications/src/migration.ts`**

```ts
// 7 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const outboxTable = 'notifications_fenced_outbox'

// 8 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const epoch = '1970-01-01T00:00:00.000Z'

// 38 · Keep · preserve behavior at the applicable shared boundary.
export async function migrateNotifications({ db, kernel }: { db: DatabaseSync; kernel: Kernel })

// Local types referenced by the signatures above
type Kernel = Parameters<typeof executeDdl>[0]['kernel'];
```

**`packages/notifications/src/service.ts`**

```ts
// 56 · Keep · preserve behavior at the applicable shared boundary.
export function createNotifications<E extends NotificationEvent>(ports: Ports<E>)

// Local types referenced by the signatures above
type Ports<E extends NotificationEvent> = WorkerPorts<E> & {
  store: NotificationStore<E>;
  defaults: NotificationPreferences<E['name']>;
  channels: ReadonlyMap<string, NotificationChannel<E>>;
  localMinute: (input: { at: number }) => number;
  explicit?: (event: E) => boolean;
  eligible: (input: { event: E; channel: string; at: number }) => boolean;
};
type WorkerPorts<E extends NotificationEvent> = Pick<OutboxWorkerArgs<E>, 'clock' | 'scheduler' | 'random' | 'logger'>;
```

- `createNotifications` has a return site at `packages/notifications/src/service.ts:62` with `preferences`, `savePreferences`, `enqueue`, `drain`, `inbox`, `markRead`, `find`, `urgent`, `eventForDelivery`, `retry`.

**`packages/notifications/src/sqlite.ts`**

```ts
// 7 · Keep · preserve behavior at the applicable shared boundary.
export { migrateNotifications } from './migration.js';

// 8 · Keep · preserve behavior at the applicable shared boundary.
export { createNotificationOutbox } from './fenced-outbox.js';

// 74 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createSqliteNotificationStore<E extends NotificationEvent>(ports: Ports & Pick<NotificationStore<E>, 'outbox'>): NotificationStore<E>

// Local types referenced by the signatures above
type Ports = { db: DatabaseSync; newId: () => string };
```

- `createSqliteNotificationStore` has a return site at `packages/notifications/src/sqlite.ts:82` with `outbox`, `record`, `...bindInbox<E>(ports)`, `getPreferences`, `putPreferences`, `retry`.

**`packages/notifications/src/types.ts`**

```ts
// 3 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const notificationSeverities = ['critical', 'high', 'normal', 'low'] as const

// 4 · Keep · shared data or error contract used by the listed surface.
export type NotificationSeverity = typeof notificationSeverities[number];

// 6 · Keep · shared data or error contract used by the listed surface.
export interface NotificationEvent {
  id: string;
  name: string;
  at: number;
  title: string;
  body: string;
  severity: NotificationSeverity;
}

// 15 · Keep · shared data or error contract used by the listed surface.
export interface QuietHours {
  start: string;
  end: string;
}

// 20 · Keep · shared data or error contract used by the listed surface.
export interface NotificationPreferences<T extends string> {
  triggers: Record<T, boolean>;
  quietHours: QuietHours | null;
}

// 25 · Keep · shared data or error contract used by the listed surface.
export type DeliveryStatus = 'pending' | 'leased' | 'dispatching' | 'delivered' | 'denied' | 'failed' | 'uncertain';

// 27 · Keep · shared data or error contract used by the listed surface.
export type NotificationEntry<E> = {
  event: E;
  readAt: number | null;
  status: DeliveryStatus;
  attempts: number;
};

// 34 · Keep · shared data or error contract used by the listed surface.
export interface NotificationChannel<E> {
  send(input: { deliveryId: string; event: E }): Promise<DispatchResult>;
}

// 38 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface NotificationStore<E extends NotificationEvent> {
  outbox: FencedOutboxPort<E>;
  record(input: { event: E; channels: readonly string[]; now: number }): boolean;
  getPreferences(): NotificationPreferences<E['name']> | undefined;
  putPreferences(input: { preferences: NotificationPreferences<E['name']> }): void;
  list(input: { channel: string; limit: number }): NotificationEntry<E>[];
  find(input: { channel: string; id: string }): E | undefined;
  urgent(input: { channel: string; limit: number }): { critical: number; high: number; events: E[] };
  unreadCount(input: { channel: string }): number;
  markRead(input: { channel: string; id?: string; at: number }): boolean;
  eventForDelivery(input: { channel: string; deliveryId: string }): E | undefined;
  retry(input: { channel: string; id: string; now: number }): boolean;
}
```

#### 3. What stays in DIFM

Expose `NotificationStore`, `NotificationChannel` and notification service with clock, scheduler, RNG, logger, local-minute, explicit-trigger and eligibility ports. DIFM supplies event taxonomy, defaults/storage owner, destinations, quiet-hours settings, renderer event announcements and app routes.

#### 4. Dependencies

Manifest sources `packages/notifications/package.json`.

- Jini imports `@jini-ai/db/kernel`, `@jini-ai/db/migrate`, `@jini-ai/infra/events/outbox`, `@jini-ai/infra/events/outbox/sql`.
- Third-party/runtime no external package imports. Native modules `node:sqlite`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/storage/transaction`

#### 5. Edge cases

Inbox admission and channel outbox enqueue are atomic and repeat-safe. Merge new defaults with persisted trigger overrides. Quiet hours allow ranges over midnight; equal endpoints match no minutes. Expired claims recover even during quiet hours, eligibility rechecked before dispatch and trigger checked unless the event is explicit, one item/batch with 8 s delivery timeout and 120 s lease. Preserve fenced status transitions, retry semantics and read/unread by channel; explicit notifications may supply separately selected recipient channels (`packages/notifications/src/service.ts:18-84`, `packages/notifications/src/{sqlite,fenced-outbox,migration}.ts`; ranges above).

#### 6. Existing tests

Host coverage `development/tool-coverage/behavior-g.test.mjs:448` proves inbox addressing and preferences. Keep it; move any store/fencing assertions into a Jini SQLite fixture that exercises lease expiry and retries.

#### 7. Deleted afterwards

Remove `packages/notifications/` when Jini ships the compatible service and ledger migration. Keep DIFM event translation and channel registration.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/main/app-storage-migrations.ts:6`
- `apps/desktop/src/main/composition/bridges/notification-native.ts:2`
- `apps/desktop/src/main/composition/bridges/notification-outbox-worker.ts:4`
- `features/messaging-notify/src/adapters/notification-channel-registration.ts:1`
- `features/messaging-notify/src/adapters/notifications.ts:4,5`
- `features/messaging-notify/src/react/notifications/NotificationBell.tsx:3`
- `features/messaging-notify/src/testing/notifications.ts:4,5`
- `packages/contracts/src/notification-route.ts:2`
- `packages/contracts/src/notifications.ts:3`
- `packages/contracts/src/task-schedules.ts:1`

Check `package.json:27`, `apps/desktop/package.json:78`, `features/messaging-notify/package.json:43`, `packages/contracts/package.json:55` for workspace dependencies and build filters.

#### 8. Size and risk

**L**. Fencing and migration compatibility.

### C10 Deepgram transcription

#### 1. Source

**196 non-test lines** across 5 files.

- `plugins/agent/deepgram-transcription/mcp.json:1-10`
- `plugins/agent/deepgram-transcription/plugin.json:1-48`
- `plugins/agent/deepgram-transcription/provider.mjs:1-84`
- `plugins/agent/deepgram-transcription/server.mjs:1-44`
- `plugins/agent/deepgram-transcription/skills/transcribe-recordings/SKILL.md:1-10`

#### 2. Public surface to keep

**`plugins/agent/deepgram-transcription/provider.mjs`**

```js
// 58 · Keep · preserve behavior at the applicable shared boundary.
export async function transcribe(args, signal)
```

**`plugins/agent/deepgram-transcription/server.mjs`**

- **Keep** `transcription.transcribe` at `plugins/agent/deepgram-transcription/server.mjs:4` to preserve the executable protocol. Input schema `{ type: 'object', additionalProperties: false, required: ['file', 'name', 'mime', 'size'], properties: { file: { type: 'string' }, name: { type: 'string' }, mime: { type: 'string' }, size: { type: 'integer' } }, }`.

#### 3. What stays in DIFM

Expose `FileTranscriptionProvider` with authorized file/MIME/size resolver, credential provider and abort. DIFM retains its Library asset resolver, review/estimated cost and locale settings, provider selection and local output attachment wiring.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:fs`, `node:path`, `node:readline`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Use Deepgram nova-3 with smart format/utterances/diarization. Normalize MIME aliases, cap 100 MiB upload and 16 MiB response, combine 165 s timeout and abort, and map provider errors including rate limit. Return `{ segments }` in provider order. Each utterance needs finite timestamps and nonblank text. Round to milliseconds, enforce at least one millisecond duration and prefix valid speakers with a one-based number. Missing channels fail. Missing utterances yield an empty array only for silence. Speech without timestamps fails (`plugins/agent/deepgram-transcription/provider.mjs:4-84`). Publish the manifest/RPC and skill alongside the adapter.

Current provider errors use English messages. Provide host formatters for UI-facing results while keeping provider statuses and normalized data stable.

#### 6. Existing tests

`development/tool-coverage/behavior-a.test.mjs:524` checks installing/selecting a provider and stopping at missing credential. Keep it in DIFM; no live-provider test located.

#### 7. Deleted afterwards

Remove `plugins/agent/deepgram-transcription/` after switching the import or executable entry and moving the portable tests.

The local executable is selected at `plugins/agent/deepgram-transcription/mcp.json:7`. Follow the Group C bundle steps. Add an upstream entry to `plugins/agent/catalog.json` for the manifest ID and stop staging the local directory in the same migration. Retain host contributions and approval wiring.

#### 8. Size and risk

**M**. Upload and response bounds, speaker timeline.

### C11 Image generation

#### 1. Source

**104 non-test lines** across 1 file.

- `plugins/agent/image-gen/server.mts:1-104`

#### 2. Public surface to keep

The module executes as a plugin entry. Its MCP descriptors are the public surface.

**`plugins/agent/image-gen/server.mts`**

- **Keep** `image.quote` at `plugins/agent/image-gen/server.mts:102` to preserve the executable protocol. Input schema `parameters`.
- **Keep** `image.generate` at `plugins/agent/image-gen/server.mts:103` to preserve the executable protocol. Input schema `parameters`.

#### 3. What stays in DIFM

Expose `MediaActionHost` for quote/approval, credential/fetch, authorized image reference/resolved input, working directory and durable artifact publication. DIFM retains reference syntax, output labels, prompt UX and policy before invoking the provider.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:fs/promises`, `node:path`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `plugins/agent/image-gen/media.mts`
- `plugins/agent/image-gen/rpc.mts`

#### 5. Edge cases

Keep `image.quote` and `image.generate`. Validate 1–4 images, 4,000 prompt chars, supported sizes/models and DeepInfra-only seed. Default DeepInfra/FLUX, OpenAI gpt-image-1.5; keep price formulas and normalized args. Text generation posts JSON; edit uses multipart with image input. Combine cancellation with 170 s; enforce 90 MiB response, exact requested image count, 16 MiB per output and allowlisted HTTPS downloads. Verify PNG/JPEG/WebP magic and emit file/name/kind per result (`plugins/agent/image-gen/server.mts:6-104`).

Current provider errors use English messages. Provide host formatters for UI-facing results while keeping provider statuses and normalized data stable.

#### 6. Existing tests

No focused provider fixture located. Keep the app approval/artifact boundary and use fake OpenAI/DeepInfra responses for conversion and count/limit cases.

#### 7. Deleted afterwards

Keep the local manifest and its relative executable path at `plugins/agent/image-gen/mcp.json:8`. Have the bundle step stage the published implementation there, or keep a thin wrapper. Retire `plugins/agent/image-gen/server.mts` once that path works. Its sibling `media.mts` and `rpc.mts` are imported by this server at lines 3–4. Remove those copies if the replacement supplies both helpers. Keep DIFM credit review and artifact routing in the host.

#### 8. Size and risk

**M**. Quote matches execution and response size limits.

### C12 Video generation

#### 1. Source

**86 non-test lines** across 1 file.

- `plugins/agent/video-gen/server.mts:1-86`

#### 2. Public surface to keep

The module executes as a plugin entry. Its MCP descriptors are the public surface.

**`plugins/agent/video-gen/server.mts`**

- **Keep** `video.quote` at `plugins/agent/video-gen/server.mts:84` to preserve the executable protocol. Input schema `parameters`.
- **Keep** `video.generate` at `plugins/agent/video-gen/server.mts:85` to preserve the executable protocol. Input schema `parameters`.

#### 3. What stays in DIFM

Expose `MediaActionHost` plus progress and output artifact publication. DIFM keeps credit review, Library input resolution, provider routing and output import/UI.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:fs/promises`, `node:path`, `node:timers/promises`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `plugins/agent/video-gen/media.mts`
- `plugins/agent/video-gen/rpc.mts`

#### 5. Edge cases

Keep `video.quote` and `video.generate`. DeepInfra PrunaAI/p-video only, 1–10 s, supported aspect ratios, 720p or 1080p, bounded prompt/seed; defaults 5 s/720p/16:9 and quote per-second price. Use 255 s combined deadline, poll accepted states at 5 s, enforce matching job id, cap status response 64 KiB and content 200 MiB, verify MP4 ftyp. After a valid job ID is obtained, polling and download failures include up to 100 characters of that ID to prevent blindly paying twice and preserve progress receipts (`plugins/agent/video-gen/server.mts:6-86`).

Current provider errors use English messages. Provide host formatters for UI-facing results while keeping provider statuses and normalized data stable.

#### 6. Existing tests

No focused provider fixture located. Port job-state, interruption and wrong-job/MIME cases via fake transport; keep product credit gates.

#### 7. Deleted afterwards

Keep the local manifest and its relative executable path at `plugins/agent/video-gen/mcp.json:8`. Have the bundle step stage the published implementation there, or keep a thin wrapper. Retire `plugins/agent/video-gen/server.mts` once that path works. Its sibling `media.mts` and `rpc.mts` are imported by this server at lines 4–5. Remove those copies if the replacement supplies both helpers. Keep DIFM credit review and artifact routing in the host.

#### 8. Size and risk

**M**. Submission identity, interruption receipt and download bounds.

### C13 OpenAI voice

#### 1. Source

**204 non-test lines** across 4 files.

- `plugins/agent/openai-voice/mcp.json:1-6`
- `plugins/agent/openai-voice/plugin.json:1-87`
- `plugins/agent/openai-voice/rpc.mjs:1-40`
- `plugins/agent/openai-voice/server.mjs:1-71`

#### 2. Public surface to keep

**`plugins/agent/openai-voice/rpc.mjs`**

```js
// 3 · Keep · preserve the stdio tool contract via one shared RPC runner with equivalent schemas, cancellation and shutdown.
export function serve(tools)
```

**`plugins/agent/openai-voice/server.mjs`**

- **Keep** `audio_transcribe` at `plugins/agent/openai-voice/server.mjs:69` to preserve the executable protocol. Input schema `schema({ audio: { type: 'object' } })`.
- **Keep** `audio_synthesize` at `plugins/agent/openai-voice/server.mjs:70` to preserve the executable protocol. Input schema `schema({ text: { type: 'string' }, voice: { type: 'string' }, speed: { type: 'number' } })`.

#### 3. What stays in DIFM

Expose `SpeechProvider` for speech recognition/synthesis, credentials and host transport selection. DIFM retains provider IDs, voice settings, capture/renderer display, account controls and approvals.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:readline`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Keep `audio_transcribe` and `audio_synthesize` with 20-second abortable requests. Transcription checks a supported MIME type, encoded length and nonempty decoded audio up to 2 MiB. It uses multipart with `gpt-4o-mini-transcribe` and reads at most 160,000 response bytes. Synthesis accepts nonblank text up to 3,000 characters, a string voice (empty defaults to coral) and speed 0.5–2. It requests MP3 from `gpt-4o-mini-tts`, bounds the response to 2 MiB and returns base64 chunks of up to 32,768 characters. The adapter has no voice allowlist or MP3 signature check (`plugins/agent/openai-voice/server.mjs:3-71`).

#### 6. Existing tests

`apps/desktop/src/main/audio.test.ts:64,85,93,111` covers host shutdown, queue and provider cancellation. Keep those in DIFM; no direct OpenAI fixture was located.

#### 7. Deleted afterwards

Remove `plugins/agent/openai-voice/` after switching the import or executable entry and moving the portable tests.

The local executable is selected at `plugins/agent/openai-voice/mcp.json:4`. Follow the Group C bundle steps. Add an upstream entry to `plugins/agent/catalog.json` for the manifest ID and stop staging the local directory in the same migration. Retain host contributions and approval wiring.

#### 8. Size and risk

**M**. Bounded cloud audio and sound format compatibility.

### C14 Browser speech

#### 1. Source

**140 non-test lines** across 2 files.

- `plugins/agent/browser-speech/audio-browser.mjs:1-110`
- `plugins/agent/browser-speech/plugin.json:1-30`

#### 2. Public surface to keep

**`plugins/agent/browser-speech/audio-browser.mjs`**

```js
// 110 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export const audioProvider = { prepare, capture, voices, onVoicesChanged, speak }
```

#### 3. What stays in DIFM

Expose `SpeechProvider` with permission/locale and capability display ports. DIFM keeps its browser provider contribution and microphone/voice settings label/availability.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Require an on-device SpeechRecognition/webkitSpeechRecognition implementation with `processLocally`. Preparation requires both availability and install methods for the browser language. Distinguish unsupported, microphone denial and recognition failure; join final recognition where available, clean listeners, and stop recognition on abort. Voice list is localService only, keyed by voiceURI, includes language and updates on voiceschanged. Speech cancellation and missing voice/engine are observable to host (`plugins/agent/browser-speech/audio-browser.mjs:1-110`).

#### 6. Existing tests

No browser provider-specific test located. Keep native audio host tests in DIFM; fixture the browser API stubs in Jini.

#### 7. Deleted afterwards

Retire `plugins/agent/browser-speech/` after migrating both the browser provider import and the manifest contribution. Keep provider selection in DIFM.

- `apps/desktop/src/renderer/composition/audio-provider.ts`. Switch the provider glob to the provider export, retain registration.

Check `apps/desktop/src/renderer/composition/audio-provider.ts:12,18`, `development/scripts/lib/guard-boundaries.mjs:56-57` for provider lookup and allowed glob imports.

#### 8. Size and risk

**S**. Browser speech APIs and local voices.

### C15 Computer-use provider and handoffs

#### 1. Source

**325 non-test lines** across 5 files.

- `features/extensions/src/core/computer-use/policy.ts:1-34`
- `features/extensions/src/core/computer-use/tools.ts:1-44`
- `plugins/agent/computer-use/driver.mjs:1-78`
- `plugins/agent/computer-use/providers.mjs:1-150`
- `plugins/agent/computer-use/runtime.mjs:1-19`

#### 2. Public surface to keep

**`features/extensions/src/core/computer-use/policy.ts`**

```ts
// 9 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const mayGrantComputerApp = ({ identity, name }: ComputerProviderApp) => …

// 16 · Keep · preserve behavior at the applicable shared boundary.
export function requiresComputerHandoff(snapshot: ComputerSnapshot)

// 27 · Keep · preserve behavior at the applicable shared boundary.
export function targetElement({ snapshot, id, operation, app }: {
  snapshot: ComputerSnapshot; id: string; operation: string; app: ComputerProviderApp;
})
```

**`features/extensions/src/core/computer-use/tools.ts`**

```ts
// 8 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const computerTools = { … } as const

// 35 · Keep · shared data or error contract used by the listed surface.
export type ComputerTool = keyof typeof computerTools;

// 36 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const computerCommandId = (operation: ComputerTool) => …

// 37 · Keep · preserve behavior at the applicable shared boundary.
export function isComputerTool(value: string): value is ComputerTool

// 40 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const computerToolEntries = Object.entries(computerTools) as [ComputerTool, typeof computerTools[ComputerTool]][]

// 41 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const computerMcpTools = () => …
```

**`plugins/agent/computer-use/driver.mjs`**

```js
// 4 · Keep · preserve behavior at the applicable shared boundary.
export function openDriver({ env, command = process.platform === 'win32' ? 'cua-driver.exe' : 'cua-driver' })
```

- `openDriver` has a return site at `plugins/agent/computer-use/driver.mjs:65` with `close`, `call`.

**`plugins/agent/computer-use/providers.mjs`**

```js
// 136 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const providers = [
  { id: 'cua', label: 'Cua Driver', implemented: true, capabilities: cuaCapabilities, create: createCua },
  { id: 'ui-tars', label: 'UI-TARS Desktop (stub)', implemented: false, capabilities: stubCapabilities, create: createUiTarsStub },
]

// 141 · Keep · preserve behavior at the applicable shared boundary.
export function driverEnv(env, driverPath)

// 148 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function chooseProvider(entries, saved)
```

- `driverEnv` has a return site at `plugins/agent/computer-use/providers.mjs:144` with `...Object.fromEntries(Object.entries(env).filter(([key]) => keys.has(key.toUpperCase()) && key.toUpperCase() !== 'PATH'))`, `PATH`.

**`plugins/agent/computer-use/runtime.mjs`**

```js
// 11 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const supported = Object.hasOwn(releases, `${process.platform}-${process.arch}`)

// 12 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const driver = (root) => …

// 15 · Keep · preserve behavior at the applicable shared boundary.
export async function install({ root, exec, download })
```

#### 3. What stays in DIFM

Expose `NativeDriver`, injectable runtime provisioning/lifecycle, provider registry and `ComputerUseApprovalHost` for app catalog, grant and human handoff. DIFM owns installation directory/pinned release policy, UI/approval command composition, app/site policy and plugin IDs.

#### 4. Dependencies

Manifest sources `features/extensions/package.json`.

- Jini imports none in the scoped sources.
- Third-party/runtime `zod`. Native modules `node:child_process`, `node:crypto`, `node:path`, `node:readline`, `node:timers/promises`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `plugins/agent/computer-use/website-login.mjs`

#### 5. Edge cases

Preserve packaged driver support by OS/architecture, macOS vs Windows key/scroll support flag differences, default executable spelling and a pinned checksum passed to the injected download function before unpack. Requests have a 12 s combined deadline, process errors close outstanding requests and teardown stops the process. Preserve scoped app choice, explicit approval and human-only handoff for sensitive fields/controls, with no ambient privilege inherited from driver capability (`plugins/agent/computer-use/{driver,providers,runtime}.mjs` and `features/extensions/src/core/computer-use/`; ranges above).

#### 6. Existing tests

Keep defensive host approval checks in `development/tool-coverage/behavior-f.test.mjs` and native fixture cases using `evals/fixtures/fake-computer.mjs`. Port fake-driver lifecycle and provider selection cases, retain app-grant scenarios in DIFM.

#### 7. Deleted afterwards

Remove only `plugins/agent/computer-use/{driver,providers,runtime}.mjs` and portable policy surface in `features/extensions/src/core/computer-use/`. Keep plugin server/manifest and product handoff wording where referenced.

Import and re-export sites to update for moved symbols.

- `features/extensions/src/adapters/computer-use/mcp.ts:6`
- `features/extensions/src/adapters/computer-use/session.ts:5,6`
- `features/extensions/src/core/index.ts:1,2`

Check `plugins/agent/computer-use/plugin.json:43`, `apps/desktop/src/main/action-modes/runtimes.ts:9`, `development/scripts/lib/guard-boundaries.mjs:17,23` for dynamic adapter and runtime loading.

#### 8. Size and risk

**L**. Native lifecycle and approved app scope.

### C16 Meeting capture and review

#### 1. Source

**869 non-test lines** across 10 files.

- `plugins/agent/meetings/src/main/recorder.ts:1-209`
- `plugins/agent/meetings/src/react/MeetingApproval.tsx:1-24`
- `plugins/agent/meetings/src/react/RecordingDialog.tsx:1-23`
- `plugins/agent/meetings/src/react/index.ts:1-4`
- `plugins/agent/meetings/src/react/meeting-i18n.ts:1-62`
- `plugins/agent/meetings/src/react/meeting.css:1-155`
- `plugins/agent/meetings/src/react/ports.ts:1-13`
- `plugins/agent/meetings/src/react/recording-controls.tsx:1-215`
- `plugins/agent/meetings/src/react/review-draft.ts:1-29`
- `plugins/agent/meetings/src/tools/index.ts:1-135`

#### 2. Public surface to keep

**`plugins/agent/meetings/src/main/recorder.ts`**

```ts
// 32 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type RecorderStorage = {
  save: (input: { name: string; bytes: Buffer; mime: AudioData['mime']; chatId?: string }) => Promise<RecordingFile>;
  exists: (file: RecordingFile) => boolean;
};

// 37 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type CapturePort<Client> = {
  isOpen: (sender: Client) => boolean;
  onClose: (sender: Client, listener: () => void) => void;
  send: (sender: Client, instruction: CaptureInstruction) => void;
};

// 54 · Keep · shared data or error contract used by the listed surface.
export class Recorder<Client extends object> {
  constructor(ports: RecorderPorts<Client>)
  status()
  start(sender?: Client, chatId?: string)
  stop(id: string)
  savedFile(id: string)
  discardRevision(id: string)
  discard(id: string, trash: (file: RecordingFile) => void)
  disconnect(sender: Client, error: string)
  async accept(sender: Client, input: Reply)
  closeWindow(sender: Client)
  close()
}

// Local types referenced by the signatures above
type Reply = Exclude<z.infer<typeof recordingRendererRequest>, { action: 'attach' }>;

type RecorderPorts<Client> = RecorderStorage & {
  capture: CapturePort<Client>;
  newId: () => string;
  now: () => number;
  after: (ms: number, work: () => void) => () => void;
  changed: () => void;
  reportSaveFailure: (error: unknown) => void;
};
```

**`plugins/agent/meetings/src/react/MeetingApproval.tsx`**

```ts
// 4 · Keep · preserve behavior at the applicable shared boundary.
export function isMeetingApproval(command: string)

// 8 · Keep · preserve behavior at the applicable shared boundary.
export function MeetingApproval({ proposal, error, pending, answer, ui }: {
  proposal: { description: string; preview?: { title: string; confirmLabel: string; detail: string } | null };
  error: string; pending: boolean; answer: (approved: boolean) => Promise<void>; ui: MeetingUi;
})
```

**`plugins/agent/meetings/src/react/RecordingDialog.tsx`**

```ts
// 4 · Keep · preserve behavior at the applicable shared boundary.
export function RecordingDialog({ title, closeLabel, pending, close, children, ui }: {
  title: string; closeLabel?: string; pending?: boolean; close: () => void; children: ReactNode; ui: MeetingUi;
})
```

**`plugins/agent/meetings/src/react/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { useMeetingControls } from './recording-controls.tsx';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { MeetingApproval, isMeetingApproval } from './MeetingApproval.tsx';

// 3 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { useMeetingReviewDraft } from './review-draft.ts';
```

**`plugins/agent/meetings/src/react/meeting-i18n.ts`**

```ts
// 1 · Drop · retain DIFM wording and locale content in the host and feed shared views via translation.
export const meetingEs = { … }
```

**`plugins/agent/meetings/src/react/ports.ts`**

```ts
// 5 · Keep · shared data or error contract used by the listed surface.
export type MeetingActions = { run: RecordingBridge['request']; capture: RecordingBridge };

// 6 · Keep · shared data or error contract used by the listed surface.
export type MeetingReviewDraft = { file: RecordingFile; run: MeetingActions['run']; done: () => void };

// 7 · Keep · shared data or error contract used by the listed surface.
export type MeetingUi = {
  useT: typeof useT;
  useRecording: (capture: RecordingBridge | undefined) => RecordingStatus;
  notesError: (input: { error: unknown }) => string;
  DialogForm: ComponentType<{ children: ReactNode; actions: ReactNode; onSubmit: FormEventHandler<HTMLFormElement> }>;
  IconButton: ComponentType<{ icon: string; label: string; className: string; disabled?: boolean; onClick: () => void }>;
};
```

**`plugins/agent/meetings/src/react/recording-controls.tsx`**

```ts
// 123 · Keep · shared data or error contract used by the listed surface.
export type MeetingComposer = {
  group: ComposerDiscoveryGroup;
  select: (id: string) => boolean;
  indicator: ReactNode;
  message: ReactNode;
};

// 177 · Keep · preserve behavior at the applicable shared boundary.
export function useMeetingControls(bridge: MeetingActions | undefined, chatPage: boolean, showDock: (open: boolean) => void, ui: MeetingUi)
```

- `useMeetingControls` has a return site at `plugins/agent/meetings/src/react/recording-controls.tsx:195` with `composer`, `review`, `dialogs`.

**`plugins/agent/meetings/src/react/review-draft.ts`**

```ts
// 4 · Keep · preserve behavior at the applicable shared boundary.
export function useMeetingReviewDraft({
  review, conversationId, ready, composer, ui,
}: {
  review?: MeetingReviewDraft; conversationId?: string; ready: boolean; ui: MeetingUi;
  composer: { current: { insertText: (text: string) => void } | null };
})
```

**`plugins/agent/meetings/src/tools/index.ts`**

```ts
// 109 · Keep · preserve behavior at the applicable shared boundary.
export function mountMeeting<C extends RecordingCaller, Client extends object>(ports: Ports<C, Client>)

// Local types referenced by the signatures above
type RecordingCaller = Caller & { chatScope?: { libraryChatId?: string; documentRefs?: readonly string[] } };

type Ports<C extends RecordingCaller, Client extends object> = ConstructorParameters<typeof Recorder<Client>>[0] & {
  registry: CommandRegistry<C>;
  userCall: (conversationId?: string) => C;
  onRenderer: (handler: (sender: Client, input: z.infer<typeof recordingRendererRequest>) => unknown) => void;
  onRequest: (handler: (sender: Client, input: z.infer<typeof recordingRequest>) => unknown) => void;
  trash: (file: RecordingFile, caller: C) => void;
  get: (reference: string, transcriptOnly: boolean) => RecordingFile;
  open: (file: RecordingFile) => void;
  grant: (input: { conversationId: string; reference: string }) => void;
};
```

#### 3. What stays in DIFM

Expose `MeetingCaptureHost` and `MeetingReviewHost` with input devices, capture streams, transcript and action proposal storage, artifact save, translation and approvals. DIFM owns navigation, tasks module, chat approvals, provider choice and runtime packaging/permissions.

#### 4. Dependencies

Manifest sources `plugins/agent/meetings/package.json`.

- Jini imports `@jini-ai/chat/react`, `@jini-ai/ui`.
- Third-party/runtime `react`, `zod`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/commands`
- `@difm/contracts/audio`
- `@difm/contracts/recording`

#### 5. Edge cases

The recorder supports status, start, stop, saved-file lookup and discard. It permits one live session, requires an open sender, rejects stop during startup and reuses a pending flush or matching saved result. Keep the 60-second permission and 12-second stop timers, sender and ID checks, byte validation, save failure reporting, disconnect and shutdown cleanup. There are no pause or resume methods (`plugins/agent/meetings/src/main/recorder.ts:20-21,54-209`).

The React hook guards duplicate in-flight file reviews, suppresses composer insertion after conversation changes, reports errors and completes a still-current review even on failure. It inserts a translated prompt. It does not approve a task or guarantee retry of a failed save. Keep recording approval and tool wiring distinct from C50’s action-item decisions (`plugins/agent/meetings/src/react/review-draft.ts:4-29`, `plugins/agent/meetings/src/react/MeetingApproval.tsx:1-24`, `plugins/agent/meetings/src/tools/index.ts:1-135`).

#### 6. Existing tests

`apps/desktop/src/main/meeting-shutdown.test.ts:30,46,62` covers capture disposal and host close races. Move portable cancellation/stop cases, retain the real host lifecycle test. Keep synthetic capture and confirmed transcript sharing in `development/tool-coverage/behavior-f.test.mjs:365,432`.

#### 7. Deleted afterwards

Replace the shared recorder, review view and tools from `plugins/agent/meetings/src/`. Keep bundle manifest, skills, wrapper and DIFM task/chat adapters.

Import and re-export sites to update for moved symbols.

- `plugins/agent/meetings/index.mjs:1`

- `apps/desktop/src/web-host/vite-renderer.ts`. Retain host renderer key and use the shared React artifact in page registration.
- `apps/desktop/scripts/register-test-renderer.mjs`. Update the meeting locale adapter resolution if catalog ownership moves.

Also migrate or retarget these consumers and source checks.

- `apps/desktop/scripts/register-test-renderer.mjs:15`
- `apps/desktop/src/main/meeting-shutdown.test.ts:5`

Check `apps/desktop/src/renderer/composition/meeting.tsx:39`, `apps/desktop/src/renderer/composition/optional-plugin-locales.ts:3,6` for lazy views and optional translations.

#### 8. Size and risk

**L**. Media lifecycle, saved draft and exact review binding.

### C17 Google Calendar

#### 1. Source

**545 non-test lines** across 7 files.

- `plugins/agent/google-calendar/calendar.mjs:1-241`
- `plugins/agent/google-calendar/mcp.json:1-16`
- `plugins/agent/google-calendar/plugin.json:1-117`
- `plugins/agent/google-calendar/rpc.mjs:1-41`
- `plugins/agent/google-calendar/server.mjs:1-96`
- `plugins/agent/google-calendar/skills/find-a-meeting-time/SKILL.md:1-20`
- `plugins/agent/google-calendar/skills/plan-my-day/SKILL.md:1-14`

#### 2. Public surface to keep

**`plugins/agent/google-calendar/calendar.mjs`**

```js
// 8 · Keep · shared data or error contract used by the listed surface.
export class SignInRequired extends Error {}

// 106 · Keep · preserve behavior at the applicable shared boundary.
export async function listEvents({ calendarId = 'primary', timeMin, timeMax, timeZone, limit = 20, pageToken }, context)

// 144 · Keep · preserve behavior at the applicable shared boundary.
export async function freeBusy({ calendarIds = ['primary'], timeMin, timeMax, timeZone }, context)

// 210 · Keep · preserve behavior at the applicable shared boundary.
export function proposeEvent(input)

// 221 · Keep · preserve behavior at the applicable shared boundary.
export async function createEvent(input, context)

// 231 · Keep · preserve behavior at the applicable shared boundary.
export async function updateEvent(input, context)
```

- `listEvents` has a return site at `plugins/agent/google-calendar/calendar.mjs:117` with `calendarId`, `timeZone`, `events`, `nextPageToken`.
- `freeBusy` has a return site at `plugins/agent/google-calendar/calendar.mjs:165` with `timeZone`, `...row(range)`, `complete`, `busy`, `unavailable`, `free`.
- `proposeEvent` has a return site at `plugins/agent/google-calendar/calendar.mjs:217` with `status`, `draft`.
- `createEvent` has a return site at `plugins/agent/google-calendar/calendar.mjs:228` with `status`, `event`.
- `updateEvent` has a return site at `plugins/agent/google-calendar/calendar.mjs:240` with `status`, `event`.

**`plugins/agent/google-calendar/rpc.mjs`**

```js
// 3 · Keep · preserve the stdio tool contract via one shared RPC runner with equivalent schemas, cancellation and shutdown.
export function serve(tools)
```

**`plugins/agent/google-calendar/server.mjs`**

- **Keep** `calendar.list_events` at `plugins/agent/google-calendar/server.mjs:21` to preserve the executable protocol. Input schema `object({ calendarId, ...timeWindow, limit: { type: 'integer', minimum: 1, maximum: 50 }, pageToken: { type: 'string', maxLength: 2048 } }, ['timeMin', 'timeMax'])`.
- **Keep** `calendar.free_busy` at `plugins/agent/google-calendar/server.mjs:28` to preserve the executable protocol. Input schema `object({ ...timeWindow, calendarIds: { type: 'array', minItems: 1, maxItems: 10, items: calendarId } }, ['timeMin', 'timeMax', 'timeZone'])`.
- **Keep** `calendar.propose_event` at `plugins/agent/google-calendar/server.mjs:35` to preserve the executable protocol. Input schema `object(draftFields, ['title', 'start', 'end'])`.
- **Keep** `calendar.create_event` at `plugins/agent/google-calendar/server.mjs:41` to preserve the executable protocol. Input schema `object({ ...draftFields, eventId: { type: 'string', description: 'The eventId returned by calendar.propose_event.' } }, ['calendarId', 'eventId', 'title', 'start', 'end', 'sendUpdates'])`.
- **Keep** `calendar.update_event` at `plugins/agent/google-calendar/server.mjs:48` to preserve the executable protocol. Input schema `object({ calendarId, eventId: { type: 'string' }, etag: { type: 'string', description: 'Exact ETag from the latest event listing.' }, ...changes, sendUpdates }, ['calendarId', 'eventId', 'etag', 'sendUpdates'])`.
- The proposal at `plugins/agent/google-calendar/server.mjs:72` exposes the same operation directly. All five descriptors are available through the authenticated proxy.
- **Keep** `proxy_list` at `plugins/agent/google-calendar/server.mjs:73` to preserve the executable protocol. Input schema `object({ credential }, ['credential'])`.
- **Keep** `proxy_call` at `plugins/agent/google-calendar/server.mjs:79` to preserve the executable protocol. Input schema `object({ credential, tool: { type: 'string' }, args: { type: 'object' } }, ['credential', 'tool', 'args'])`.

#### 3. What stays in DIFM

Expose provider fetch/token/signals and `CalendarReviewHost`; DIFM retains credential cards, review/disambiguation, schedule/calendar UI and source account selection.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:crypto`, `node:readline`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Keep calendar.list_events, calendar.free_busy, calendar.propose_event, calendar.create_event and calendar.update_event schemas. Proposal generates a random event ID without a remote write. Creation requires a valid supplied ID and notification choice. Updates require a quoted ETag, a nonempty change and If-Match. Free/busy suppresses free spans when any requested calendar is unavailable. Maintain page tokens, primary calendar default, 1–50 event limit, 8 s HTTP with abort, time-zone checks, timed offsets and independent all-day dates. Preserve read/write distinction and missing/invalid credential/response mapping (`plugins/agent/google-calendar/calendar.mjs:14-241`, `plugins/agent/google-calendar/server.mjs:8-92`; ranges above).

Current provider errors use English messages. Provide host formatters for UI-facing results while keeping provider statuses and normalized data stable.

#### 6. Existing tests

Keep `apps/desktop/src/main/calendar-time.test.ts` and `apps/desktop/src/renderer/calendar-editor.test.ts` as host timezone/form coverage and `evals/lib/calendar-plain-chat.test.mjs` as routing. No Google HTTP provider fixture located.

#### 7. Deleted afterwards

Remove `plugins/agent/google-calendar/` after switching the import or executable entry and moving the portable tests.

The local executable is selected at `plugins/agent/google-calendar/mcp.json:12`. Follow the Group C bundle steps. Add an upstream entry to `plugins/agent/catalog.json` for the manifest ID and stop staging the local directory in the same migration. Retain host contributions and approval wiring.

#### 8. Size and risk

**M**. Date, timezone and reviewed mutation semantics.

### C18 Gmail

#### 1. Source

**470 non-test lines** across 8 files.

- `plugins/agent/gmail/drafts.mjs:1-126`
- `plugins/agent/gmail/gmail.mjs:1-59`
- `plugins/agent/gmail/mailbox.mjs:1-57`
- `plugins/agent/gmail/mcp.json:1-6`
- `plugins/agent/gmail/plugin.json:1-107`
- `plugins/agent/gmail/server.mjs:1-91`
- `plugins/agent/gmail/skills/draft-reply/SKILL.md:1-12`
- `plugins/agent/gmail/skills/inbox-triage/SKILL.md:1-12`

#### 2. Public surface to keep

**`plugins/agent/gmail/drafts.mjs`**

```js
// 80 · Keep · preserve behavior at the applicable shared boundary.
export async function createDraft(input)

// 91 · Keep · preserve behavior at the applicable shared boundary.
export async function updateDraft(input)

// 110 · Keep · preserve behavior at the applicable shared boundary.
export async function sendDraft(input)
```

- `sendDraft` has a return site at `plugins/agent/gmail/drafts.mjs:125` with `sent`, `messageId`, `threadId`.

**`plugins/agent/gmail/gmail.mjs`**

```js
// 5 · Keep · shared data or error contract used by the listed surface.
export class MailError extends Error {}

// 7 · Keep · preserve behavior at the applicable shared boundary.
export async function gmail({ path, query, method = 'GET', body })

// 30 · Keep · preserve behavior at the applicable shared boundary.
export function header({ payload, name })

// 35 · Keep · preserve behavior at the applicable shared boundary.
export function decodeText({ bytes, charset })

// 40 · Keep · preserve behavior at the applicable shared boundary.
export function displayHeader(value)

// 49 · Keep · preserve behavior at the applicable shared boundary.
export function excerpt({ value, limit })
```

- `excerpt` has a return site at `plugins/agent/gmail/gmail.mjs:58` with `text`, `truncated`.

**`plugins/agent/gmail/mailbox.mjs`**

```js
// 10 · Keep · preserve behavior at the applicable shared boundary.
export async function listMessages({ query, limit = 8, pageToken, unread = false })

// 49 · Keep · preserve behavior at the applicable shared boundary.
export async function readThread({ threadId, beforeMessageId, limit = 4 })
```

- `listMessages` has a return site at `plugins/agent/gmail/mailbox.mjs:16` with `messages`, `nextPageToken`.
- `readThread` has a return site at `plugins/agent/gmail/mailbox.mjs:55` with `threadId`, `totalMessages`, `messages`, `nextBeforeMessageId`.

**`plugins/agent/gmail/server.mjs`**

Keep the strict tool descriptors at `plugins/agent/gmail/server.mjs:8-35`. Search requires `query` (`mail.search`), unread listing takes optional paging (`mail.list_unread`) and `mail.read_thread` requires `threadId` with optional `beforeMessageId` and `limit`. The write operations are `mail.create_draft` (requires `to`, `body`), `mail.update_draft` (also requires `draftId`, `messageId`) and `mail.send_draft` (requires both IDs and `from`, `to`, `cc`, `bcc`, `subject`). Only send carries the external destructive hint.

#### 3. What stays in DIFM

Expose token/transport and a `MailSendReviewHost` that approves the exact draft and account. DIFM owns Gmail connection/credential cards, chat attachment/policy and localized instructions.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:readline`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Search messages or list unread inbox messages with paging. Thread reads sort by time and page backward by message ID. Keep byte-bounded UTF-8 excerpts, the eight-second HTTP deadline and provider error mapping. Draft update checks the current message ID, rejects rich or attached content and preserves the subject of threaded replies. Send rechecks reviewed headers, refetches the versioned raw MIME and submits those bytes. A failed send warns to inspect Sent and Drafts before retrying (`plugins/agent/gmail/gmail.mjs`, `plugins/agent/gmail/mailbox.mjs`, `plugins/agent/gmail/drafts.mjs:80-126`).

#### 6. Existing tests

Managed stdio test `features/extensions/src/adapters/plugins/bundled-stdio-oauth.test.ts` covers missing registration and cancellation, leave in DIFM. No Gmail REST-focused test located.

#### 7. Deleted afterwards

Remove `plugins/agent/gmail/` after switching the import or executable entry and moving the portable tests.

The local executable is selected at `plugins/agent/gmail/mcp.json:4`. Follow the Group C bundle steps. Add an upstream entry to `plugins/agent/catalog.json` for the manifest ID and stop staging the local directory in the same migration. Retain host contributions and approval wiring.

#### 8. Size and risk

**M**. Reviewed send, MIME fidelity and bounded reads.

### C19 Feed and source monitoring

#### 1. Source

**407 non-test lines** across 6 files.

- `features/tasks/src/adapters/schedule/feed-fallbacks.ts:1-51`
- `features/tasks/src/adapters/schedule/feed-source.ts:1-108`
- `features/tasks/src/adapters/schedule/feed-watch.ts:1-60`
- `features/tasks/src/adapters/schedule/rss.ts:1-69`
- `features/tasks/src/adapters/schedule/watch-diff.ts:1-30`
- `features/tasks/src/adapters/schedule/watch.ts:1-89`

#### 2. Public surface to keep

**`features/tasks/src/adapters/schedule/feed-fallbacks.ts`**

```ts
// 38 · Keep · preserve behavior at the applicable shared boundary.
export function bindFeedFallbacks(packages: TaskPlugins)
```

- `bindFeedFallbacks` has a return site at `features/tasks/src/adapters/schedule/feed-fallbacks.ts:41` with `urls`, `json`.

**`features/tasks/src/adapters/schedule/feed-source.ts`**

```ts
// 15 · Keep · shared data or error contract used by the listed surface.
export class FeedUnavailable extends Error {
  constructor(cause: unknown)
}

// 89 · Keep · preserve behavior at the applicable shared boundary.
export function bindFeedSource(fallbacks: Fallbacks, read: PublicWeb)

// 108 · Keep · shared data or error contract used by the listed surface.
export type FeedItem = Awaited<ReturnType<ReturnType<typeof bindFeedSource>>>['items'][number];

// Local types referenced by the signatures above
type Fallbacks = ReturnType<typeof bindFeedFallbacks>;
```

**`features/tasks/src/adapters/schedule/feed-watch.ts`**

```ts
// 14 · Keep · preserve behavior at the applicable shared boundary.
export function bindFeedWatch(db: DatabaseSync, packages: TaskPlugins, readWeb: PublicWeb)
```

- `bindFeedWatch` has a return site at `features/tasks/src/adapters/schedule/feed-watch.ts:59` with `read`, `run`, `prime`.

**`features/tasks/src/adapters/schedule/rss.ts`**

```ts
// 31 · Keep · preserve behavior at the applicable shared boundary.
export function parseFeed(xml: string)
```

**`features/tasks/src/adapters/schedule/watch-diff.ts`**

```ts
// 1 · Keep · preserve behavior at the applicable shared boundary.
export function contentDiff(before: string, after: string)

// 18 · Keep · preserve behavior at the applicable shared boundary.
export function feedDiff(before: FeedItem[], after: FeedItem[])

// Local types referenced by the signatures above
type FeedItem = { key: string; text: string };
```

**`features/tasks/src/adapters/schedule/watch.ts`**

```ts
// 15 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function initializeWatchStorage({ db }: { db: DatabaseSync })

// 72 · Keep · preserve behavior at the applicable shared boundary.
export function bindScheduleWatch({ db, read, ...ports }: { db: DatabaseSync; read: PublicWeb; packages: TaskPlugins; call: TaskPluginCall })
```

- `bindScheduleWatch` has a return site at `features/tasks/src/adapters/schedule/watch.ts:75` with `readers`, `validate`, `read`.

#### 3. What stays in DIFM

Expose `FeedReader`, `FeedWatchStore`, `PublicWeb`, `FeedFallbackRegistry` and schedule report/dispatch. DIFM keeps schedule IDs/settings, plugin descriptor/tool invocation, credential choices and approval decisions.

#### 4. Dependencies

Manifest sources `features/tasks/package.json`.

- Jini imports `@jini-ai/core`.
- Third-party/runtime `parse5`, `saxes`, `zod`. Native modules `node:crypto`, `node:sqlite`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `@difm/scheduler`
- `features/tasks/src/adapters/schedule/ports.ts`
- `features/tasks/src/adapters/transaction.ts`
- `features/tasks/src/core/failure-copy.ts`
- `features/tasks/src/core/ports.ts`

#### 5. Edge cases

**New posts.** Parse RSS/Atom or JSON Feed with up to 2,000 items. Try at most four distinct starting addresses, cap reads at 2,000,000 bytes and propagate abort before trying a fallback. Prime only a missing baseline. Key seen entries by schedule, URL, the fixed reader key and hashed item ID. Apply NFKC and lowercase keyword matching. Remember even unmatched IDs on commit. A first automatic run stays quiet and a first manual run can alert up to `top` (`features/tasks/src/adapters/schedule/rss.ts:1-69`, `features/tasks/src/adapters/schedule/feed-source.ts:57-108`, `features/tasks/src/adapters/schedule/feed-watch.ts:10-60`).

**Other watches.** Redact page/feed snapshots before comparison. Page previews show up to 1,500 characters per side. Feed diffs show up to 12 changes plus an overflow notice. An enabled bundled custom reader must match its declared origin and returns up to ten unseen keys per run. Persist only through the returned commit callback (`features/tasks/src/adapters/schedule/watch.ts:27-89`, `features/tasks/src/adapters/schedule/watch-diff.ts:1-30`).

#### 6. Existing tests

Move `features/tasks/src/tools/watch.test.ts` scenario logic for source policy, retaining its host receipt assertions. Keep `development/tool-coverage/behavior-b.test.mjs:575` and `development/tool-coverage/behavior-g.test.mjs:973` for unavailable/blocked source and no side effects.

#### 7. Deleted afterwards

Remove `features/tasks/src/adapters/schedule/rss.ts`, `features/tasks/src/adapters/schedule/feed-source.ts`, `features/tasks/src/adapters/schedule/feed-watch.ts`, `features/tasks/src/adapters/schedule/watch.ts`, `features/tasks/src/adapters/schedule/watch-diff.ts`, `features/tasks/src/adapters/schedule/feed-fallbacks.ts` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `features/tasks/src/adapters/schedule/run-prompt.ts:7`
- `features/tasks/src/adapters/schedule/service.ts:1,11`
- `features/tasks/src/tools/watch.ts:8`

Also migrate or retarget these consumers and source checks.

- `features/tasks/src/tools/watch.test.ts:3`

#### 8. Size and risk

**L**. Stable baseline and safe source/fallback admission.

### C20 OCR and structured recognition

#### 1. Source

**495 non-test lines** across 13 files.

- `features/library-media/src/adapters/ocr.ts:1-43`
- `features/library-media/src/adapters/scan/operations.ts:1-57`
- `features/library-media/src/adapters/scan/raster.ts:1-33`
- `features/library-media/src/adapters/scan/store.ts:1-49`
- `features/library-media/src/adapters/tesseract-worker.ts:1-45`
- `features/library-media/src/core/scan/commands.ts:1-15`
- `features/library-media/src/core/scan/excerpt.ts:1-21`
- `features/library-media/src/core/scan/fields.ts:1-38`
- `features/library-media/src/core/scan/layout.ts:1-74`
- `features/library-media/src/core/scan/ports.ts:1-4`
- `features/library-media/src/core/scan/recognize.ts:1-11`
- `features/library-media/src/core/scan/table.ts:1-96`
- `features/library-media/src/core/scan/words.ts:1-9`

#### 2. Public surface to keep

<details>
<summary>Source declaration inventory</summary>

**`features/library-media/src/adapters/ocr.ts`**

```ts
// 34 · Keep · preserve behavior at the applicable shared boundary.
export function startLocalOcr({ signal }: { signal: AbortSignal })
```

- `startLocalOcr` has a return site at `features/library-media/src/adapters/ocr.ts:39` with `close`, `recognize`.

**`features/library-media/src/adapters/scan/operations.ts`**

```ts
// 22 · Keep · preserve behavior at the applicable shared boundary.
export async function runScan({ files, store, openPdfRaster, images, vision, shutdown, input }: ScanPorts & { input: RunInput; openPdfRaster: OpenPdfRaster; images: ImageProcessor })

// 47 · Keep · preserve behavior at the applicable shared boundary.
export function selectedPages({ store, id, range }: { store: OcrStore; id: string; range?: ScanRange })

// Local types referenced by the signatures above
type ScanPorts = { files: LibraryFileStore; store: OcrStore; vision: ScanVision; shutdown: AbortSignal };

type RunInput = { item: LibraryItem; range?: ScanRange; engine: ScanEngine; signal?: AbortSignal; validate: () => void };
```

**`features/library-media/src/adapters/scan/raster.ts`**

```ts
// 9 · Keep · shared data or error contract used by the listed surface.
export type OpenPdfRaster = (input: { bytes: Uint8Array }) => Promise<ScanSource>;

// 11 · Keep · preserve behavior at the applicable shared boundary.
export async function openScan({ item, files, openPdfRaster, images }: { item: LibraryItem; files: LibraryFileStore; openPdfRaster: OpenPdfRaster; images: ImageProcessor })
```

- `openScan` has a return site at `features/library-media/src/adapters/scan/raster.ts:19` with `pageCount`, `raster`, `close`.

**`features/library-media/src/adapters/scan/store.ts`**

```ts
// 4 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createOcrStore({ db, transaction }: { db: DatabaseSync; transaction: (work: () => void) => void })

// 49 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type OcrStore = ReturnType<typeof createOcrStore>;
```

- `createOcrStore` has a return site at `features/library-media/src/adapters/scan/store.ts:30` with `savePages`, `count`, `list`, `page`, `review`, `saveReview`.

**`features/library-media/src/adapters/tesseract-worker.ts`**

```ts
// 10 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type OcrWorkerReply = { lines: OcrLine[] } | { error: string };
```

**`features/library-media/src/core/scan/commands.ts`**

```ts
// 7 · Keep · shared data or error contract used by the listed surface.
export interface ScanCommands {
  state: (input: { id: string }) => ExtractState;
  page: (input: { id: string; page: number }) => OcrPage | null;
  pages: (input: { id: string }) => { page: number; engine: ScanEngine }[];
  scan: (input: ScanInput) => Promise<{ pageCount: number; pages: { page: number; hasText: boolean }[] }>;
  extract: (input: ExtractInput) => ExtractReview;
  preview: (input: { id: string; page: number }) => Promise<{ bytes: Uint8Array; width: number; height: number; text: string }>;
  save: (input: { id: string; submission: ReviewSubmission }) => Promise<LibraryItem>;
}

// Local types referenced by the signatures above
type ScanInput = { id: string; range?: ScanRange; engine: ScanEngine; signal?: AbortSignal; validate?: () => void };

type ExtractInput = { id: string; range?: ScanRange } & (
  { mode: 'fields'; schema: FieldsSchema } | { mode: 'table'; schema: TableSchema }
);
```

**`features/library-media/src/core/scan/excerpt.ts`**

```ts
// 3 · Keep · shared data or error contract used by the listed surface.
export type ScanExcerpt = {
  page: (input: { id: string; page: number }) => OcrPage | null;
  pages: (input: { id: string }) => { page: number }[];
};

// 8 · Keep · preserve behavior at the applicable shared boundary.
export function ocrExcerpt({ scan, id, maxChars, pages }: {
  scan: ScanExcerpt; id: string; maxChars: number; pages?: number[];
})
```

- `ocrExcerpt` has a return site at `features/library-media/src/core/scan/excerpt.ts:20` with `text`, `truncated`.

**`features/library-media/src/core/scan/fields.ts`**

```ts
// 26 · Keep · preserve behavior at the applicable shared boundary.
export function extractFields({ pages, schema }: { pages: OcrPage[]; schema: FieldsSchema })
```

- `extractFields` has a return site at `features/library-media/src/core/scan/fields.ts:37` with `columns`, `rows`.

**`features/library-media/src/core/scan/layout.ts`**

```ts
// 3 · Keep · preserve behavior at the applicable shared boundary.
export function bounds(words: OcrWord[]): Region

// 12 · Keep · shared data or error contract used by the listed surface.
export type ScanLine = { page: number; words: OcrWord[]; box: Region };

// 15 · Keep · preserve behavior at the applicable shared boundary.
export function visualLines({ page, lines }: OcrPage): ScanLine[]

// 33 · Keep · preserve behavior at the applicable shared boundary.
export function cellOf({ words, page, raw }: { words: OcrWord[]; page: number; raw?: string }): ExtractCell

// 40 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const labelKey = (label: string) => …

// 41 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const aliasKeys = ({ name, labels = [] }: ScanColumn) => …

// 69 · Keep · preserve behavior at the applicable shared boundary.
export function findLabel({ words, aliases, start = 0 }: { words: OcrWord[]; aliases: string[]; start?: number })
```

- `bounds` has a return site at `features/library-media/src/core/scan/layout.ts:4` with `left`, `right`, `top`, `bottom`.
- `cellOf` has a return site at `features/library-media/src/core/scan/layout.ts:37` with `raw`, `truncated`, `source`.

**`features/library-media/src/core/scan/ports.ts`**

```ts
// 1 · Keep · shared data or error contract used by the listed surface.
export type SaveReviewSheet = (input: {
  id: string; name: string; columns: string[]; rows: (string | number | boolean | Date | null)[][];
  tags: string[]; source: string; validate: () => void;
}) => Promise<import('@difm/contracts').LibraryItem>;
```

**`features/library-media/src/core/scan/recognize.ts`**

```ts
// 5 · Keep · preserve behavior at the applicable shared boundary.
export function makePage({ page, engine, lines }: Pick<OcrPage, 'page' | 'engine' | 'lines'>): OcrPage
```

- `makePage` has a return site at `features/library-media/src/core/scan/recognize.ts:10` with `page`, `engine`, `text`, `lines`.

**`features/library-media/src/core/scan/table.ts`**

```ts
// 84 · Keep · preserve behavior at the applicable shared boundary.
export function extractTable({ pages, schema }: { pages: OcrPage[]; schema: TableSchema })
```

- `extractTable` has a return site at `features/library-media/src/core/scan/table.ts:95` with `columns`, `rows`.

**`features/library-media/src/core/scan/words.ts`**

```ts
// 5 · Keep · preserve behavior at the applicable shared boundary.
export function boundedWord(word: OcrWord): OcrWord[]
```

</details>

#### 3. What stays in DIFM

Expose `OcrStore`, `ScanVision`, bounded raster/recognizer ports and review artifact storage. DIFM owns authorized Library file access, per-user vision selection/model/vault, Library item IDs/tags, persistence root and scan view wording.

#### 4. Dependencies

Manifest sources `features/library-media/package.json`.

- Jini imports none in the scoped sources.
- Third-party/runtime `tesseract.js`, `@tesseract.js-data/eng` (resolved at runtime by `features/library-media/src/adapters/tesseract-worker.ts:12-20`). Native modules `node:path`, `node:sqlite`, `node:url`, `node:worker_threads`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `features/library-media/src/adapters/optional-media.ts`
- `features/library-media/src/adapters/worker-entry.ts`
- `features/library-media/src/core/image-processor.ts`
- `features/library-media/src/core/index.ts`

#### 5. Edge cases

Admit supported images and PDFs up to 64 MiB. Reject incomplete PDF reads. Request a single photo raster bounded to 2,400 × 2,400. Select up to 24 consecutive pages, defaulting to the full document subject to that limit (`packages/contracts/src/ocr.ts:3-12`, `features/library-media/src/adapters/scan/raster.ts:7-25`, `features/library-media/src/adapters/scan/operations.ts:15-28`).

Combine shutdown and caller signals with a 15-minute deadline. Local OCR has a 90-second per-page budget. Validate before every raster and again before storing the completed batch. Close reader and source in cleanup. Persist page, engine, text and lines by item and page, without a separate engine version or automatic scan cache hit. Limit each page to 2,400 words and 24,000 text characters. Require full range coverage and usable words for extraction. Return empty raw values for unmatched requested fields and keep source bounds for matches (`features/library-media/src/adapters/ocr.ts:8-43`, `features/library-media/src/adapters/scan/operations.ts:22-57`, `features/library-media/src/adapters/scan/store.ts:4-40`, `features/library-media/src/core/scan/recognize.ts:3-11`, `features/library-media/src/core/scan/fields.ts:18-38`).

#### 6. Existing tests

Move fixtures for recognized text/field/table assertions from `development/tool-coverage/behavior-c.test.mjs:460` and scanned PDF portions of `development/tool-coverage/behavior-pdf-pages.test.mjs:99`. Keep desktop reviews and route choice in DIFM.

#### 7. Deleted afterwards

Remove `features/library-media/src/core/scan/`, `features/library-media/src/adapters/ocr.ts`, `features/library-media/src/adapters/tesseract-worker.ts`, `features/library-media/src/adapters/scan/operations.ts`, `features/library-media/src/adapters/scan/raster.ts`, `features/library-media/src/adapters/scan/store.ts` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `features/library-media/src/adapters/index.ts:5`
- `features/library-media/src/adapters/scan/reviews.ts:3`
- `features/library-media/src/adapters/scan/service.ts:8,9,10,12,13,14`
- `features/library-media/src/core/index.ts:15,16`
- `features/library-media/src/tools/library.ts:8`
- `features/library-media/src/tools/renderer.ts:7,9`
- `features/library-media/src/tools/scan.ts:9,10`

#### 8. Size and risk

**L**. Worker budgets, coordinates and recognition provenance.

### C21 Stall watchdog and incident log

#### 1. Source

**81 non-test lines** across 2 files.

- `apps/desktop/src/main/composition/diagnostics/local-log.ts:1-30`
- `apps/desktop/src/main/composition/diagnostics/stall-watchdog.ts:1-51`

#### 2. Public surface to keep

**`apps/desktop/src/main/composition/diagnostics/local-log.ts`**

```ts
// 9 · Keep · preserve behavior at the applicable shared boundary.
export function openErrorLog(userData: string)
```

- `openErrorLog` has a return site at `apps/desktop/src/main/composition/diagnostics/local-log.ts:19` with `list`, `get`, `add`.

**`apps/desktop/src/main/composition/diagnostics/stall-watchdog.ts`**

```ts
// 8 · Keep · preserve behavior at the applicable shared boundary.
export function createStallWatchdog(report: (stall: Stall) => void, now = () => performance.now())

// 34 · Keep · preserve behavior at the applicable shared boundary.
export function installMainStallWatchdog(report: (stall: Stall) => void)

// 49 · Keep · preserve behavior at the applicable shared boundary.
export function measureMainWork<T>(operation: string, work: () => T): T

// Local types referenced by the signatures above
type Stall = { operation: string; durationMs: number };
```

- `createStallWatchdog` has a return site at `apps/desktop/src/main/composition/diagnostics/stall-watchdog.ts:13` with `sample`, `measure`.
- `installMainStallWatchdog` has a return site at `apps/desktop/src/main/composition/diagnostics/stall-watchdog.ts:41` with `close`.

#### 3. What stays in DIFM

Expose `StallReporter` and `IncidentLogHost` for row schema, directory, warning and operation labels. DIFM keeps diagnostics IPC, local log naming and crash/catalog wording.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime `zod`. Native modules `node:fs`, `node:path`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `apps/desktop/src/contracts/diagnostics.ts`
- `apps/desktop/src/main/composition/diagnostics/catalog.ts`

#### 5. Edge cases

Sample at 25 ms; durations greater than 200 ms round up. Subtract known attributed measurement time from loop delay, avoid double attribution, use an unref'ed timer and clear the active measurement hook only when closing its current installation. Each install creates a timer. Reject the entire saved array if it exceeds 200 rows, tolerate missing/corrupt storage, insert newest by ID, write owner-only temporary and atomic rename (`apps/desktop/src/main/composition/diagnostics/stall-watchdog.ts:3-50`, `apps/desktop/src/main/composition/diagnostics/local-log.ts:6-30`).

#### 6. Existing tests

Move the injected-clock nested attribution case in `apps/desktop/src/main/composition/diagnostics/stall-watchdog.test.ts`; keep adjacent `apps/desktop/src/main/composition/diagnostics/incidents.test.ts` for masking and product incident formatting.

- `apps/desktop/src/main/composition/diagnostics/stall-watchdog.test.ts` covers reports synchronous blocks strictly over 200 ms without counting a nested block twice (L5).

#### 7. Deleted afterwards

Remove the migrated implementations at `apps/desktop/src/main/composition/diagnostics/stall-watchdog.ts`, `apps/desktop/src/main/composition/diagnostics/local-log.ts` once Jini ships their replacements. Keep a DIFM adapter for the port and stable existing composition entry.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/main/composition/diagnostics/dispatcher.ts:1`
- `apps/desktop/src/main/composition/diagnostics/index.ts:7`
- `apps/desktop/src/main/index.ts:3`

Also migrate or retarget these consumers and source checks.

- `apps/desktop/src/main/composition/diagnostics/stall-watchdog.test.ts:3`

#### 8. Size and risk

**M**. Preserve attribution and crash-safe incident snapshots.

### C22 Workspace backups

#### 1. Source

**921 non-test lines** across 8 files.

- `features/admin/src/adapters/backups/archive.ts:1-193`
- `features/admin/src/adapters/backups/disk.ts:1-47`
- `features/admin/src/adapters/backups/encryption.ts:1-58`
- `features/admin/src/adapters/backups/restore.ts:1-140`
- `features/admin/src/adapters/backups/retention.ts:1-30`
- `features/admin/src/adapters/backups/schedule.ts:1-39`
- `features/admin/src/adapters/backups/service.ts:1-178`
- `features/admin/src/adapters/backups/snapshot.ts:1-236`

#### 2. Public surface to keep

**`features/admin/src/adapters/backups/archive.ts`**

```ts
// 12 · Drop · DIFM layout, key registry or archive naming policy, injected into the replacement.
export const databaseNames = ['app.db', 'chats.db'] as const

// 13 · Drop · DIFM layout, key registry or archive naming policy, injected into the replacement.
export const pluginRoots = ['plugins', 'agent-plugins'] as const

// 14 · Drop · DIFM layout, key registry or archive naming policy, injected into the replacement.
export const directoryNames = ['library', ...pluginRoots] as const

// 15 · Drop · DIFM layout, key registry or archive naming policy, injected into the replacement.
export const keyNames = vaultKeyFiles

// 16 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const sha256 = /^[0-9a-f]{64}$/u

// 29 · Keep · shared data or error contract used by the listed surface.
export type BackupFile = { name: string; source: string | Buffer };

// 97 · Keep · preserve behavior at the applicable shared boundary.
export async function writeArchive({ file, sources, includesSecrets, createdAt }: {
  file: string; sources: AsyncIterable<BackupFile>; includesSecrets: boolean; createdAt: string;
})

// 119 · Keep · preserve behavior at the applicable shared boundary.
export async function readAt(file: FileHandle, size: number, position: number)

// 162 · Keep · preserve behavior at the applicable shared boundary.
export async function verifyArchive({ source, target, encrypted }: { source: string; target?: string; encrypted: boolean })

// 178 · Keep · preserve behavior at the applicable shared boundary.
export async function* pluginFiles(root: string, relative: string): AsyncGenerator<BackupFile>

// 192 · Drop · DIFM layout, key registry or archive naming policy, injected into the replacement.
export const backupFileName = (createdAt: string, encrypted: boolean, automatic = false) => …
```

**`features/admin/src/adapters/backups/disk.ts`**

```ts
// 4 · Keep · preserve behavior at the applicable shared boundary.
export async function syncFile(file: string)

// 9 · Keep · preserve behavior at the applicable shared boundary.
export async function syncDirectory(directory: string)

// 20 · Keep · preserve behavior at the applicable shared boundary.
export async function moveWorkspacePath(source: string, target: string)

// 35 · Keep · preserve behavior at the applicable shared boundary.
export async function removeReplacedWorkspace(directory: string)

// 41 · Keep · preserve behavior at the applicable shared boundary.
export async function optionalPathInfo(file: string)
```

**`features/admin/src/adapters/backups/encryption.ts`**

```ts
// 21 · Keep · preserve behavior at the applicable shared boundary.
export async function encryptArchive(source: string, target: string, passphrase: string)

// 38 · Keep · preserve behavior at the applicable shared boundary.
export async function decryptArchive(source: string, target: string, passphrase?: string)
```

**`features/admin/src/adapters/backups/restore.ts`**

```ts
// 9 · Drop · DIFM layout, key registry or archive naming policy, injected into the replacement.
export const restorePaths = (userData: string) => …

// 21 · Keep · preserve behavior at the applicable shared boundary.
export async function exists(file: string)

// 28 · Keep · preserve behavior at the applicable shared boundary.
export async function publishRestore({ target, pending }: { target: string; pending: string })

// 130 · Keep · preserve behavior at the applicable shared boundary.
export async function recoverWorkspaceRestore(userData: string, report?: AdminFailure)
```

**`features/admin/src/adapters/backups/retention.ts`**

```ts
// 7 · Keep · preserve behavior at the applicable shared boundary.
export function expiredBackups(records: readonly BackupRecord[], latest: BackupRecord): string[]
```

**`features/admin/src/adapters/backups/schedule.ts`**

```ts
// 12 · Keep · preserve behavior at the applicable shared boundary.
export async function readBackupSchedule(root: string): Promise<BackupSchedule>

// 22 · Keep · preserve behavior at the applicable shared boundary.
export function nextBackup(interval: BackupInterval, failed?: true): BackupSchedule

// 27 · Keep · preserve behavior at the applicable shared boundary.
export function saveBackupSchedule(root: string, data: BackupSchedule)

// 31 · Keep · shared data or error contract used by the listed surface.
export type BackupConditions = () => { idleSeconds: number; onBattery: boolean };

// 33 · Keep · preserve behavior at the applicable shared boundary.
export async function canStartAutomaticBackup(pending: string, conditions?: BackupConditions)
```

- `nextBackup` has a return site at `features/admin/src/adapters/backups/schedule.ts:24` with `interval`, `...failed && { failed }`, `nextAt`.

**`features/admin/src/adapters/backups/service.ts`**

```ts
// 136 · Keep · preserve behavior at the applicable shared boundary.
export async function startWorkspaceBackups(ports: BackupPorts): Promise<BackupPort & { close(): Promise<void> }>

// Local types referenced by the signatures above
type BackupPorts = Context & { backupConditions?: BackupConditions; changed: () => void; report?: AdminFailure };
type Context = { userData: string; env: NodeJS.ProcessEnv };
```

- `startWorkspaceBackups` has a return site at `features/admin/src/adapters/backups/service.ts:145` with `list`, `create`, `schedule`, `download`, `restore`, `cancelRestore`, `close`.

**`features/admin/src/adapters/backups/snapshot.ts`**

```ts
// 145 · Keep · preserve behavior at the applicable shared boundary.
export async function* captureWorkspace({ userData, staging, includesSecrets, env }: {
  userData: string; staging: string; includesSecrets: boolean; env: NodeJS.ProcessEnv;
}): AsyncGenerator<BackupFile>

// 208 · Keep · preserve behavior at the applicable shared boundary.
export async function verifyWorkspace(ports: VerifyPorts)

// 230 · Keep · preserve behavior at the applicable shared boundary.
export function verifyCapturedData({ staging, entries, userData }: { staging: string; entries: Entry[]; userData: string })

// Local types referenced by the signatures above
type VerifyPorts = {
  root: string; userData: string; entries: Entry[]; encrypted: boolean; env: NodeJS.ProcessEnv; prepareRestore: boolean;
};

type Entry = { name: string; size: number; sha256: string };
```

#### 3. What stays in DIFM

Expose `WorkspaceSnapshotHost` for database/file names, per-db verifier and secret policy, file enumeration, replace/restore targets and app restart; `BackupScheduleHost` supplies retention/location, quiet/lock information, clock and diagnostics. DIFM keeps `app.db`, `chats.db`, library, plugin roots, vault key policy, permissions, UI copy and restart confirmation.

#### 4. Dependencies

Manifest sources `features/admin/package.json`.

- Jini imports `@jini-ai/agent-plugins/lifecycle`, `@jini-ai/platform/fs`, `@jini-ai/platform/secrets`.
- Third-party/runtime `zod`. Native modules `node:crypto`, `node:fs`, `node:fs/promises`, `node:path`, `node:sqlite`, `node:stream`, `node:stream/promises`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `features/admin/src/core/index.ts`
- `features/admin/src/core/ports.ts`

#### 5. Edge cases

Verify SQLite integrity and foreign keys, referenced Library blobs, plugin assets and required vault keys. Preserve archive magic and version compatibility, path checks, the 16 MiB manifest and 50,000-entry limits, digest and size checks, temporary files and cleanup. Exclude vault rows from unencrypted backups. Keep passphrase encryption and staging separate from restart-time promotion, commit markers, rollback and the failed-restore marker (`features/admin/src/adapters/backups/archive.ts`, `features/admin/src/adapters/backups/snapshot.ts:25-236`, `features/admin/src/adapters/backups/encryption.ts:1-58`, `features/admin/src/adapters/backups/disk.ts`, `features/admin/src/adapters/backups/restore.ts`).

Defer automatic backup without host conditions, during a pending restore, on battery or before three idle minutes. Prune only marked, unencrypted automatic archives with valid times. Pin the new copy, preserve the newest future copy on clock rollback and keep the closest samples to ages 1, 2, 5, 14 and 30 days (`features/admin/src/adapters/backups/schedule.ts:33-39`, `features/admin/src/adapters/backups/retention.ts:5-30`).

#### 6. Existing tests

Move `features/admin/src/adapters/backups/{automatic,retention,schedule}.test.ts` for recurring cadence, incomplete files and known retention boundaries. Keep DIFM schema/key restore checks and add generic restart/promotion recovery fixtures around the existing adapter behavior.

- `features/admin/src/adapters/backups/automatic.test.ts` covers due work waits for idle, external power and no staged restore (L10) and a live WAL database restores with complete transactions and passes integrity checks (L29).
- `features/admin/src/adapters/backups/retention.test.ts` covers one archive can cover multiple targets across gaps (L24) and a backward clock jump preserves the successful copy and the newest timestamp (L29) and a dense history keeps the closest copy at each age (L33).
- `features/admin/src/adapters/backups/schedule.test.ts` covers only new workspaces default to daily, preserving saved and legacy schedules (L11) and the agent can read the initial daily schedule and change it through the registry (L34).

#### 7. Deleted afterwards

Remove `features/admin/src/adapters/backups/` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `features/admin/src/adapters/index.ts:5,6`
- `features/admin/src/testing/backups.ts:9,10,11`

Also migrate or retarget these consumers and source checks.

- `features/admin/src/adapters/backups/automatic.test.ts:7,8`
- `features/admin/src/adapters/backups/retention.test.ts:6,7,8,9,10`
- `features/admin/src/adapters/backups/schedule.test.ts:8,9`

#### 8. Size and risk

**L**. Compatibility and interruption recovery across multiple files.

### C23 Structured memory

#### 1. Source

**341 non-test lines** across 7 files.

- `packages/memory/src/index.ts:1-6`
- `packages/memory/src/memory.ts:1-89`
- `packages/memory/src/migration.ts:1-59`
- `packages/memory/src/model.ts:1-34`
- `packages/memory/src/recall.ts:1-31`
- `packages/memory/src/sqlite.ts:1-79`
- `packages/memory/src/write-policy.ts:1-43`

#### 2. Public surface to keep

**`packages/memory/src/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createMemory, type Memory } from './memory.js';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { memorySchemaV1, migrateMemory } from './migration.js';

// 3 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createSqliteMemoryStorage } from './sqlite.js';

// 4 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { memoryKinds, memoryQueryLimit, memoryTextLimit, type MemoryDraft, type MemoryEntry, type MemoryKind, type MemoryPage, type MemoryPageInput,
  type MemoryState, type MemoryStorage } from './model.js';

// 6 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { MemoryInputError } from './write-policy.js';
```

**`packages/memory/src/memory.ts`**

```ts
// 74 · Keep · preserve behavior at the applicable shared boundary.
export function createMemory({ storage, now, newId }: MemoryPorts)

// 89 · Keep · shared data or error contract used by the listed surface.
export type Memory = ReturnType<typeof createMemory>;

// Local types referenced by the signatures above
type MemoryPorts = { storage: MemoryStorage; now: () => number; newId: () => string };
```

- `createMemory` has a return site at `packages/memory/src/memory.ts:75` with `...bindWrites({ storage, now, newId })`, `list`, `search`, `digest`.

**`packages/memory/src/migration.ts`**

```ts
// 2 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const memorySchemaV1 = `
  CREATE TABLE IF NOT EXISTS memory_entries (
    entry_rowid INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    text TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('fact', 'preference', 'instruction')),
    state TEXT NOT NULL CHECK (state IN ('accepted', 'candidate')),
    pinned INTEGER NOT NULL CHECK (pinned IN (0, 1) AND (state = 'accepted' OR pinned = 0)),
    source TEXT NOT NULL CHECK (source IN ('user', 'assistant')),
    source_run_id TEXT,
    created_at INTEGER NOT NULL,
    used_at INTEGER,
    CHECK ((source = 'assistant') = (source_run_id IS NOT NULL)),
    CHECK (state = 'accepted' OR source = 'assistant'),
    UNIQUE (kind, text)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS memory_entries_recall ON memory_entries(state, pinned, COALESCE(used_at, created_at) DESC, created_at DESC, id);
  CREATE INDEX IF NOT EXISTS memory_entries_candidates ON memory_entries(state, source_run_id);
  CREATE VIRTUAL TABLE IF NOT EXISTS memory_entries_fts USING fts5(
    text, content='memory_entries', content_rowid='entry_rowid', tokenize='unicode61'
  );
  CREATE TRIGGER IF NOT EXISTS memory_entries_fts_insert AFTER INSERT ON memory_entries BEGIN
    INSERT INTO memory_entries_fts (rowid, text) VALUES (new.entry_rowid, new.text);
  END;
  CREATE TRIGGER IF NOT EXISTS memory_entries_fts_delete AFTER DELETE ON memory_entries BEGIN
    INSERT INTO memory_entries_fts (memory_entries_fts, rowid, text) VALUES ('delete', old.entry_rowid, old.text);
  END;
  CREATE TRIGGER IF NOT EXISTS memory_entries_fts_update AFTER UPDATE OF text ON memory_entries WHEN old.text <> new.text BEGIN
    INSERT INTO memory_entries_fts (memory_entries_fts, rowid, text) VALUES ('delete', old.entry_rowid, old.text);
    INSERT INTO memory_entries_fts (rowid, text) VALUES (new.entry_rowid, new.text);
  END;
`

// 39 · Keep · preserve behavior at the applicable shared boundary.
export function migrateMemory({ db }: { db: Pick<import('node:sqlite').DatabaseSync, 'prepare' | 'exec'> })
```

**`packages/memory/src/model.ts`**

```ts
// 1 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const memoryKinds = ['fact', 'preference', 'instruction'] as const

// 2 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const memoryTextLimit = 500

// 3 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const memoryQueryLimit = 240

// 4 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const memoryPageSize = 20

// 5 · Keep · shared data or error contract used by the listed surface.
export type MemoryKind = typeof memoryKinds[number];

// 6 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type MemoryState = 'accepted' | 'candidate';

// 8 · Keep · shared data or error contract used by the listed surface.
export type MemoryDraft = { text: string; kind: MemoryKind; conversationId?: string };

// 9 · Keep · shared data or error contract used by the listed surface.
export type MemoryEntry = MemoryDraft & {
  id: string;
  conversationId: string;
  state: MemoryState;
  pinned: boolean;
  source: 'user' | 'assistant';
  sourceRunId: string | null;
  createdAt: number;
  usedAt: number | null;
};

// 20 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type MemoryPageInput = { state: MemoryState; query: string; offset: number };

// 21 · Keep · shared data or error contract used by the listed surface.
export type MemoryPage = { entries: MemoryEntry[]; nextOffset: number | null };

// 23 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export interface MemoryStorage {
  insert(input: MemoryEntry): 'saved' | 'duplicate' | 'full';
  getCandidate(input: { id: string }): MemoryEntry | undefined;
  edit(input: MemoryDraft & { id: string }): 'saved' | 'missing' | 'duplicate';
  pin(input: { id: string; pinned: boolean }): boolean;
  decide(input: { id: string; accept: boolean }): boolean;
  delete(input: { id: string }): boolean;
  list(input: { state: MemoryState; match: string; limit: number; offset: number; conversationId?: string }): MemoryEntry[];
  pinned(input: { limit: number; conversationId: string }): MemoryEntry[];
  unpinned(input: { match: string; limit: number; conversationId: string }): MemoryEntry[];
  touch(input: { ids: string[]; at: number }): void;
}
```

**`packages/memory/src/recall.ts`**

```ts
// 12 · Keep · preserve behavior at the applicable shared boundary.
export function memoryMatch({ query, mode }: { query: string; mode: 'search' | 'recall' })

// 20 · Keep · preserve behavior at the applicable shared boundary.
export function renderDigest({ entries }: { entries: MemoryEntry[] })
```

- `renderDigest` has a return site at `packages/memory/src/recall.ts:30` with `text`, `ids`.

**`packages/memory/src/sqlite.ts`**

```ts
// 57 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createSqliteMemoryStorage({ db }: { db: Sqlite }): MemoryStorage

// Local types referenced by the signatures above
type Sqlite = Pick<DatabaseSync, 'prepare'>;
```

- `createSqliteMemoryStorage` has a return site at `packages/memory/src/sqlite.ts:72` with `...bindWrites({ db })`, `list`, `pinned`, `unpinned`.

**`packages/memory/src/write-policy.ts`**

```ts
// 6 · Keep · shared data or error contract used by the listed surface.
export class MemoryInputError extends Error {}

// 26 · Keep · preserve behavior at the applicable shared boundary.
export function validateDraft({ text, kind, conversationId = '' }: MemoryDraft): Required<MemoryDraft>
```

- `validateDraft` has a return site at `packages/memory/src/write-policy.ts:42` with `text`, `kind`, `conversationId`.

#### 3. What stays in DIFM

Expose `MemoryStorage` and `MemoryPorts`, clock/id, normalization/write validation and migrations by delegated table/schema ownership. DIFM supplies memory owner/key/version, privacy and human review, learning integration, screen routes and localized guidance.

#### 4. Dependencies

Manifest sources `packages/memory/package.json`.

- Jini imports `@jini-ai/core`, `@jini-ai/diagnostics/redaction/secrets-only`, `@jini-ai/memory`.
- Third-party/runtime no external package imports. Native modules `node:sqlite`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Support fact/preference/instruction, candidate and accepted states, with a direct delete operation and host-managed Trash, optional source linkage and pinned entries. Validate entries up to 500 characters against the write-policy patterns. Search takes the first 240 query characters and ANDs up to 12 distinct prefix terms. Recall considers 2,400 characters, filters ignored terms and uses OR. Cap candidates at 200 total and 8 per source run, and dedupe by kind, text and conversation. Candidate rejection deletes only the open candidate. Return 20-entry browse pages and recall digest of up to 8 entries within 2,200 characters, prioritizing pinned followed by matched/recent accepted entries and touching only accepted rows (`packages/memory/src/model.ts:1-6`, `packages/memory/src/sqlite.ts:17-78`, `packages/memory/src/recall.ts:3-31`). SQLite unicode FTS updates on writes; recall accepted records only and preserve ranking, scope, ID deduplication and stable output (`packages/memory/src/{model,write-policy,memory,recall,sqlite,migration}.ts`; ranges above).

#### 6. Existing tests

Port memory service transition/recall/validation assertions that use `packages/memory` in `apps/desktop/src/main/learning/learning-service.test.ts`. Keep reviewed chat operation, pin and Trash integration in `development/tool-coverage/behavior-e.test.mjs:225`.

#### 7. Deleted afterwards

Retire `packages/memory/` when its migration and store ship. Leave app policy/defaults in DIFM.

Import and re-export sites to update for moved symbols.

- `apps/desktop/scripts/demo/profile.ts:11`
- `apps/desktop/src/main/memory/ipc.ts:3`
- `features/chat/src/adapters/memory.ts:2`
- `features/chat/src/react/MemoryEditor.tsx:3`
- `features/chat/src/react/MemoryEntries.tsx:3`
- `features/chat/src/react/MemoryPage.tsx:3`
- `features/chat/src/react/memory-view.ts:2`
- `features/chat/src/tools/memory-actions.ts:3`
- `features/chat/src/tools/memory-schemas.ts:1`
- `features/chat/src/tools/memory-tools.ts:4`
- `packages/contracts/src/memory.ts:1`

Also migrate or retarget these consumers and source checks.

- `apps/desktop/src/main/learning/learning-service.test.ts:4`
- `development/scripts/parity-inventory.ts:64`

Check `package.json:27`, `apps/desktop/package.json:21-22,75`, `features/chat/package.json:44`, `packages/contracts/package.json:54` for workspace dependencies and build filters.

#### 8. Size and risk

**L**. Migrations, FTS behavior and reviewed write policy.

### C24 Post-turn learning

#### 1. Source

**444 non-test lines** across 12 files.

- `features/learning/src/adapters/changes.ts:1-52`
- `features/learning/src/adapters/context.ts:1-32`
- `features/learning/src/adapters/index.ts:1-4`
- `features/learning/src/adapters/migration.ts:1-40`
- `features/learning/src/adapters/proposals.ts:1-38`
- `features/learning/src/adapters/review.ts:1-53`
- `features/learning/src/adapters/service.ts:1-32`
- `features/learning/src/adapters/store.ts:1-89`
- `features/learning/src/core/due-gate.ts:1-26`
- `features/learning/src/core/policy.ts:1-30`
- `features/learning/src/core/review-model.ts:1-23`
- `features/learning/src/core/review-prompt.ts:1-25`

#### 2. Public surface to keep

**`features/learning/src/adapters/changes.ts`**

```ts
// 16 · Keep · preserve behavior at the applicable shared boundary.
export function withUndoAvailability(ctx: LearningContext, event: LearningEvent): LearningEvent

// 21 · Keep · preserve behavior at the applicable shared boundary.
export function undoEvent(ctx: LearningContext, { id }: { id: string })

// 31 · Keep · preserve behavior at the applicable shared boundary.
export function decideEvent(ctx: LearningContext, { id, accept }: { id: string; accept: boolean })

// 42 · Keep · preserve behavior at the applicable shared boundary.
export function editEvent(ctx: LearningContext, { id, text }: { id: string; text: string })
```

- `withUndoAvailability` has a return site at `features/learning/src/adapters/changes.ts:18` with `...event`, `canUndo`.

**`features/learning/src/adapters/context.ts`**

```ts
// 5 · Keep · shared data or error contract used by the listed surface.
export class LearningError extends Error {}

// 7 · Keep · shared data or error contract used by the listed surface.
export type Draft = { text: string; kind: MemoryKindName; conversationId?: string };

// 9 · Keep · shared data or error contract used by the listed surface.
export interface LearningMemory {
  propose(input: { runId: string; draft: Draft }): { status: 'duplicate' } | { status: 'pending'; id: string };
  decide(input: { id: string; accept: boolean }): void;
  edit(input: Draft & { id: string }): void;
  delete(input: { id: string }): void;
}

// 15 · Keep · shared data or error contract used by the listed surface.
export type LearningContext = { store: LearningStore; memory: LearningMemory; now: () => number; newId: () => string; changed: () => void };

// 17 · Keep · preserve behavior at the applicable shared boundary.
export function eventOf({ store }: LearningContext, id: string)

// 24 · Keep · preserve behavior at the applicable shared boundary.
export function recordEvent({ store, now, newId }: LearningContext, input: NewEvent)

// 30 · Keep · preserve behavior at the applicable shared boundary.
export function guarded(work: () => void)

// Local types referenced by the signatures above
type NewEvent = Partial<LearningEvent> & Pick<LearningEvent, 'action' | 'targetKey' | 'status' | 'trigger'>;
```

**`features/learning/src/adapters/index.ts`**

```ts
// 1 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { learningDdl, migrateLearning } from './migration.js';

// 2 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createLearningStore, type LearningStore, type MemoryRow } from './store.js';

// 3 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createLearningService, LearningError, type LearningMemory, type LearningService, type ProposalResult } from './service.js';

// 4 · Keep · re-export shared symbols at the proposed subpath. Product aliases tagged Drop stay in DIFM.
export { createReviewer, type EngineModels, type Reviewer, type ReviewPorts, type SettledTurn } from './review.js';
```

**`features/learning/src/adapters/migration.ts`**

```ts
// 31 · Keep · preserve behavior at the applicable shared boundary.
export function learningDdl()

// 37 · Keep · preserve behavior at the applicable shared boundary.
export function migrateLearning({ kernel }: { kernel: Kernel })

// Local types referenced by the signatures above
type Kernel = Parameters<typeof executeDdl>[0]['kernel'];
```

**`features/learning/src/adapters/proposals.ts`**

```ts
// 5 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type ProposalResult = { status: 'applied' | 'pending' | 'duplicate' | 'blocked'; id?: string; learningId?: string; reason?: string };

// 18 · Keep · preserve behavior at the applicable shared boundary.
export function applyProposal(ctx: LearningContext, { draft, runId, trigger = 'ai', alreadyApplied }: { draft: Draft; runId: string; trigger?: LearningTrigger; alreadyApplied?: number }): ProposalResult

// 32 · Keep · preserve behavior at the applicable shared boundary.
export function backfill(ctx: LearningContext)
```

- `applyProposal` has a return site at `features/learning/src/adapters/proposals.ts:28` with `status`, `id`, `learningId`.

**`features/learning/src/adapters/review.ts`**

```ts
// 4 · Keep · shared data or error contract used by the listed surface.
export type SettledTurn = { runId: string; conversationId: string; messageId: string; agentId: string; status: string };

// 5 · Keep · shared data or error contract used by the listed surface.
export type EngineModels = { models: readonly { id: string }[]; reasoningOptions: readonly string[]; selectedModel: string | null; fastApiOnly: boolean };

// 7 · Keep · shared data or error contract used by the listed surface.
export type ReviewPorts = {
  service: LearningService;
  /** The redacted, bounded exchange for a saved turn. Undefined when it cannot be read. */
  exchange: (turn: SettledTurn) => Promise<(ReviewExchange & { successfulTurns: number }) | undefined>;
  /** Installed models for an engine. Undefined when the engine is unavailable. */
  models: (agentId: string) => Promise<EngineModels | undefined>;
  /** Runs one review turn on the same engine. Never a direct paid API call. */
  run: (input: { agentId: string; model: string | null; reasoning: string | null; prompt: string }) => Promise<string>;
  report: (error: unknown) => void;
};

// 18 · Keep · preserve behavior at the applicable shared boundary.
export function createReviewer({ service, exchange, models, run, report }: ReviewPorts)

// 53 · Keep · shared data or error contract used by the listed surface.
export type Reviewer = ReturnType<typeof createReviewer>;
```

- `createReviewer` has a return site at `features/learning/src/adapters/review.ts:43` with `onSettled`, `drain`.

**`features/learning/src/adapters/service.ts`**

```ts
// 6 · Keep · preserve behavior at the applicable shared boundary.
export { LearningError, type LearningMemory } from './context.js';

// 7 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type { ProposalResult } from './proposals.js';

// 9 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createLearningService(ctx: LearningContext)

// 32 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type LearningService = ReturnType<typeof createLearningService>;
```

- `createLearningService` has a return site at `features/learning/src/adapters/service.ts:12` with `applyProposal`, `feed`, `undo`, `decide`, `edit`, `get`, `attachMessage`, `settings`, `saveSettings`, `reviewApplied`, `alreadyLearned`, `countReview`.

**`features/learning/src/adapters/store.ts`**

```ts
// 5 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const learningPageSize = 30

// 18 · Keep · shared data or error contract used by the listed surface.
export type MemoryRow = { id: string; text: string; kind: 'fact' | 'preference' | 'instruction'; state: 'accepted' | 'candidate'; source: 'user' | 'assistant'; conversationId: string; sourceRunId: string | null };

// 86 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createLearningStore({ db }: { db: DatabaseSync })

// 89 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type LearningStore = ReturnType<typeof createLearningStore>;
```

- `createLearningStore` has a return site at `features/learning/src/adapters/store.ts:87` with `...createEventStore({ db })`, `...createSettingsStore({ db })`.

**`features/learning/src/core/due-gate.ts`**

```ts
// 3 · Keep · shared data or error contract used by the listed surface.
export type TurnFacts = {
  status: string;
  userText: string;
  /** Successful assistant turns in this chat so far, including this one. */
  successfulTurnsInChat: number;
};

// 9 · Keep · shared data or error contract used by the listed surface.
export type GateLimits = { paused: boolean; reviewsToday: number; dailyCap: number; selfReview: boolean; fastApiOnly: boolean };

// 10 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type GateResult = { due: true; trigger: LearningTrigger } | { due: false; reason: 'failed' | 'paused' | 'cap' | 'self' | 'fast-api' | 'not-due' };

// 14 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const periodicEvery = 8

// 16 · Keep · preserve behavior at the applicable shared boundary.
export function reviewDue({ facts, limits }: { facts: TurnFacts; limits: GateLimits }): GateResult
```

- `reviewDue` has a return site at `features/learning/src/core/due-gate.ts:25` with `due`, `reason`.

**`features/learning/src/core/policy.ts`**

```ts
// 1 · Keep · shared data or error contract used by the listed surface.
export type MemoryKindName = 'fact' | 'preference' | 'instruction';

// 2 · Keep · shared data or error contract used by the listed surface.
export type PolicyReason = 'outside-effect' | 'approval-change' | 'credentials' | 'money' | 'contact-details' | 'sensitive-id';

// 3 · Keep · shared data or error contract used by the listed surface.
export type Classification = { risk: 'safe' | 'risky'; reasons: PolicyReason[] };

// 15 · Keep · preserve behavior at the applicable shared boundary.
export function classifyMemory({ text }: { text: string; kind: MemoryKindName }): Classification

// 20 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const maxSafeAppliesPerTurn = 3

// 23 · Keep · preserve behavior at the applicable shared boundary.
export function planApplies({ items, autoApply, alreadyApplied = 0 }: { items: Classification[]; autoApply: boolean; alreadyApplied?: number })
```

- `classifyMemory` has a return site at `features/learning/src/core/policy.ts:17` with `risk`, `reasons`.

**`features/learning/src/core/review-model.ts`**

```ts
// 1 · Keep · shared data or error contract used by the listed surface.
export type ReviewModelChoice = { model: string | null; reasoning: string | null; why: string };

// 17 · Keep · preserve behavior at the applicable shared boundary.
export function pickReviewModel({ overrideModel, overrideReasoning, reasoningOptions = [], ...rest }: Pick & {
  reasoningOptions?: readonly string[]; overrideModel?: string | null; overrideReasoning?: string | null;
}): ReviewModelChoice

// Local types referenced by the signatures above
type Pick = { agentId: string; models: readonly ModelRow[]; selectedModel?: string | null };
type ModelRow = { id: string };
```

- `pickReviewModel` has a return site at `features/learning/src/core/review-model.ts:22` with `...cheaperModel(rest)`, `reasoning`.

**`features/learning/src/core/review-prompt.ts`**

```ts
// 3 · Keep · shared data or error contract used by the listed surface.
export type ReviewExchange = { user: string; assistant: string; previousAssistant?: string };

// 7 · Keep · preserve behavior at the applicable shared boundary.
export function reviewPrompt({ exchange }: { exchange: ReviewExchange })

// 18 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function parseReviewReply({ content }: { content: string })
```

#### 3. What stays in DIFM

Expose `LearningReviewHost` for verified post-turn facts, selected model/engine, memory writers/readers, clock/limits, review persistence and prompts. DIFM keeps settings keys/candidate screens, UI messages, provider choice and user review/approval command bindings.

#### 4. Dependencies

Manifest sources `features/learning/package.json`.

- Jini imports `@jini-ai/db/migrate`.
- Third-party/runtime `zod`. Native modules `node:sqlite`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts/learning`
- `features/learning/src/core/index.ts`

#### 5. Edge cases

The gate skips failures, self-review, fast API-only, paused and cap-reached turns. The current reviewer passes `selfReview: false`, skips already learned runs and counts a review before requesting the model. Detect explicit remember/correction and periodic every 8 turns, including supported Spanish recall cues. Parse up to 10 memories of 500 characters, use policy reasons for external effects, permissions, credentials, money/contact and sensitive identifiers. At most 3 safe auto-applies per turn, account for already-applied and require human review for other decisions. Keep stable model selection fallback, pending/decision audit, exact undo and no surprise changes when turn/store state is stale (`features/learning/src/core/due-gate.ts:9-26`, `features/learning/src/core/policy.ts:6-30`, `features/learning/src/core/review-model.ts`, `features/learning/src/core/review-prompt.ts:3-25`, `features/learning/src/adapters/{service,proposals,review,changes,store}.ts`; ranges above).

#### 6. Existing tests

Move core gate/classification/model cases from `apps/desktop/src/main/learning/learning-core.test.ts` and service cases from `apps/desktop/src/main/learning/learning-service.test.ts`. Keep integrated safe apply/undo/edit and risky approval in `development/tool-coverage/behavior-e.test.mjs:251`.

- `apps/desktop/src/main/learning/learning-service.test.ts` covers a safe preference is applied and shows in the digest, then undo removes it (L21) and a risky instruction waits in Needs review and accepting it applies it (L34) and rejecting a pending item deletes the candidate (L48) and auto-apply off sends even a safe memory to review (L57).

#### 7. Deleted afterwards

Remove `features/learning/src/adapters/`, `features/learning/src/core/due-gate.ts`, `features/learning/src/core/policy.ts`, `features/learning/src/core/review-model.ts`, `features/learning/src/core/review-prompt.ts` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/main/composition/slices/learning.ts:5`
- `features/learning/src/core/index.ts:1,2,3,4`
- `features/learning/src/tools/index.ts:5,6`

#### 8. Size and risk

**L**. Replay-safe decisions and precise undo.

### C25 Snap-grid canvas

#### 1. Source

**246 non-test lines** across 3 files.

- `features/views-design/src/core/canvas-grid.ts:1-47`
- `features/views-design/src/react/playground/Canvas.tsx:1-105`
- `features/views-design/src/react/playground/canvas-hooks.ts:1-94`

#### 2. Public surface to keep

**`features/views-design/src/core/canvas-grid.ts`**

```ts
// 2 · Keep · shared data or error contract used by the listed surface.
export type Place = { x: number; y: number; w: number; h: number };

// 3 · Keep · shared data or error contract used by the listed surface.
export type Cell = { width: number; height: number };

// 5 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const rowHeight = 40

// 9 · Keep · preserve behavior at the applicable shared boundary.
export function clampPlace(place: Place, columns: number): Place

// 15 · Keep · preserve behavior at the applicable shared boundary.
export function dragPlace(start: Place, delta: { dx: number; dy: number }, mode: 'move' | 'resize', cell: Cell, columns: number)

// 25 · Keep · preserve behavior at the applicable shared boundary.
export function keyPlace(place: Place, key: string, resize: boolean, columns: number)

// 33 · Keep · preserve behavior at the applicable shared boundary.
export function boardRows(cards: Place[])

// 40 · Keep · preserve behavior at the applicable shared boundary.
export function freePlace(next: Place, others: Place[]): Place

// 47 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const samePlace = (a: Place, b: Place) => …
```

- `clampPlace` has a return site at `features/views-design/src/core/canvas-grid.ts:11` with `w`, `h`, `x`, `y`.
- `freePlace` has a return site at `features/views-design/src/core/canvas-grid.ts:44` with `...next`, `y`.

**`features/views-design/src/react/playground/Canvas.tsx`**

```ts
// 8 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const canvasHash = '#/playground?tab=canvas'

// 40 · Keep · preserve behavior at the applicable shared boundary.
export function CanvasToast({ ui, toast, hide }: { ui: PlaygroundUi; toast?: Toast; hide: () => void })

// 84 · Keep · preserve behavior at the applicable shared boundary.
export function CanvasBoard({ ui, canvas, children, useCanvasCardsHook = useCanvasCards, useCardActionsHook = useCardActions }: {
  ui: PlaygroundUi; canvas: CanvasCommands; children?: ReactNode;
  useCanvasCardsHook?: typeof useCanvasCards; useCardActionsHook?: typeof useCardActions;
})
```

**`features/views-design/src/react/playground/canvas-hooks.ts`**

```ts
// 6 · Keep · shared data or error contract used by the listed surface.
export type Board = { columns: number; cards: CanvasCard[] };

// 9 · Keep · preserve behavior at the applicable shared boundary.
export function useCanvasCards(canvas: CanvasCommands)

// 33 · Keep · preserve behavior at the applicable shared boundary.
export function useCardDrag({ place, columns, board, commit }: {
  place: Place; columns: number; board: RefObject<HTMLElement | null>; commit: (next: Place) => void;
})

// 65 · Keep · shared data or error contract used by the listed surface.
export type Toast = { message: string; undo?: () => Promise<unknown> };

// 68 · Keep · preserve behavior at the applicable shared boundary.
export function useToast()

// 79 · Keep · preserve behavior at the applicable shared boundary.
export function useChartSearch(canvas: CanvasCommands, query: string, charts?: SavedChart[])
```

- `useCanvasCards` has a return site at `features/views-design/src/react/playground/canvas-hooks.ts:27` with `board`, `failed`, `place`.
- `useCardDrag` has a return site at `features/views-design/src/react/playground/canvas-hooks.ts:62` with `shown`, `dragging`, `handlers`, `key`.
- `useToast` has a return site at `features/views-design/src/react/playground/canvas-hooks.ts:75` with `toast`, `show`, `hide`.
- `useChartSearch` has a return site at `features/views-design/src/react/playground/canvas-hooks.ts:93` with `charts`, `failed`.

#### 3. What stays in DIFM

Expose `GridCanvasHost` for items, chart render slot, move/resize transaction, selection, actions, accessible labels and announcements. DIFM keeps Playground charts/routes, saved board/catalog and menu/theme styles.

#### 4. Dependencies

Manifest sources `features/views-design/package.json`.

- Jini imports none in the scoped sources.
- Third-party/runtime `react`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `features/views-design/src/react/playground/ChartNotesDialog.tsx`
- `features/views-design/src/react/playground/ports.ts`

#### 5. Edge cases

Positions use cells; quantize pointer deltas with round, arrows move a cell, Shift+arrow resizes. Clamp width to 4–24/available columns, height 3–16 and requested y 0–500; collision resolution then slides downward in the same columns and can exceed y=500. Minimum board rows 12 and padding 4. Preserve pointer preview, final collision correction, keyboard movement and host error reporting (`features/views-design/src/core/canvas-grid.ts:1-44`, `features/views-design/src/react/playground/canvas-hooks.ts` and `features/views-design/src/react/playground/Canvas.tsx`).

#### 6. Existing tests

Move grid math and collision tests from `apps/desktop/src/main/playground-canvas.test.ts:26,70`; keep saved charts and named search there and `development/tool-coverage/behavior-d.test.mjs:493`.

#### 7. Deleted afterwards

Remove `features/views-design/src/core/canvas-grid.ts`, `features/views-design/src/react/playground/canvas-hooks.ts`, `features/views-design/src/react/playground/Canvas.tsx` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `features/views-design/src/core/index.ts:7`
- `features/views-design/src/react/index.ts:15`
- `features/views-design/src/react/playground/OpenChartButton.tsx:4`
- `features/views-design/src/react/playground/Playground.tsx:4`
- `features/views-design/src/react/playground/SavedCharts.tsx:6,7`

#### 8. Size and risk

**M**. Same pointer, keyboard and overlap placement.

### C26 Media previews and transforms

#### 1. Source

**395 non-test lines** across 7 files.

- `features/library-media/src/adapters/ffmpeg.ts:1-67`
- `features/library-media/src/adapters/file-kind.ts:1-35`
- `features/library-media/src/adapters/previews.ts:1-49`
- `features/library-media/src/adapters/sharp-worker.ts:1-121`
- `features/library-media/src/adapters/sharp.ts:1-72`
- `features/library-media/src/adapters/svg.ts:1-43`
- `features/library-media/src/adapters/worker-entry.ts:1-8`

#### 2. Public surface to keep

**`features/library-media/src/adapters/ffmpeg.ts`**

```ts
// 53 · Keep · preserve behavior at the applicable shared boundary.
export function createVideoPreview({ env, platform }: { env: NodeJS.ProcessEnv; platform: NodeJS.Platform })
```

**`features/library-media/src/adapters/file-kind.ts`**

```ts
// 27 · Keep · preserve behavior at the applicable shared boundary.
export async function identifyLibraryFile({ name, head }: { name: string; head: Uint8Array })
```

- `identifyLibraryFile` has a return site at `features/library-media/src/adapters/file-kind.ts:34` with `mime`, `kind`.

**`features/library-media/src/adapters/previews.ts`**

```ts
// 17 · Keep · preserve behavior at the applicable shared boundary.
export function createLibraryPreviews({ files, env, platform, images }: {
  files: LibraryFileStore; images: ImageProcessor; env: NodeJS.ProcessEnv; platform: NodeJS.Platform;
})

// 49 · Keep · shared data or error contract used by the listed surface.
export type LibraryPreviews = ReturnType<typeof createLibraryPreviews>;
```

- `createLibraryPreviews` has a return site at `features/library-media/src/adapters/previews.ts:32` with `close`, `read`.

**`features/library-media/src/adapters/sharp-worker.ts`**

```ts
// 97 · Keep · shared data or error contract used by the listed surface.
export type ImageOperation = keyof typeof operations;

// 98 · Keep · shared data or error contract used by the listed surface.
export type ImageArguments<K extends ImageOperation> = Parameters<(typeof operations)[K]>[0];
```

**`features/library-media/src/adapters/sharp.ts`**

```ts
// 43 · Keep · preserve behavior at the applicable shared boundary.
export function createImageProcessor(): ImageProcessor

// 59 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const imageProcessor = createImageProcessor()

// 61 · Keep · preserve behavior at the applicable shared boundary.
export function createImageRaster(options: RasterOptions, images = imageProcessor)

// 65 · Keep · preserve behavior at the applicable shared boundary.
export function createImageThumbnail(options: RasterOptions, images = imageProcessor)

// 70 · Keep · preserve behavior at the applicable shared boundary.
export async function renderLocalSvg(svg: string)
```

- `createImageProcessor` has a return site at `features/library-media/src/adapters/sharp.ts:49` with `prepare`, `slice`, `raster`, `dimensions`, `transform`, `renderSvg`.

**`features/library-media/src/adapters/svg.ts`**

```ts
// 11 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const svgMime = 'image/svg+xml'

// 13 · Keep · preserve behavior at the applicable shared boundary.
export function looksLikeSvg(head: Uint8Array)

// 29 · Keep · preserve behavior at the applicable shared boundary.
export function sanitizeSvg(svg: string)
```

**`features/library-media/src/adapters/worker-entry.ts`**

```ts
// 3 · Keep · preserve behavior at the applicable shared boundary.
export function workerEntry({ owner, stem }: { owner: string; stem: string })
```

#### 3. What stays in DIFM

Expose `MediaFileSource`, `ImageProcessor`, optional video tool resolution and notification of worker loss. DIFM owns Library path lookup, preview cache naming, FFmpeg executable selection policy, diagnostics and file classification labels.

#### 4. Dependencies

Manifest sources `features/library-media/package.json`.

- Jini imports none in the scoped sources.
- Third-party/runtime `file-type`, `sharp`. Native modules `node:child_process`, `node:fs`, `node:fs/promises`, `node:path`, `node:url`, `node:util`, `node:worker_threads`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `features/library-media/src/adapters/optional-media.ts`
- `features/library-media/src/core/image-processor.ts`
- `features/library-media/src/core/index.ts`
- `features/library-media/src/core/ports.ts`

#### 5. Edge cases

Sniff from bytes with explicit SVG/text/file fallback, sanitize SVG before Sharp to eliminate external references, cap markup/bytes and pixels, and preserve bounded image geometry including 40 MP / 8,192 height guard on resize. Image and video queues are separate. Cache up to 96 promises keyed by digest and MIME. Close aborts video work and skips new queued work. It does not cancel an image already running. Keep the FFmpeg timeouts and reset the shared Sharp worker on worker failure. Tool availability is OS/executable dependent and an unavailable video preview can be omitted (`features/library-media/src/adapters/{file-kind,svg,sharp,ffmpeg,previews}.ts`, `features/library-media/src/adapters/sharp-worker.ts:15-100`; ranges above).

#### 6. Existing tests

No focused preview worker suite located. Keep app-level Library viewer/import tests; implement bounded transform, sniffing and missing-FFmpeg fixture coverage without native account dependencies.

#### 7. Deleted afterwards

Remove `features/library-media/src/adapters/ffmpeg.ts`, `features/library-media/src/adapters/previews.ts`, `features/library-media/src/adapters/sharp.ts`, `features/library-media/src/adapters/sharp-worker.ts`, `features/library-media/src/adapters/svg.ts`, `features/library-media/src/adapters/worker-entry.ts`, `features/library-media/src/adapters/file-kind.ts` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `features/library-media/src/adapters/blob-files.ts:8`
- `features/library-media/src/adapters/index.ts:2,3,6,9`
- `features/library-media/src/adapters/ocr.ts:5`
- `features/library-media/src/adapters/svg-repair.ts:2`

#### 8. Size and risk

**L**. Native worker packaging and resource limits.

### C27 Web search and readable sources

#### 1. Source

**435 non-test lines** across 9 files.

- `apps/desktop/src/main/adapters/web-source.ts:1-27`
- `plugins/agent/web-search/mcp.json:1-12`
- `plugins/agent/web-search/plugin.json:1-70`
- `plugins/agent/web-search/providers.mjs:1-112`
- `plugins/agent/web-search/rpc.mjs:1-40`
- `plugins/agent/web-search/server.mjs:1-118`
- `plugins/agent/web-search/skills/compare-products/SKILL.md:1-8`
- `plugins/agent/web-search/skills/research-with-citations/SKILL.md:1-25`
- `plugins/agent/web-search/source.mjs:1-23`

#### 2. Public surface to keep

**`apps/desktop/src/main/adapters/web-source.ts`**

```ts
// 21 · Keep · preserve behavior at the applicable shared boundary.
export function webSource({ responseUrl, contentType, text }: { responseUrl: URL; contentType: string; text: string })
```

- `webSource` has a return site at `apps/desktop/src/main/adapters/web-source.ts:26` with `url`, `canonicalUrl`, `observedAt`.

**`plugins/agent/web-search/providers.mjs`**

```js
// 57 · Keep · preserve behavior at the applicable shared boundary.
export function plainText(value, maxLength)

// 93 · Keep · preserve behavior at the applicable shared boundary.
export async function searchDuckDuckGo({ query, signal })

// 100 · Keep · preserve behavior at the applicable shared boundary.
export async function searchBrave({ query, count, signal })
```

**`plugins/agent/web-search/rpc.mjs`**

```js
// 3 · Keep · preserve the stdio tool contract via one shared RPC runner with equivalent schemas, cancellation and shutdown.
export function serve(tools)
```

**`plugins/agent/web-search/server.mjs`**

- **Keep** `web.search` at `plugins/agent/web-search/server.mjs:105` to preserve the executable protocol. Input schema `{ type: 'object', properties: { query: { type: 'string', minLength: 1, maxLength: maxQueryLength }, provider: { enum: ['duckduckgo', 'brave'], default: 'duckduckgo' }, limit: { type: 'integer', minimum: 1, maximum: maxResults, default: defaultLimit }, allowDomains: { ...domains, description: 'Only return these domains and their subdomains when the list is nonempty.' }, denyDomains: { ...domains, description: 'Exclude these domains and their subdomains, even if allowed.' }, }, required: ['query'], additionalProperties: false }`.

**`plugins/agent/web-search/source.mjs`**

```js
// 10 · Keep · preserve behavior at the applicable shared boundary.
export function searchSource({ url, snippet, observedAt })
```

- `searchSource` has a return site at `plugins/agent/web-search/source.mjs:17` with `canonicalUrl`, `observedAt`, `sourceKind`, `expiryStatus`.

#### 3. What stays in DIFM

Expose `PublicSearchTransport`, `ReadableSourceProvider` and injectable clock and credentials. DIFM owns provider enablement/vault, app navigation/sensitive host policy, and formatting of source receipts and chat citations.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime `parse5`. Native modules `node:readline`, `node:url`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Use DuckDuckGo by default or Brave. Default to five results with a ten-result cap, 400-character query, domain filters, eight-second deadline, no redirects and a 1,000,000-byte provider response cap. Strip tracking parameters and fragments, deduplicate canonical URLs and stop at a 7,000-byte result budget. Source classification and expiry are hints from the domain and snippet (`plugins/agent/web-search/server.mjs:6-88`, `plugins/agent/web-search/providers.mjs`, `plugins/agent/web-search/source.mjs:10-23`).

The desktop helper only computes metadata. For HTML it considers a head canonical link, requires the same origin, no credentials and at most 2,048 URL characters, and falls back to the fragment-free response URL. Keep public fetch admission, private destination refusal and content reading in the host (`apps/desktop/src/main/adapters/web-source.ts:3-27`, `apps/desktop/src/main/adapters/public-web.ts`).

#### 6. Existing tests

Retain rejected private fetch integration in `development/tool-coverage/behavior-f.test.mjs:177`; `evals/lib/research.test.mjs` governs host citation/check workflow. Port public transport/canonicalization assertions to Jini.

#### 7. Deleted afterwards

Remove the migrated implementations at `apps/desktop/src/main/adapters/web-source.ts`, `plugins/agent/web-search/` once Jini ships their replacements. Keep public-web and cite-result composition in DIFM.

The local executable is selected at `plugins/agent/web-search/mcp.json:8`. Follow the Group C bundle steps. Add an upstream entry to `plugins/agent/catalog.json` for the manifest ID and stop staging the local directory in the same migration. Retain host contributions and approval wiring.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/main/adapters/public-web.ts:7`

#### 8. Size and risk

**L**. Public outbound policy and citation stability.

### C28 Chat history search

#### 1. Source

**66 non-test lines** across 1 file.

- `features/chat/src/adapters/chat-search.ts:1-66`

#### 2. Public surface to keep

**`features/chat/src/adapters/chat-search.ts`**

```ts
// 34 · Keep · preserve behavior at the applicable shared boundary.
export function bindChatSearch({ db, sqliteTransaction }: { db: DatabaseSync; sqliteTransaction: ChatSqliteTransaction })
```

#### 3. What stays in DIFM

Expose `ChatSearchStore` or SQL schema/transaction adapter, owner scope, clock, redactor and result link factory. DIFM owns chat table/ledger migration compatibility, owner tuple, chat search command and navigation href.

#### 4. Dependencies

Manifest sources `features/chat/package.json`.

- Jini imports none in the scoped sources.
- Third-party/runtime `zod`. Native modules `node:sqlite`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `features/chat/src/adapters/chat-migration.ts`
- `features/chat/src/adapters/sqlite-port.ts`
- `features/chat/src/tools/chat-inputs.ts`

#### 5. Edge cases

Create initial rowid mapping, FTS5 external-content view and insert/update/delete triggers in a single ledgered transaction. Query up to 12 unique lowercased Unicode words as prefix AND, return empty for punctuation, exclude expired and other owner/conversation rows, order by relevance then time/id and limit 20. SQLite computes a 24-token snippet. Redact the title and full message. Use the redacted message in place of the SQL snippet whenever redaction changed the content, then clip to 500 characters and include the host message link (`features/chat/src/adapters/chat-search.ts:9-66`).

#### 6. Existing tests

`development/tool-coverage/behavior-e.test.mjs:164` proves scoped message/link retrieval. Keep that test in DIFM; move query, mutation and isolation scenarios to store fixtures.

#### 7. Deleted afterwards

Remove `features/chat/src/adapters/chat-search.ts` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `features/chat/src/adapters/chat-database.ts:18`
- `features/chat/src/adapters/index.ts:12`

#### 8. Size and risk

**M**. FTS triggers and owner scoping on existing history.

### C29 Chat run watchdog

#### 1. Source

**82 non-test lines** across 1 file.

- `features/chat/src/adapters/chat-run-watchdog.ts:1-82`

#### 2. Public surface to keep

**`features/chat/src/adapters/chat-run-watchdog.ts`**

```ts
// 35 · Keep · preserve behavior at the applicable shared boundary.
export function watchChatRun({ signal, settle, awaitingInput, interactive, idleWarning }: {
  signal: AbortSignal; settle: (outcome: Outcome) => void; awaitingInput?: () => boolean; interactive?: boolean; idleWarning?: (waiting: boolean) => void;
})

// Local types referenced by the signatures above
type Outcome = { status: Reply['status']; message?: string };
```

- `watchChatRun` has a return site at `features/chat/src/adapters/chat-run-watchdog.ts:61` with `observe`, `close`.

#### 3. What stays in DIFM

Expose `ChatRunWatchdogHost` with clock/timers, activity/terminal event mapping, awaiting-input state, settle and waiting-status callback. DIFM keeps messages, run ownership and actual approval/query state.

#### 4. Dependencies

Manifest sources `features/chat/package.json`.

- Jini imports `@jini-ai/protocol`.
- Third-party/runtime no external package imports.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `features/chat/src/adapters/chat-run-projection.ts`

#### 5. Edge cases

Interactive runs start at 150 s startup, 120 s idle after a first session/material event, 30 s warning. Awaiting-input refreshes idle/warning only; 10 min hard deadline applies to all. Terminal usage starts 8 s successful fallback, canceled starts 3 s canceled fallback, meaningful activity clears terminal grace and closes warning. Already-aborted inputs receive cancel handling; close removes the abort listener and all unref'ed timers (`features/chat/src/adapters/chat-run-watchdog.ts:4-82`).

#### 6. Existing tests

Move the idle-stream timer case from `development/om-lessons/regressions.test.mts:144`. It offers Stop without completing the run and clears on real output. Retain stream reattachment and engine routing in DIFM.

#### 7. Deleted afterwards

Remove `features/chat/src/adapters/chat-run-watchdog.ts` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `features/chat/src/adapters/chat-run-stream.ts:9`
- `features/chat/src/adapters/index.ts:8`

Also migrate or retarget these consumers and source checks.

- `development/om-lessons/regressions.test.mts:11`

#### 8. Size and risk

**M**. Streaming event classification and timer races.

### C30 Phone chat, reviews and artifacts

#### 1. Source

**523 non-test lines** across 4 files.

- `features/chat/src/adapters/phone-artifacts.ts:1-65`
- `features/chat/src/adapters/phone-chat.ts:1-285`
- `features/chat/src/adapters/phone-reviews.ts:1-79`
- `features/chat/src/adapters/phone-run-store.ts:1-94`

#### 2. Public surface to keep

**`features/chat/src/adapters/phone-artifacts.ts`**

```ts
// 39 · Keep · preserve behavior at the applicable shared boundary.
export function bindPhoneArtifacts({ slot, store }: { slot: PhoneArtifactSlot; store: Pick<PhoneRunStore, 'files' | 'file'> })
```

- `bindPhoneArtifacts` has a return site at `features/chat/src/adapters/phone-artifacts.ts:64` with `save`, `load`.

**`features/chat/src/adapters/phone-chat.ts`**

```ts
// 22 · Keep · preserve behavior at the applicable shared boundary.
export function phoneResultLink({ configured, browser }: { configured?: string; browser?: string })

// 241 · Keep · preserve behavior at the applicable shared boundary.
export function bindPhoneChat(ports: Ports)

// Local types referenced by the signatures above
type Ports = {
  store: PhoneRunStore; selection: { read: () => AgentSelection | null }; chat: () => Promise<PhoneExecutionPort>;
  history: Promise<EventLog>; link: (id: string) => string; artifacts: { load: (item: { id: string; name: string }) => Promise<PhoneAttachment | undefined> }; usesScopedChatMcp: (input: { id: string }) => boolean; report?: import('@difm/contracts').ChatFailureReporter;
};
```

- `bindPhoneChat` has a return site at `features/chat/src/adapters/phone-chat.ts:255` with `receive`, `reviews`, `stopRun`, `stop`, `drain`.

**`features/chat/src/adapters/phone-reviews.ts`**

```ts
// 3 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export type { PhoneReviewRequest } from '@difm/contracts';

// 9 · Keep · shared data or error contract used by the listed surface.
export type PhoneReviewOutcome = { kind: 'approve' | 'reject' | 'expired' | 'cancelled' };

// 13 · Keep · preserve behavior at the applicable shared boundary.
export function phoneText(text: string)

// 31 · Keep · preserve behavior at the applicable shared boundary.
export function bindPhoneReviews(store: PhoneRunStore)
```

- `bindPhoneReviews` has a return site at `features/chat/src/adapters/phone-reviews.ts:78` with `ask`, `isPending`, `decide`.

**`features/chat/src/adapters/phone-run-store.ts`**

```ts
// 46 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createPhoneRunStore({ db, changed }: { db: DatabaseSync; changed: () => void })

// 94 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type PhoneRunStore = ReturnType<typeof createPhoneRunStore>;

// Local types referenced by the signatures above
type Run = PhoneRunSummary & { pairingId: string; thread: string; prompt: string; result: string; hostRunId: string | null; agentId: string | null };
```

- `createPhoneRunStore` has a return site at `features/chat/src/adapters/phone-run-store.ts:64` with `create`, `detail`, `latest`, `list`, `thread`, `setThread`, `previous`, `running`, `link`, `finish`, `activity`, `file`, `files`, `...reviews`.

#### 3. What stays in DIFM

Expose `RemoteChatHost` for paired route/admission, event log, model launch, log/store, safe attachment publication and reviewed decision handler. DIFM keeps messaging peer selection, app route IDs, review phrasing, file authorization and notifications.

#### 4. Dependencies

Manifest sources `features/chat/package.json`.

- Jini imports `@jini-ai/core`, `@jini-ai/protocol`.
- Third-party/runtime `zod`. Native modules `node:crypto`, `node:sqlite`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `features/chat/src/adapters/chat-run-projection.ts`
- `features/chat/src/adapters/chat-run-stream.ts`
- `features/chat/src/adapters/chat-runs.ts`
- `features/chat/src/tools/phone-artifact.ts`

#### 5. Edge cases

Persist run and receipt IDs and preserve ownership/peer checks for list, transcript, artifact and remote review. Tie cancellation to shutdown, pairing/route revocation, matching request and run deadline. Run lifetime 10 min, stream max 11 min, a closed stream without final reply gets a 5 s grace. Persist only approved visible artifact receipts and bounded/safe summary; reviews have a three-minute expiry and artifacts are limited to six per run and 250 KiB each. Preserve the exact pending request and pairing checks (`features/chat/src/adapters/phone-chat.ts:82-151,245-285`, `features/chat/src/adapters/{phone-run-store,phone-reviews,phone-artifacts}.ts`; ranges above).

#### 6. Existing tests

`development/tool-coverage/behavior-f.test.mjs:201` covers inbox selection and stale review refusal. Keep paired path in DIFM and move transport-neutral state/ownership scenarios.

#### 7. Deleted afterwards

Remove `features/chat/src/adapters/phone-chat.ts`, `features/chat/src/adapters/phone-run-store.ts`, `features/chat/src/adapters/phone-reviews.ts`, `features/chat/src/adapters/phone-artifacts.ts` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `features/chat/src/adapters/index.ts:14,15,16,27`
- `features/chat/src/testing/phone-store.ts:3`

#### 8. Size and risk

**L**. Remote identity, concurrent turn fencing and exact review claims.

### C31 Idle MCP sessions

#### 1. Source

**31 non-test lines** across 1 file.

- `features/extensions/src/adapters/plugins/idle-session.ts:1-31`

#### 2. Public surface to keep

**`features/extensions/src/adapters/plugins/idle-session.ts`**

```ts
// 4 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const pluginIdleMs = 5 * 60_000

// 6 · Keep · preserve behavior at the applicable shared boundary.
export function idleSession(open: Promise<McpSessionPort>, expired: () => void, report?: ExtensionReporter)
```

- `idleSession` has a return site at `features/extensions/src/adapters/plugins/idle-session.ts:24` with `close`, `touch`, `idle`, `use`.

#### 3. What stays in DIFM

Expose generic idle MCP session lease with injected expiration/reporting and timeout policy. DIFM keeps cache eviction key, source labels and diagnostic operation ID.

#### 4. Dependencies

Manifest sources `features/extensions/package.json`.

- Jini imports `@jini-ai/mcp/federation`.
- Third-party/runtime no external package imports.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `features/extensions/src/adapters/failures.ts`

#### 5. Edge cases

Start 5 min unref'ed idle timer immediately, suspend for concurrent uses, restart only after last work settles, and close once including while open is pending. Call `expired()` before awaiting the pending open and close. Explicit close can run during active work. Close failure is reported. Uses after close reject without reopening (`features/extensions/src/adapters/plugins/idle-session.ts:4-31`).

#### 6. Existing tests

No focused idle lifetime test located. Port a fake-timer fixture for pending open, concurrent uses, shutdown, late expiry and failure.

#### 7. Deleted afterwards

Remove `features/extensions/src/adapters/plugins/idle-session.ts` after both the external and local session caches use the federation helper.

Import and re-export sites to update for moved symbols.

- `features/extensions/src/adapters/external-mcp.ts:10`
- `features/extensions/src/adapters/index.ts:26`
- `features/extensions/src/adapters/plugins/local-mcp.ts:9`

#### 8. Size and risk

**S**. Close while opening and allow active users to finish on idle.

### C32 Reviewed skill learning

#### 1. Source

**383 non-test lines** across 3 files.

- `features/extensions/src/adapters/plugins/learned-skill-files.ts:1-27`
- `features/extensions/src/adapters/plugins/skill-learning-store.ts:1-169`
- `features/extensions/src/adapters/plugins/skill-learning.ts:1-187`

#### 2. Public surface to keep

**`features/extensions/src/adapters/plugins/learned-skill-files.ts`**

```ts
// 5 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const learnedPluginId = 'learned-skills'

// 6 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const skillSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u

// 7 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const learnedSkillFile = (name: string) => …

// 8 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const installedSkillKey = ({ id, file }: { id: string; file: string }) => …

// 9 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const isLearnedSkill = (key: string) => …

// 15 · Keep · preserve behavior at the applicable shared boundary.
export function bindSkillFiles({ userData }: { userData: string })
```

- `bindSkillFiles` has a return site at `features/extensions/src/adapters/plugins/learned-skill-files.ts:19` with `read`, `write`.

**`features/extensions/src/adapters/plugins/skill-learning-store.ts`**

```ts
// 157 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createSkillLearningStore({ db, userData, changed }: { db: DatabaseSync; userData: string; changed: () => void })

// 169 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export type SkillLearningStore = ReturnType<typeof createSkillLearningStore>;
```

- `createSkillLearningStore` has a return site at `features/extensions/src/adapters/plugins/skill-learning-store.ts:164` with `...bindSkillHistory({ db, versions, files, usage, reviews })`, `usage`, `reviews`, `head`, `read`.

**`features/extensions/src/adapters/plugins/skill-learning.ts`**

```ts
// 152 · Keep · preserve behavior at the applicable shared boundary.
export function bindSkillLearning(ports: Ports)

// Local types referenced by the signatures above
type Ports = Inputs & {
  chat: () => Promise<{
    isAgentInstalled: (input: { id: string }) => boolean;
    supportsFastModel?: (model: string) => boolean;
    review: (input: ReviewTurn) => Promise<{ content: string }>;
  }>;
  conversations: { loadMessages: (input: { conversationId: string }) => readonly StoredReviewMessage[] | Promise<readonly StoredReviewMessage[]> };
  runs: { drain: () => Promise<unknown> };
  eventLog: Promise<EventLog>;
  changed: () => void;
};
type Inputs = { skills: SkillLearningStore; packages: PluginPackages };

type StoredReviewMessage = { role: string; content: string; id?: string; runId?: string; runStatus?: string; agentId?: string };

type ReviewTurn = { agentId: string; model?: string; prompt: string };
```

- `bindSkillLearning` has a return site at `features/extensions/src/adapters/plugins/skill-learning.ts:156` with `status`, `mark`, `accept`, `drain`.

#### 3. What stays in DIFM

Expose `SkillLearningHost` with captured exchanges/events, model and prompt/redaction, target skill resolution, exact review workflow, file store and durable audit. DIFM retains `learned-skills` plugin ID, feedback UI, engine selection, review/Trash routes and notification copy.

#### 4. Dependencies

Manifest sources `features/extensions/package.json`.

- Jini imports `@jini-ai/platform/fs`, `@jini-ai/protocol`.
- Third-party/runtime `zod`. Native modules `node:crypto`, `node:fs`, `node:path`, `node:sqlite`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `features/extensions/src/adapters/failures.ts`
- `features/extensions/src/adapters/plugins/packages.ts`
- `features/extensions/src/adapters/sqlite.ts`

#### 5. Edge cases

Require a saved assistant exchange and valid original engine/model scope. Bound proposal Markdown to 16,000 characters, validate the skill name and require an unchanged selected target. Check the expected head and archive state inside acceptance. On first edit of an installed skill, preserve its original content as a version. Rollback appends a new version from the requested earlier one. Write immutable files atomically before publishing rows and the head. A SQL rollback does not remove an already written file (`features/extensions/src/adapters/plugins/skill-learning.ts:11-187`, `features/extensions/src/adapters/plugins/skill-learning-store.ts:65-169`, `features/extensions/src/adapters/plugins/learned-skill-files.ts:5-27`).

#### 6. Existing tests

`development/tool-coverage/behavior-e.test.mjs:576` covers reviewed saved skill persistence and distinction from bundled guidance. Keep end-to-end host case and port version/archive/restore behavior with an isolated registry.

#### 7. Deleted afterwards

Remove `features/extensions/src/adapters/plugins/skill-learning.ts`, `features/extensions/src/adapters/plugins/skill-learning-store.ts`, `features/extensions/src/adapters/plugins/learned-skill-files.ts` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `features/extensions/src/adapters/index.ts:28,40,63`
- `features/extensions/src/adapters/plugins/packages.ts:17,18`
- `features/extensions/src/tools/plugins/learned-skill-tool.ts:5,6`
- `features/extensions/src/tools/plugins/skill-create-command.ts:5,6`
- `features/extensions/src/tools/skill-review.ts:3`

#### 8. Size and risk

**L**. Version transitions and install-file/storage consistency.

### C33 Plugin readiness and discovery metadata

#### 1. Source

**197 non-test lines** across 3 files.

- `features/extensions/src/adapters/plugins/credential-declarations.ts:1-36`
- `features/extensions/src/adapters/plugins/search-metadata.ts:1-81`
- `features/extensions/src/adapters/plugins/setup-status.ts:1-80`

#### 2. Public surface to keep

**`features/extensions/src/adapters/plugins/credential-declarations.ts`**

```ts
// 5 · Keep · preserve behavior at the applicable shared boundary.
export function pluginCredentialCards(raw: string)

// 22 · Keep · preserve behavior at the applicable shared boundary.
export async function readPluginCredentials({ packages, pluginId }: { packages: { get(input: { id: string }): Pick<InstalledPackage, 'family'>; file(input: { id: string; file: string }): Promise<string> }; pluginId: string })

// 30 · Keep · preserve behavior at the applicable shared boundary.
export function declaresBearerKey(headers: Readonly<Record<string, string>>)
```

- `readPluginCredentials` has a return site at `features/extensions/src/adapters/plugins/credential-declarations.ts:25` with `cards`, `aliases`.

**`features/extensions/src/adapters/plugins/search-metadata.ts`**

```ts
// 10 · Keep · preserve behavior at the applicable shared boundary.
export function readText(root: string, file: string)

// 22 · Keep · preserve behavior at the applicable shared boundary.
export function manifest(root: string): Record<string, unknown>

// 28 · Keep · preserve behavior at the applicable shared boundary.
export function directories(root: string)

// 41 · Keep · preserve behavior at the applicable shared boundary.
export function searchMetadata(value: Record<string, unknown>)

// 61 · Keep · preserve behavior at the applicable shared boundary.
export function catalogSkills(root: string, installed?: readonly { name: string; file: string }[])

// 70 · Keep · preserve behavior at the applicable shared boundary.
export function exampleQuestions({ name, description, skills, keywords, questions }: {
  name: string; description: string; skills: ReturnType<typeof catalogSkills>; keywords: string[]; questions: string[];
})
```

- `searchMetadata` has a return site at `features/extensions/src/adapters/plugins/search-metadata.ts:51` with `name`, `version`, `description`, `keywords`, `tools`, `questions`.

**`features/extensions/src/adapters/plugins/setup-status.ts`**

```ts
// 64 · Keep · preserve behavior at the applicable shared boundary.
export function bindPluginSetup(ports: Ports)

// 80 · Keep · shared data or error contract used by the listed surface.
export type PluginSetup = ReturnType<typeof bindPluginSetup>;

// Local types referenced by the signatures above
type Ports = {
  mcp: Pick<ExternalMcp, 'list' | 'pluginServerId'>; pluginRefs: PluginSecretRefs; controlStore: Pick<PluginControlStore, 'get'>;
  keys: (plugins: readonly InstalledPackage[]) => Promise<{ rows: readonly ApiKeyRow[]; savedKeyIds: ReadonlySet<string> }>;
  health: readonly HealthContribution<string | undefined, InstalledPackage>[];
};
```

#### 3. What stays in DIFM

Expose `PluginReadinessHost` with credential declarations/aliases, setup inventory, source health and plugin filesystem. DIFM keeps extension namespace and settings cards, legacy provider aliases, voice/key status overrides and app-specific wording.

#### 4. Dependencies

Manifest sources `features/extensions/package.json`.

- Jini imports `@jini-ai/agent-plugins/connect`.
- Third-party/runtime `zod`. Native modules `node:fs`, `node:path`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `features/extensions/src/adapters/external-mcp.ts`
- `features/extensions/src/adapters/failures.ts`
- `features/extensions/src/adapters/plugins/control-store.ts`
- `features/extensions/src/adapters/ports.ts`

#### 5. Edge cases

Read saved setup state without opening credentials or probing a provider. Return outstanding setup items per plugin. Apply optional and unavailable server exclusions, action alternatives and sign-in-required overrides for rejected bearer keys. Credential-card parsing first tries portable declarations, then the host namespace on successful empty output. Invalid declarations throw. Keep the alias schema and provider-specific overlays in DIFM (`features/extensions/src/adapters/plugins/setup-status.ts:15-80`, `features/extensions/src/adapters/plugins/credential-declarations.ts:5-36`).

Metadata reads are scoped to the root and bounded to 256 KiB per file. Preserve bounded text, keyword, question and skill lists, including the installed-file selection when provided. These tolerant reads are separate from credential validation (`features/extensions/src/adapters/plugins/search-metadata.ts:6-81`).

#### 6. Existing tests

Move generic readiness cases in `features/extensions/src/adapters/plugins/setup-status.test.ts:31,44,51,68` for account/key status and legacy filtering, with host adapters kept in DIFM. Keep `development/tool-coverage/behavior-e.test.mjs:451,488` for discovery and missing grant.

- `features/extensions/src/adapters/plugins/setup-status.test.ts` covers Tavily-style headers produce a vault-backed server without carrying headers or expanding a key (L31) and literal tokens, malformed substitutions and unsupported headers stay unavailable (L44) and GitHub-style portable cards resolve independently alongside disconnected OAuth and unrelated local entries (L51) and an unsupported server owns only its own unavailable sign-in and never hides another account (L68).

#### 7. Deleted afterwards

Remove `features/extensions/src/adapters/plugins/setup-status.ts`, `features/extensions/src/adapters/plugins/credential-declarations.ts`, `features/extensions/src/adapters/plugins/search-metadata.ts` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `features/extensions/src/adapters/index.ts:24,38,39`
- `features/extensions/src/adapters/plugins/agent-packages.ts:15`
- `features/extensions/src/adapters/plugins/auto-candidates.ts:4`
- `features/extensions/src/adapters/plugins/package-install.ts:13`
- `features/extensions/src/adapters/plugins/search-index.ts:7`
- `features/extensions/src/adapters/skills/source.ts:5`
- `features/extensions/src/tools/plugins/catalog.ts:9`
- `features/extensions/src/tools/plugins/packages.ts:9`

Also migrate or retarget these consumers and source checks.

- `features/extensions/src/adapters/plugins/setup-status.test.ts:5,6`

#### 8. Size and risk

**M**. Generic readiness plus product-specific credential overlays.

### C34 Browser companion framing

#### 1. Source

**125 non-test lines** across 3 files.

- `plugins/agent/browser-tab/framing.mjs:1-31`
- `plugins/agent/browser-tab/protocol.mjs:1-87`
- `plugins/agent/browser-tab/socket-path.mjs:1-7`

#### 2. Public surface to keep

**`plugins/agent/browser-tab/framing.mjs`**

```js
// 5 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const maxHostFrame = 1024 * 1024

// 6 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const maxExtensionFrame = 2 * 1024 * 1024

// 8 · Keep · preserve behavior at the applicable shared boundary.
export async function* frames(stream, limit)

// 24 · Keep · preserve behavior at the applicable shared boundary.
export function writeMessage(stream, message, limit = maxHostFrame)
```

**`plugins/agent/browser-tab/protocol.mjs`**

```js
// 1 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const version = 1

// 2 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const maxScreenshotBase64 = 700_000

// 3 · Drop · native registration identity or human-handoff wording supplied by DIFM.
export const nativeHost = 'com.difm.browser_tab'

// 13 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const commands = { … }

// 27 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function validateInput(command, input)

// 44 · Drop · native registration identity or human-handoff wording supplied by DIFM.
export const handoffs = Object.freeze({
  submit: 'Review the form and submit it yourself in Chrome if you want to proceed.',
  payment: 'Review and complete the payment step yourself in Chrome.',
  send: 'Review the contents and send them yourself in Chrome.',
  terms: 'Read the terms and decide whether to accept them yourself in Chrome.',
  sign_in: 'Sign in yourself in Chrome. Keep credentials out of chat.',
  two_factor: 'Complete the verification step yourself in the browser. Keep verification codes out of chat.',
  captcha: 'Complete the CAPTCHA yourself in Chrome.',
  navigation: 'Open the proposed destination yourself. Share the tab again if it stays on a different site.',
  sensitive_field: 'Enter any sensitive information yourself in Chrome.',
  manual_control: 'Review the proposed page control and use it yourself in Chrome.',
})

// 58 · Keep · preserve behavior at the applicable shared boundary.
export function webUrl(value)

// 66 · Keep · preserve behavior at the applicable shared boundary.
export function sensitivity(value)

// 76 · Keep · preserve behavior at the applicable shared boundary.
export function navigationDecision(value, origin)
```

**`plugins/agent/browser-tab/socket-path.mjs`**

```js
// 4 · Rename · createCompanionSocketPath taking injected product namespace and runtime directory.
export function socketPath(profile)
```

#### 3. What stays in DIFM

Expose `BrowserCompanionIdentity` for native host name, per-profile socket namespace and directory, and `BrowserHandoffText` for translated guidance. DIFM keeps its native-host ID, app-specific socket namespace, shared-tab grant, browser/OS registration, approvals and local admin controls.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:crypto`, `node:os`, `node:path`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Frame length is a native-endian four-byte prefix. Accept split and concatenated frames, yield the header with the payload and reject incomplete EOF, lengths below two and oversize frames. Host and extension limits are 1 and 2 MiB. Writes check body length, destruction and current queued length separately (`plugins/agent/browser-tab/framing.mjs:1-31`).

Keep version 1, the 700,000-character screenshot cap and strict arguments for `tab.snapshot`, `tab.screenshot`, `tab.navigate`, `tab.click`, `tab.fill`, `tab.submit`, `tab.select`, `tab.scroll`, `tab.wait_for` and `tab.extract_table`. Wait for exactly one text or ref for ordinary states, neither for resume. Preserve the same-origin, fragment and query-key checks. The navigation helper explicitly exempts the sign-in reason from its immediate sensitive-route return. Keep actual sign-in and payment handoffs in host policy. Derive the existing per-user socket from the profile hash via an injected path function (`plugins/agent/browser-tab/protocol.mjs:1-87`, `plugins/agent/browser-tab/socket-path.mjs:1-7`).

#### 6. Existing tests

`development/tool-coverage/behavior-f.test.mjs:166,257` proves host metadata, refusal and origin-bound login. Keep host cases and move byte/framing and validation cases if paired with the shared library.

#### 7. Deleted afterwards

Remove `plugins/agent/browser-tab/framing.mjs`, `plugins/agent/browser-tab/protocol.mjs`, `plugins/agent/browser-tab/socket-path.mjs` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `plugins/agent/browser-tab/bridge.mjs:6,7,8`
- `plugins/agent/browser-tab/claude-chrome.mjs:1`
- `plugins/agent/browser-tab/playwright.mjs:3`

- `apps/desktop/scripts/bundle-browser-companion.ts`. Package the native-host-facing primitives from Jini while retaining DIFM host manifest.

Check `plugins/agent/browser-tab/playwright.mjs:12`, `apps/desktop/scripts/bundle-browser-companion.ts:12,24-25,29`, `apps/chrome-native-host/install.mjs:6-7`, `apps/chrome-native-host/host.mjs:5`, `apps/chrome-extension/background.mjs:1`, `development/scripts/check-route-tool-parity.ts:102`, `development/scripts/generate-ai-tool-coverage.mts:38`, `development/demo-coverage/check.mjs:60` for runtime assets, copied modules and static command readers.

#### 8. Size and risk

**M**. Browser/native wire compatibility and human handoffs.

### C35 Antigravity native sessions

#### 1. Source

**170 non-test lines** across 2 files.

- `plugins/agent/antigravity/native-session.mts:1-42`
- `plugins/agent/antigravity/workspace-tools.mts:1-128`

#### 2. Public surface to keep

**`plugins/agent/antigravity/native-session.mts`**

```ts
// 14 · Keep · preserve behavior at the applicable shared boundary.
export function bindAntigravityResume(bindings: Bindings): Bindings

// Local types referenced by the signatures above
type Bindings = ReturnType<typeof createAgentRuntimeBindings>;
```

- `bindAntigravityResume` has a return site at `plugins/agent/antigravity/native-session.mts:16` with `...bindings`, `defs`, `streams`.

**`plugins/agent/antigravity/workspace-tools.mts`**

```ts
// 85 · Keep · preserve behavior at the applicable shared boundary.
export function bindAntigravityTools({ home, launch, files, bindings, mcpInstaller, setupHint }: {
  home: string; setupHint: string; launch: McpLaunchSpec; files: Files; bindings: Bindings;
  mcpInstaller: { installOwnedJsonAgent: typeof installOwnedJsonAgent; planAgentInstall: typeof planAgentInstall };
})

// Local types referenced by the signatures above
type Bindings = ReturnType<typeof createAgentRuntimeBindings>;

type Files = Pick<PrepareBridge, 'fileLock' | 'writer'>;
type Strategies = ReturnType<Bindings['strategies']['for']>;

type PrepareBridge = Parameters<NonNullable<Strategies['mcpBridge']>['prepare']>[0];
```

- `bindAntigravityTools` has a return site at `plugins/agent/antigravity/workspace-tools.mts:127` with `status`, `setup`, `requireReady`.

#### 3. What stays in DIFM

Expose runtime bindings override plus `WorkspaceToolInstallHost` for managed home/config/files, launch ownership, named MCP installation, human setup and evaluation profiles. DIFM keeps setup wording, launch task approval and packaging entry point.

#### 4. Dependencies

- Jini imports `@jini-ai/agent-runtime`, `@jini-ai/mcp`.
- Third-party/runtime no external package imports. Native modules `node:fs/promises`, `node:path`, `node:util`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Accept only UUID init conversation_id from sanitized NDJSON; enrich initializing status; only Antigravity gets resume CLI args. When scoped native MCP is enabled preserve default review mode and disable slash commands. Workspace installer detects foreign MCP, hooks/config/children, only edits its owned settings and provides distinct evaluation behavior rather than overwriting other apps. Run the injected installer only for setup-required state, then reread status. Keep evaluation-specific setup guidance (`plugins/agent/antigravity/native-session.mts:4-42`, `plugins/agent/antigravity/workspace-tools.mts:11-128`).

#### 6. Existing tests

No focused tests located. Keep native host smoke paths in DIFM and port resume parser/config ownership cases with fake config/launch adapters.

#### 7. Deleted afterwards

Remove `plugins/agent/antigravity/` after switching the import or executable entry and moving the portable tests.

- `apps/desktop/src/main/desktop-agent-runtime.ts`. Swap the two dynamic engine-adapter imports for Jini exports.
- `apps/desktop/scripts/bundle-agent-plugins.ts`. Remove copied Antigravity engine adapters once upstream exports replace the packaged local entries.

Check `apps/desktop/src/main/desktop-agent-runtime.ts:29-30`, `apps/desktop/scripts/bundle-agent-plugins.ts:144`, `development/scripts/lib/guard-boundaries.mjs:26,28` for dynamic imports, copied adapters and guard rules.

#### 8. Size and risk

**L**. Keep engine scope and foreign config intact.

### C36 US weather tool

#### 1. Source

**227 non-test lines** across 5 files.

- `plugins/agent/weather/mcp.json:1-12`
- `plugins/agent/weather/plugin.json:1-92`
- `plugins/agent/weather/rpc.mjs:1-40`
- `plugins/agent/weather/server.mjs:1-68`
- `plugins/agent/weather/skills/us-forecast/SKILL.md:1-15`

#### 2. Public surface to keep

**`plugins/agent/weather/rpc.mjs`**

```js
// 3 · Keep · preserve the stdio tool contract via one shared RPC runner with equivalent schemas, cancellation and shutdown.
export function serve(tools)
```

**`plugins/agent/weather/server.mjs`**

- **Keep** `weather_forecast` at `plugins/agent/weather/server.mjs:62` to preserve the executable protocol. Input schema `{ type: 'object', properties: { city: { type: 'string' }, state: { type: 'string' }, days: { type: 'integer', minimum: 1, maximum: 7 }, units: { enum: ['F', 'C'] } }, required: ['city'], additionalProperties: false }`.

#### 3. What stays in DIFM

Expose `ForecastTransport` for fetch, user-agent support, abort and localization of replies. DIFM keeps plugin enablement, discovery aliases and help.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:readline`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Accept city (2–120 characters), optional state (up to 60), days 1–7 (default 5), F or C (default F). Geocode in the US through Open-Meteo and match optional state, resolve NWS point from four-decimal latitude/longitude and enforce the NWS grid forecast URL and 8 s request deadline, reject redirects, cap response at 1,000,000 bytes and scope output to published forecast data with bounded periods and URLs. Provider outages and unsupported locations yield readable errors (`plugins/agent/weather/server.mjs`; range above).

Current provider errors use English messages. Provide host formatters for UI-facing results while keeping provider statuses and normalized data stable.

#### 6. Existing tests

No dedicated weather provider suite located. Port with synthetic point/forecast responses; keep discoverability in app catalog scenarios.

#### 7. Deleted afterwards

Remove `plugins/agent/weather/` after switching the import or executable entry and moving the portable tests.

The local executable is selected at `plugins/agent/weather/mcp.json:8`. Follow the Group C bundle steps. Add an upstream entry to `plugins/agent/catalog.json` for the manifest ID and stop staging the local directory in the same migration. Retain host contributions and approval wiring.

#### 8. Size and risk

**S**. Public-only US coordinates and compact forecast.

### C37 Home Assistant connector

#### 1. Source

**482 non-test lines** across 11 files.

- `plugins/agent/home-assistant/cards.mjs:1-14`
- `plugins/agent/home-assistant/connection.mjs:1-73`
- `plugins/agent/home-assistant/controls.mjs:1-63`
- `plugins/agent/home-assistant/inventory.mjs:1-81`
- `plugins/agent/home-assistant/mcp.json:1-10`
- `plugins/agent/home-assistant/plugin.json:1-58`
- `plugins/agent/home-assistant/reads.mjs:1-41`
- `plugins/agent/home-assistant/rpc.mjs:1-42`
- `plugins/agent/home-assistant/server.mjs:1-66`
- `plugins/agent/home-assistant/skills/set-the-scene/SKILL.md:1-19`
- `plugins/agent/home-assistant/skills/what-is-on-in-the-house/SKILL.md:1-15`

#### 2. Public surface to keep

**`plugins/agent/home-assistant/cards.mjs`**

```js
// 3 · Keep · preserve behavior at the applicable shared boundary.
export function cards(title, tiles, empty = 'No matching results.')

// 11 · Keep · preserve behavior at the applicable shared boundary.
export function page(title, items, { offset = 0, limit = 8 }, tile)
```

- `cards` has a return site at `plugins/agent/home-assistant/cards.mjs:7` with `spec`, `bindings`, `params`.
- `page` has a return site at `plugins/agent/home-assistant/cards.mjs:13` with `items`, `nextOffset`, `view`.

**`plugins/agent/home-assistant/connection.mjs`**

```js
// 1 · Keep · shared data or error contract used by the listed surface.
export class ServiceRejected extends Error {}

// 65 · Keep · preserve behavior at the applicable shared boundary.
export async function withHomeAssistant(signal, use)
```

**`plugins/agent/home-assistant/controls.mjs`**

```js
// 6 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const actions = Object.freeze({
  turn_on: { service: 'turn_on', label: 'Turn on' },
  turn_off: { service: 'turn_off', label: 'Turn off' },
  set_brightness: { service: 'turn_on', domain: 'light', label: 'Set brightness' },
  set_temperature: { service: 'set_temperature', domain: 'climate', label: 'Set target temperature' },
  run_scene: { service: 'turn_on', domain: 'scene', label: 'Run scene' },
  run_script: { service: 'turn_on', domain: 'script', label: 'Start script' },
})

// 29 · Keep · preserve behavior at the applicable shared boundary.
export async function planControl(request, tool, args)

// 48 · Keep · preserve behavior at the applicable shared boundary.
export async function applyControl(request, tool, args, fingerprint)
```

- `planControl` has a return site at `plugins/agent/home-assistant/controls.mjs:45` with `review`, `service`, `entity`, `action`.
- `applyControl` has a return site at `plugins/agent/home-assistant/controls.mjs:62` with `status`, `entityId`, `message`, `view`.

**`plugins/agent/home-assistant/inventory.mjs`**

```js
// 2 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const entityIdPattern = /^[a-z0-9_]+\.[a-z0-9_]+$/u

// 7 · Keep · preserve behavior at the applicable shared boundary.
export function short(value, fallback, max = 100)

// 17 · Keep · preserve behavior at the applicable shared boundary.
export async function inventory(request)

// 41 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const areaName = (area) => …

// 42 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const deviceName = (device) => …

// 44 · Keep · preserve behavior at the applicable shared boundary.
export function controlScopes(entity)

// 60 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function grantOptions(snapshot, offset)

// 73 · Keep · preserve behavior at the applicable shared boundary.
export function stateDetails({ attributes, state, reading })
```

- `inventory` has a return site at `plugins/agent/home-assistant/inventory.mjs:26` with `areas`, `devices`, `entities`.
- `controlScopes` has a return site at `plugins/agent/home-assistant/inventory.mjs:57` with `resource`, `...collection && { collection }`.
- `grantOptions` has a return site at `plugins/agent/home-assistant/inventory.mjs:70` with `options`, `nextOffset`.

**`plugins/agent/home-assistant/reads.mjs`**

```js
// 7 · Keep · preserve behavior at the applicable shared boundary.
export function listAreas({ areas }, args)

// 12 · Keep · preserve behavior at the applicable shared boundary.
export function listDevices({ areas, devices }, args)

// 28 · Keep · preserve behavior at the applicable shared boundary.
export function listEntities({ entities }, args)

// 34 · Keep · preserve behavior at the applicable shared boundary.
export function getStates({ entities }, args)
```

**`plugins/agent/home-assistant/rpc.mjs`**

```js
// 3 · Keep · preserve the stdio tool contract via one shared RPC runner with equivalent schemas, cancellation and shutdown.
export function serve(tools)
```

**`plugins/agent/home-assistant/server.mjs`**

- **Keep** `list_areas` at `plugins/agent/home-assistant/server.mjs:56` to preserve the executable protocol.
- **Keep** `list_devices` at `plugins/agent/home-assistant/server.mjs:57` to preserve the executable protocol.
- **Keep** `list_entities` at `plugins/agent/home-assistant/server.mjs:58` to preserve the executable protocol.
- **Keep** `get_states` at `plugins/agent/home-assistant/server.mjs:59` to preserve the executable protocol.
- **Keep** `control_inventory` at `plugins/agent/home-assistant/server.mjs:60` to preserve the executable protocol.
- **Keep** `review_control` at `plugins/agent/home-assistant/server.mjs:61` to preserve the executable protocol.
- **Keep** the six generated writes `turn_on`, `turn_off`, `set_brightness`, `set_temperature`, `run_scene` and `run_script` (`plugins/agent/home-assistant/controls.mjs:6-13`). The outer `writeSchema` requires `arguments` and a 64-character lowercase hexadecimal `fingerprint`. Validate the inner fields per action (`plugins/agent/home-assistant/server.mjs:47-66`).

#### 3. What stays in DIFM

Expose `HomeAssistantTransport`, entity inventory/card render sink and `HomeControlReviewHost` for exact service/targets/values approval. DIFM owns local connection setup/vault and host request/card/approval render styling.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:crypto`, `node:readline`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Use a validated HTTP(S) endpoint converted to WebSocket, a 20-second combined deadline, bounded frames and session cleanup. Read paginated inventory and cards. Controls resolve one target, check domain and availability and validate temperature unit and range. Bind approval to the service, resource, entry, collection and unit fingerprint. Replan immediately before dispatch. Return `not_applied` on a target or fingerprint mismatch. Distinguish `accepted`, `failed` and `unknown` after dispatch. Acceptance reports a service acknowledgment without a device-state read-back (`plugins/agent/home-assistant/connection.mjs:3-73`, `plugins/agent/home-assistant/controls.mjs:6-63`, `plugins/agent/home-assistant/server.mjs:10-66`).

#### 6. Existing tests

No dedicated Home Assistant transport suite located. Retain host approval coverage and move portable card/validation cases with fake endpoint. The host exercises missing grants in `development/tool-coverage/behavior-e.test.mjs:488-491`.

#### 7. Deleted afterwards

Remove `plugins/agent/home-assistant/` after switching the import or executable entry and moving the portable tests.

The local executable is selected at `plugins/agent/home-assistant/mcp.json:7`. Follow the Group C bundle steps. Add an upstream entry to `plugins/agent/catalog.json` for the manifest ID and stop staging the local directory in the same migration. Retain host contributions and approval wiring.

#### 8. Size and risk

**M**. Reviewed exact service call and entity scoping.

### C38 Background residency and login

#### 1. Source

**113 non-test lines** across 2 files.

- `apps/desktop/src/main/background-login.ts:1-48`
- `apps/desktop/src/main/background-residency.ts:1-65`

#### 2. Public surface to keep

**`apps/desktop/src/main/background-login.ts`**

```ts
// 35 · Keep · preserve behavior at the applicable shared boundary.
export function bindBackgroundLogin({ app, standardProfile }: { app: App; standardProfile: boolean })
```

- `bindBackgroundLogin` has a return site at `apps/desktop/src/main/background-login.ts:40` with `read`, `save`, `startedAtLogin`.

**`apps/desktop/src/main/background-residency.ts`**

```ts
// 24 · Keep · preserve behavior at the applicable shared boundary.
export function bindBackgroundResidency({ app, standardProfile, focus }: { app: App; standardProfile: boolean; focus: () => void })
```

- `bindBackgroundResidency` has a return site at `apps/desktop/src/main/background-residency.ts:42` with `isResident`, `startHidden`, `attach`.

#### 3. What stays in DIFM

Expose `BackgroundResidencyHost` and `LoginItemHost` for active work, icon/window/tray and product launch metadata. DIFM owns policy/preference, action text, app icon assets, product desktop-file name and close/shutdown interpretation.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime `electron`. Native modules `node:fs`, `node:path`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `apps/desktop/src/contracts/schedules.ts`
- `apps/desktop/src/main/app-values.ts`

#### 5. Edge cases

Residency follows `schedules.keepRunning` and existence of the tray; preserve explicit quit, tray open/quit, start hidden for a login start with a tray, edit rollback, and OS-specific tray icon behavior. Login item uses native macOS settings, executable + login flag on Windows, and atomic Linux autostart file with safely escaped Exec. Unpackaged builds, nonstandard profiles and unsupported platforms have no login adapter. The launch flag or macOS wasOpenedAtLogin identifies login startup. A pending native approval counts as enabled (`apps/desktop/src/main/background-{residency,login}.ts`; ranges above).

#### 6. Existing tests

No focused lifecycle or login-item unit test located. Keep native host close behavior with DIFM and use fake app/filesystem/tray ports for Jini. Preserve browser-only refusal in `development/tool-coverage/behavior-b.test.mjs:564-569`.

#### 7. Deleted afterwards

Remove the migrated implementations at `apps/desktop/src/main/background-residency.ts`, `apps/desktop/src/main/background-login.ts` once Jini ships their replacements. Keep a DIFM adapter for the port and stable existing composition entry.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/main/composition/ports.ts:11`
- `apps/desktop/src/main/index.ts:23`

#### 8. Size and risk

**M**. Distinct native launch implementations.

### C39 Download receipts

#### 1. Source

**83 non-test lines** across 2 files.

- `apps/desktop/src/main/downloads.ts:1-58`
- `apps/desktop/src/renderer/components/DownloadNotice.tsx:1-25`

#### 2. Public surface to keep

**`apps/desktop/src/main/downloads.ts`**

```ts
// 8 · Keep · preserve behavior at the applicable shared boundary.
export function bindDownloads(host: DownloadHost)

// 47 · Keep · shared data or error contract used by the listed surface.
export type Downloads = ReturnType<typeof bindDownloads>;

// 49 · Rename · classifyDownloadError for portable typed reason; keep localized CommandRefusal mapping in DIFM.
export function downloadFailure(error: unknown)

// Local types referenced by the signatures above
type DownloadHost = { directory: string; reveal(file: string): void; openFolder(folder: string): Promise<string>; changed(): void };
```

- `bindDownloads` has a return site at `apps/desktop/src/main/downloads.ts:19` with `latest`, `defaultPath`, `completed`, `openFolder`, `save`.

**`apps/desktop/src/renderer/components/DownloadNotice.tsx`**

```ts
// 6 · Keep · preserve behavior at the applicable shared boundary.
export function DownloadNotice({ download, invokeCommand = invoke, useTranslate = useT }: {
  invokeCommand?: typeof invoke; download: NonNullable<CommandUiState['download']>; useTranslate?: typeof useT;
})
```

#### 3. What stays in DIFM

Expose `DownloadHost` and `DownloadReceiptPort` with save, open/reveal, receipt state/subscription and source authorization. DIFM keeps renderer IPC, Downloads target selection, approval and confirmation, localized messages and browser-vs-desktop recovery.

#### 4. Dependencies

- Jini imports `@jini-ai/ui`.
- Third-party/runtime `react`. Native modules `node:crypto`, `node:fs/promises`, `node:path`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/commands`
- `apps/desktop/src/contracts/commands.ts`
- `apps/desktop/src/renderer/bridge.ts`

#### 5. Edge cases

The host write callback must provide exclusive creation. The receipt service uses the basename and retries only EEXIST, trying the original and 999 numbered alternatives to preserve existing files. Map disk and permission errors. Each completed receipt has a random ID, with 30 retained addresses. Complete broadcasts and reveals the path; Open folder opens the recorded parent directory. Omitted IDs use the latest receipt. An unknown or evicted ID fails. The supplied renderer receives completed state from its parent, hides the notice after 18 s or successful Open folder, and renders an alert on failure. The requested cancel affordance concerns the receipt UI lifecycle. These two files supply timer cleanup and hiding, while an in-progress download cancellation action would need a separate host operation. Preserve clean timer/effect teardown (`apps/desktop/src/main/downloads.ts`, `apps/desktop/src/renderer/components/DownloadNotice.tsx:7-25`).

#### 6. Existing tests

Move the generic no-overwrite/receipt open/reveal checks from `apps/desktop/src/main/downloads.test.ts:32`. Keep navigation and browser refusal checks there at lines 66 and 78.

- `apps/desktop/src/main/downloads.test.ts` covers one chat approval saves to Downloads, preserves an existing file, reveals and opens the completed folder (L32) and files.back uses history with the right Viewer fallback and still supports explicit folder navigation (L66) and browser chat download refuses with desktop recovery guidance without using a native dialog or the blob (L78).

#### 7. Deleted afterwards

Remove `apps/desktop/src/main/downloads.ts`, `apps/desktop/src/renderer/components/DownloadNotice.tsx` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/main/commands/downloads.ts:4`
- `apps/desktop/src/main/composition/bridges/library-files.ts:9`
- `apps/desktop/src/main/index.ts:25`
- `apps/desktop/src/main/pdf/dialogs.ts:6`
- `apps/desktop/src/renderer/components/CommandPrompts.tsx:11`

- `apps/desktop/src/renderer/components/CommandPrompts.tsx`. Keep command and renderer state ownership around a shared receipt component.

Also migrate or retarget these consumers and source checks.

- `apps/desktop/src/main/composition/ports.ts:41`
- `apps/desktop/src/main/downloads.test.ts:11`

#### 8. Size and risk

**M**. Exact renderer receipt, atomic file names and launch permissions.

### C40 Localized native dialogs

#### 1. Source

**38 non-test lines** across 1 file.

- `apps/desktop/src/main/localized-dialog.ts:1-38`

#### 2. Public surface to keep

**`apps/desktop/src/main/localized-dialog.ts`**

```ts
// 10 · Drop · DIFM setting parser and locale choice; inject the chosen locale into Jini.
export function nativeLocale(values: AppValues, systemLocale: () => string)

// 15 · Keep · preserve behavior at the applicable shared boundary.
export function nativeText(values: AppValues, systemLocale: () => string)

// 23 · Keep · preserve behavior at the applicable shared boundary.
export function bindLocalizedDialogs(dialog: NativeDialogs, t: ReturnType<typeof nativeText>): NativeDialogs

// Local types referenced by the signatures above
type NativeDialogs = Pick<Dialog, 'showMessageBox' | 'showOpenDialog' | 'showSaveDialog'>;
```

#### 3. What stays in DIFM

Expose `NativeDialogLocaleHost` with setting/system locale, catalogs and confirmation title localization. DIFM keeps locale key, maps, product title and window binding.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime `electron`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `@difm/library-media`
- `apps/desktop/src/contracts/app-data.ts`
- `apps/desktop/src/main/app-values.ts`

#### 5. Edge cases

Use validated explicit preference else system locale; Spanish matches es and es-region case-insensitively. Unknown strings and missing values fall back to key/literal token. The wrapper implements window-first calls. The cast does not implement the options-only overload. Message boxes use the confirmation title helper and translate the message and buttons. Open/Save translate title/buttonLabel/filter names, preserve all other options and original window (`apps/desktop/src/main/localized-dialog.ts:7-38`).

#### 6. Existing tests

No focused native dialog locale test located. Jini can use a fake dialog to assert string fields and unchanged native options.

#### 7. Deleted afterwards

Replace the portable dialog translation in `apps/desktop/src/main/localized-dialog.ts`; keep its product dictionary and preference binding as a thin desktop adapter.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/main/composition/integrations.ts:11`
- `apps/desktop/src/main/composition/slices/chat.ts:6`
- `apps/desktop/src/main/composition/slices/messaging-notify.ts:22`

#### 8. Size and risk

**S**. Preserve window-first calls and the exact translated fields. Resolve the overload mismatch before widening support.

### C41 Persistent route slugs

#### 1. Source

**81 non-test lines** across 1 file.

- `apps/desktop/src/main/route-slug-store.ts:1-81`

#### 2. Public surface to keep

**`apps/desktop/src/main/route-slug-store.ts`**

```ts
// 9 · Keep · shared data or error contract used by the listed surface.
export type SlugSource = {
  family: string; table: string; id?: string; title: string; when?: string;
};

// 51 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function openRouteSlugStore(db: DatabaseSync, sources: readonly SlugSource[], captureChildren?: (db: DatabaseSync) => void)
```

- `openRouteSlugStore` has a return site at `apps/desktop/src/main/route-slug-store.ts:69` with `observe`, `lookup`.

#### 3. What stays in DIFM

Expose `SlugSource` and ledgered SQLite capture/transaction with trusted identifiers and expression callbacks, title normalizer and family namespace. DIFM keeps source table mappings, child routes, normalization/locale choice and data owner.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:sqlite`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `@difm/storage/transaction`

#### 5. Edge cases

Initial scan is idempotent per family; triggers queue ordered insert/update/delete, flush atomically and retain old slugs as reserved aliases including deletes. Collision checks exclude the same ID but include current slugs and aliases of other IDs. A deleted alias is reserved and only resolves against an existing current row. An unchanged base stays stable, raw ID wins, and the host can capture children. Only trusted definitions supply SQL expressions (`apps/desktop/src/main/route-slug-store.ts:8-81`).

#### 6. Existing tests

Move generic cases from `apps/desktop/src/main/record-slug.test.ts:5,10` and alias allocation assertions; keep `apps/desktop/src/main/route-addresses.test.ts:60` and `apps/desktop/src/main/slide-slug-migration.test.ts` as route/schema integration.

- `apps/desktop/src/main/route-addresses.test.ts` covers backfill, collisions, rename history, deletion and blank storage (L8) and deck title, slide rename and presenter resolve through the host databases (L60).

#### 7. Deleted afterwards

Remove `apps/desktop/src/main/route-slug-store.ts` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/main/route-addresses.ts:5`
- `apps/desktop/src/main/route-slug-sources.ts:1`

Also migrate or retarget these consumers and source checks.

- `apps/desktop/src/main/route-addresses.test.ts:6`

#### 8. Size and risk

**M**. Durable aliases and transactional capture.

### C42 Plugin catalog translator

#### 1. Source

**26 non-test lines** across 1 file.

- `apps/desktop/src/renderer/i18n/plugin-text.ts:1-26`

#### 2. Public surface to keep

**`apps/desktop/src/renderer/i18n/plugin-text.ts`**

```ts
// 5 · Keep · preserve behavior at the applicable shared boundary.
export function pluginMessage(catalogs: PluginCatalogs | undefined, locale: string, key: string)

// 16 · Keep · preserve behavior at the applicable shared boundary.
export function pluginTranslator(catalogs: PluginCatalogs | undefined, { locale, t }: Pick<ReturnType<typeof useI18n>, 'locale' | 't'>)

// 24 · Keep · preserve behavior at the applicable shared boundary.
export function usePluginText(catalogs: PluginCatalogs | undefined)
```

#### 3. What stays in DIFM

Expose `PluginCatalogTranslator` with catalogs and host translate callback, and a UI hook wrapper; DIFM keeps plugin catalogs, contributions and localization provider.

#### 4. Dependencies

- Jini imports `@jini-ai/ui`.
- Third-party/runtime no external package imports.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `apps/desktop/src/contracts/plugin-i18n.ts`
- `apps/desktop/src/renderer/i18n/index.ts`

#### 5. Edge cases

Probe locale, language base before first hyphen, then English; match tags case-insensitively and require own key. Empty string counts as a translation. Interpolate plugin message via B2 semantics, otherwise pass original key and values through host translator. React hook delegates to same pure function (`apps/desktop/src/renderer/i18n/plugin-text.ts:5-26`).

#### 6. Existing tests

No focused plugin locale test located. Cover exact locale, base/case, English, empty entry, and fallback interpolation at the shared translator boundary.

#### 7. Deleted afterwards

Remove `apps/desktop/src/renderer/i18n/plugin-text.ts` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `apps/desktop/src/renderer/App.tsx:26`
- `apps/desktop/src/renderer/composition/admin-ui.ts:4`
- `apps/desktop/src/renderer/composition/extensions.tsx:11`
- `apps/desktop/src/renderer/composition/messaging-notify.tsx:10`
- `apps/desktop/src/renderer/composition/tasks.tsx:13`
- `apps/desktop/src/renderer/composition/vault-ui.tsx:14`

#### 8. Size and risk

**S**. Align with B2 without changing plugin fallback order.

### C43 Real-browser chat evaluation harness

#### 1. Source

**1,947 non-test lines** across 16 files.

- `evals/lib/approval-card.mjs:1-85`
- `evals/lib/browser.mjs:1-51`
- `evals/lib/chat-check.mjs:1-132`
- `evals/lib/drive.mjs:1-504`
- `evals/lib/efficiency.mjs:1-80`
- `evals/lib/failure.mjs:1-14`
- `evals/lib/fixture-files.mjs:1-110`
- `evals/lib/invoke-metrics.mjs:1-171`
- `evals/lib/judge.mjs:1-66`
- `evals/lib/report.mjs:1-148`
- `evals/lib/server.mjs:1-117`
- `evals/lib/temp-profile.mjs:1-11`
- `evals/lib/tool-failures.mjs:1-108`
- `evals/lib/trace-causes.mjs:1-54`
- `evals/lib/trace.mjs:1-222`
- `evals/lib/watch-window.mjs:1-74`

#### 2. Public surface to keep

<details>
<summary>Source declaration inventory</summary>

**`evals/lib/approval-card.mjs`**

```js
// 1 · Keep · preserve behavior at the applicable shared boundary.
export function readCardDom(surface, inline)

// 22 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const decisionLabel = {
  confirm: /^(Approve(?: all)?|Allow(?: once)?|Confirm(?: and create)?|Accept|Continue|Yes|Create To-do|Create Meeting Decision|Create schedule|Resume schedule|Save schedule|Save changes|Move to Trash|Delete permanently|Organize|Save signed copy|Submit form|Enable browser|Create watch|Resume|Run now|Apply change|Share once|Start recording|Discard recording|Upload recording|Share transcript|Apply image edit)$/i,
  cancel: /^(Deny|Decline|Reject|Cancel|Not now)$/i,
}

// 29 · Keep · preserve behavior at the applicable shared boundary.
export function cardAnswer(card, decision)

// 58 · Keep · preserve behavior at the applicable shared boundary.
export async function readPendingCard(page, cardId, decision)
```

- `readCardDom` has a return site at `evals/lib/approval-card.mjs:9` with `title`, `text`, `destination`, `reviewText`, `reviewLines`, `labels`, `hasChoices`, `plan`.

**`evals/lib/browser.mjs`**

```js
// 24 · Keep · preserve behavior at the applicable shared boundary.
export function bundledChromium()

// 36 · Keep · preserve behavior at the applicable shared boundary.
export async function launchBrowser({ headless = true, executable, log = () => {} })
```

- `launchBrowser` has a return site at `evals/lib/browser.mjs:50` with `browser`, `server`, `pid`, `close`.

**`evals/lib/chat-check.mjs`**

```js
// 17 · Keep · preserve behavior at the applicable shared boundary.
export async function approveCard(page, { seen = new Map(), log = () => {} } = {})

// 45 · Keep · preserve behavior at the applicable shared boundary.
export async function startCheck({ port, outDir, dataDir, maxMinutes = 15, headless = true, baseUrl, log = (m) => console.log(m) })
```

- `startCheck` has a return site at `evals/lib/chat-check.mjs:131` with `page`, `chat`, `finish`, `close`, `approveCard`.

**`evals/lib/drive.mjs`**

```js
// 12 · Rename · chatSection as an EvalHost operation; host supplies selectors, paths, engine/approval preferences and prompt vocabulary.
export const chatSection = ({ page, surface }) => …

// 14 · Rename · goto as an EvalHost operation; host supplies selectors, paths, engine/approval preferences and prompt vocabulary.
export async function goto({ page, route })

// 21 · Rename · gotoFromHarness as an EvalHost operation; host supplies selectors, paths, engine/approval preferences and prompt vocabulary.
export async function gotoFromHarness({ page, route, routes, civilNow, reveal })

// 29 · Rename · confirmAppDialog as an EvalHost operation; host supplies selectors, paths, engine/approval preferences and prompt vocabulary.
export async function confirmAppDialog({ page })

// 43 · Rename · bridge as an EvalHost operation; host supplies selectors, paths, engine/approval preferences and prompt vocabulary.
export async function bridge({ page, call, input, confirmDialogs = true })

// 59 · Rename · openSurface as an EvalHost operation; host supplies selectors, paths, engine/approval preferences and prompt vocabulary.
export async function openSurface({ page, surface })

// 84 · Rename · newChat as an EvalHost operation; host supplies selectors, paths, engine/approval preferences and prompt vocabulary.
export async function newChat({ sec, page, required = false })

// 97 · Rename · pickEngine as an EvalHost operation; host supplies selectors, paths, engine/approval preferences and prompt vocabulary.
export async function pickEngine({ page, sec, engine, model })

// 162 · Keep · preserve behavior at the applicable shared boundary.
export async function choiceCardVisible(page)

// 316 · Keep · preserve behavior at the applicable shared boundary.
export async function runTurns({ page, c, engine, shotsDir, key, hardDeadline, log, beforeTurn, checkpoint, hasReply, isBusy, progress, selectedReference, beforePrompt, readReply, onTurn, turnControl, civilNow = Date.now, nowElapsed = Date.now, ownerCheckpoint, beforeApprovalCheckpoint, afterTurn, onSurface })
```

**`evals/lib/efficiency.mjs`**

```js
// 43 · Keep · preserve behavior at the applicable shared boundary.
export async function measureEfficiency({ dataDir, since, drive, steps, seconds, failures })

// 72 · Keep · preserve behavior at the applicable shared boundary.
export function efficiencyLabel(metric)
```

- `measureEfficiency` has a return site at `evals/lib/efficiency.mjs:68` with `...actual`, `budget`, `turns`, `referenced`, `over`.

**`evals/lib/failure.mjs`**

```js
// 2 · Keep · preserve behavior at the applicable shared boundary.
export function catalogCleanupFailure(operation, error)

// 7 · Keep · preserve behavior at the applicable shared boundary.
export function catalogFixtureRequirementFailure(requirement, error)

// 11 · Keep · preserve behavior at the applicable shared boundary.
export function catalogFixtureCheckpointFailure(checkpoint, error)
```

**`evals/lib/fixture-files.mjs`**

```js
// 100 · Keep · preserve behavior at the applicable shared boundary.
export function buildFile({ spec, fixturesDir })
```

- `buildFile` has a return site at `evals/lib/fixture-files.mjs:109` with `name`, `type`, `b64`.

**`evals/lib/invoke-metrics.mjs`**

```js
// 8 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const delegatedTools = new Set(['invoke', 'run_command', 'execute_delegated_tool', 'execute_readonly_delegated_tool'])

// 9 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const metaTools = new Set(['find', 'get', 'search_commands', 'describe_command', 'search_tools', 'describe_tool'])

// 12 · Keep · preserve behavior at the applicable shared boundary.
export function uniqueToolCalls(events, since, { include = () => true, pairDispatches = true } = {})

// 69 · Keep · preserve behavior at the applicable shared boundary.
export function scoreInvokes({ events, since, command, successAt })

// 79 · Keep · preserve behavior at the applicable shared boundary.
export async function readToolEvents(dataDir)

// 87 · Keep · preserve behavior at the applicable shared boundary.
export async function measureInvokes({ dataDir, ...options })

// 91 · Keep · preserve behavior at the applicable shared boundary.
export function summaryLines(attempts)

// 128 · Keep · preserve behavior at the applicable shared boundary.
export function discoveryMetrics({ events, since })

// 151 · Keep · preserve behavior at the applicable shared boundary.
export async function checkDiscovery({ check, dataDir, since, page, replies })
```

- `scoreInvokes` returns `invalid`, `...command && { firstInvoke: first?.command ?? null, firstValid: first?.invalid === undefined ? null : !first.invalid,
      targetFirstValid: first?.command === command && first.invalid !== undefined ? !first.invalid : null }` at `evals/lib/invoke-metrics.mjs:72`.
- `checkDiscovery` has a return site at `evals/lib/invoke-metrics.mjs:170` with `pass`, `detail`.

**`evals/lib/judge.mjs`**

```js
// 21 · Rename · judgePrompt as an EvalHost operation; host supplies selectors, paths, engine/approval preferences and prompt vocabulary.
export function judgePrompt({ check, reply, shot, dataDir, since })

// 39 · Keep · preserve behavior at the applicable shared boundary.
export async function judge({ check, dataDir, since, replies, shot, engine = 'claude', log = () => {} })
```

**`evals/lib/report.mjs`**

```js
// 13 · Keep · preserve behavior at the applicable shared boundary.
export function hasFailingOutcome({ attempts, rows = [], failIndividualAttempts })

// 18 · Keep · preserve behavior at the applicable shared boundary.
export function aggregate(attempts)

// 88 · Keep · preserve behavior at the applicable shared boundary.
export async function writeReport({ repo, startedAt, options, tier, attempts, runDir })
```

- `writeReport` has a return site at `evals/lib/report.mjs:147` with `file`, `rows`, `regressions`.

**`evals/lib/server.mjs`**

```js
// 9 · Rename · FORBIDDEN_PORTS as an EvalHost operation; host supplies selectors, paths, engine/approval preferences and prompt vocabulary.
export const FORBIDDEN_PORTS = new Set([5176, 5178, 5290])

// 11 · Keep · preserve behavior at the applicable shared boundary.
export function portBusy(port)

// 20 · Keep · preserve behavior at the applicable shared boundary.
export function descendants(root)

// 37 · Keep · preserve behavior at the applicable shared boundary.
export async function stopTree({ pid, log = () => {} })

// 71 · Keep · preserve behavior at the applicable shared boundary.
export async function buildApp({ repo, logFile, timeoutMs = 900_000, log = () => {} })

// 78 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export async function startHost({ repo, port, dataDir, logFile, hostFixtures = {}, clock, chromiumPath, trace = false, timeoutMs = 300_000, log = () => {} })

// 114 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export async function stopHost({ host, port, log = () => {} })
```

- `startHost` has a return site at `evals/lib/server.mjs:110` with `pid`, `url`.

**`evals/lib/temp-profile.mjs`**

```js
// 5 · Keep · preserve behavior at the applicable shared boundary.
export async function removeTempProfile(root)
```

**`evals/lib/tool-failures.mjs`**

```js
// 19 · Keep · preserve behavior at the applicable shared boundary.
export function isKnownTool404(tool, result)

// 58 · Keep · preserve behavior at the applicable shared boundary.
export async function* codexEntries({ dataDir, since, until = Infinity })

// 99 · Keep · preserve behavior at the applicable shared boundary.
export async function collectFailures({ dataDir, since, until = null, realSince = since, realUntil, engine })
```

- `collectFailures` has a return site at `evals/lib/tool-failures.mjs:104` with `total`, `app`, `engine`, `known404`, `tools`, `samples`.

**`evals/lib/trace-causes.mjs`**

```js
// 12 · Keep · preserve behavior at the applicable shared boundary.
export async function traceCauses({ dataDir, directory, text, wait = (ms) => new Promise((done) => setTimeout(done, ms)) })

// 43 · Keep · preserve behavior at the applicable shared boundary.
export function causeLines({ ids, causes, snapshot, failure }, safe)
```

**`evals/lib/trace.mjs`**

```js
// 126 · Keep · preserve behavior at the applicable shared boundary.
export async function writeTrace({ directory, dataDir, since, engine, c, replies = [], drive, checks = [], error,
  realSince = drive?.realSince ?? since, toCivil = drive?.toCivil ?? ((stamp) => stamp) })

// 220 · Keep · preserve behavior at the applicable shared boundary.
export function gapLines(gaps)
```

- `writeTrace` has a return site at `evals/lib/trace.mjs:217` with `file`, `gaps`.

**`evals/lib/watch-window.mjs`**

```js
// 3 · Keep · preserve behavior at the applicable shared boundary.
export function reuseWatchWindow({ headed, newWindowPerCase, captureDir, browserFixture, disabledCalendar })

// 7 · Keep · preserve behavior at the applicable shared boundary.
export async function createWatchWindow({ browser, viewport })
```

- `createWatchWindow` has a return site at `evals/lib/watch-window.mjs:24` with `context`, `page`, `park`, `prepare`.

</details>

#### 3. What stays in DIFM

Expose `EvalHost` for disposable profile and port, launch/readiness/stop, routes/bridge, chat DOM locators, engine selectors, approval reader, clocks, fixture admission and trace/judge adapters. DIFM retains scenarios, model account choices, hardcoded live control labels/ids, error catalogs and published report guidance.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime `playwright-core`. Native modules `node:assert/strict`, `node:child_process`, `node:fs`, `node:fs/promises`, `node:net`, `node:os`, `node:path`, `node:readline`, `node:sqlite`, `node:zlib`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `evals/lib/db.mjs`
- `evals/lib/research.mjs`

#### 5. Edge cases

Reject protected or occupied ports, bound startup and shut down the process tree with escalation (`evals/lib/server.mjs:9-117`). Launch bundled Chromium and reject Google Chrome.app (`evals/lib/browser.mjs:24-51`). Reuse a headed watch window only when eligible. Per-case windows, capture directories, browser fixtures and disabled calendar integration preclude reuse (`evals/lib/watch-window.mjs:3-74`). Scope choices to pending approvals and match the exact decision (`evals/lib/approval-card.mjs:1-85`). Preserve page and dock driving, progress checkpoints and timeout handling (`evals/lib/drive.mjs:1-504`).

Keep delegated call accounting and error attribution separate (`evals/lib/invoke-metrics.mjs:1-171`, `evals/lib/trace-causes.mjs:1-54`). Trace export redacts nested sensitive values, credentials, personal data and nonces and writes with mode 0600 (`evals/lib/trace.mjs:24-39,126-216`). Do not extend that guarantee to screenshots or arbitrary report content. Use isolated profiles and synthetic fixtures.

#### 6. Existing tests

Move hermetic unit cases in `evals/lib/{approval-card,efficiency,invoke-metrics,trace-causes,watch-window}.test.mjs`. Keep specific `outcome-checks`, stress scenarios, real engine/approval and routes in DIFM. Shared cases must run with fakes unless product explicitly invokes real eval.

- `evals/lib/approval-card.test.mjs` covers clicks the tagged inline denial only inside the matching pending card (L44) and does not infer an inline decision from a label or from a choice submit button (L57) and does not choose between two matching inline controls, or hide a disabled one (L67) and preserves the tagged MCP-UI iframe decision and plan (L74).
- `evals/lib/efficiency.test.mjs` covers dedupes a bridge dispatch and its engine echo, with real failures and retries scoped to a turn (L15) and ToolSearch and discovery cannot consume work allowance, and delayed echoes count once (L61) and advisory efficiency does not hide a failure, fail a pass, change exit conditions or affect diff rank (L82).
- `evals/lib/invoke-metrics.test.mjs` covers excludes discovery, deduplicates paired events, counts only invalid invokes before arrival (L11) and does not call an approval denial invalid or a missing result valid (L28) and reports the actual first command separately from the intended probe and marks missing evidence (L35) and counts canonical discovery and execution errors and identifies the first delegated command (L48).
- `evals/lib/outcome-checks.test.mjs` covers an actual same-address harness goto supersedes assistant provenance (L202) and the harness observes a form in a live choice frame, not a chat bubble or a closed card (L321) and ambiguous To-do needs a rendered choice without a write or one exact newly saved task (L333) and every scenario provenance IN list matches a registered local command family (L552).
- `evals/lib/stress-area-scenarios.test.mjs` covers depth scenarios load in the stress tier with concrete app outcomes (L15) and malformed busy interactions and fake Calendar leftovers are rejected before launch (L33) and image-only PDF fixture is byte-stable and contains a raster on each page (L49).
- `evals/lib/trace-causes.test.mjs` covers trace.md shows the stored cause for each visible error ID and says when one is missing (L11) and a run without traces.db still writes its trace (L32).
- `evals/lib/watch-window.test.mjs` covers only ordinary headed cases use the watch window (L10) and three scripted fixture passes keep the same page but start clean (L18).

#### 7. Deleted afterwards

Retire the listed `evals/lib/` implementation files individually once their generic counterparts ship; keep DIFM launch/start/bridge/judge wrappers and all real scenarios. Never remove the whole `evals/` tree.

Import and re-export sites to update for moved symbols.

- `development/folders-redesign-2026-12-02/check.mjs:5,6`
- `development/gate-registry-2026-12-02/check-run-bundled-chromium.mjs:5`
- `development/gate-registry-2026-12-02/check.mjs:5`
- `development/scripts/check-eval-approval-dom.mjs:7`
- `development/scripts/check-playbook-fixtures.mjs:8`
- `evals/fixtures/fake-computer.mjs:3`
- `evals/lib/ainsep-approval.mjs:1`
- `evals/lib/ainsep.mjs:1,10`
- `evals/lib/chat-check.selftest.mjs:7`
- `evals/lib/checks.mjs:1,9`
- `evals/lib/demo-fixture.mjs:5,6`
- `evals/lib/demo/calendar-companion.mjs:8,9`
- `evals/lib/demo/cloud-engine.mjs:10`
- `evals/lib/demo/cloud-supplement.mjs:7`
- `evals/lib/demo/seed.mjs:9,10`
- `evals/lib/demo/sticky-receipt.mjs:3`
- `evals/lib/drop-files.mjs:1,2`
- `evals/run.mjs:37,43,44,50,51,52,53,54,56,57`
- `journeys/run.mjs:7,8,10`

- `evals/run.mjs`. Replace orchestration/metrics imports and supply DIFM harness adapters.

Also migrate or retarget these consumers and source checks.

- `development/evals/demo-cloud-run-2026-12-08/regressions/slide-artwork.mts:13`
- `development/tool-coverage/behavior-d.test.mjs:10`
- `evals/lib/approval-card.test.mjs:4`
- `evals/lib/efficiency.test.mjs:5,6,7,8`
- `evals/lib/invoke-metrics.test.mjs:3`
- `evals/lib/outcome-checks.test.mjs:10,11,12`
- `evals/lib/research.test.mjs:11`
- `evals/lib/stress-area-scenarios.test.mjs:7`
- `evals/lib/trace-causes.test.mjs:7`
- `evals/lib/watch-window.test.mjs:6,8`

#### 8. Size and risk

**L**. Isolate real sessions and inject every product selector.

### C44 Behavioral tool coverage

#### 1. Source

**257 non-test lines** across 7 files.

- `development/tool-coverage/allowlist.mjs:1-45`
- `development/tool-coverage/artifacts.mjs:1-29`
- `development/tool-coverage/catalog.mjs:1-34`
- `development/tool-coverage/check-unavailable.mjs:1-12`
- `development/tool-coverage/fixture-engine.mjs:1-86`
- `development/tool-coverage/gate.mjs:1-32`
- `development/tool-coverage/record.mjs:1-19`

#### 2. Public surface to keep

**`development/tool-coverage/allowlist.mjs`**

```js
// 11 · Keep · preserve behavior at the applicable shared boundary.
export function todoFailures(allowlist)

// 17 · Keep · preserve behavior at the applicable shared boundary.
export function growthFailures(allowlist, base)

// 28 · Keep · preserve portable checks, inject trusted base, repo paths or catalog declarations.
export function readAllowlists({ allowInferredBase = false } = {})
```

- `readAllowlists` has a return site at `development/tool-coverage/allowlist.mjs:36` with `allowlist`, `base`, `initial`.

**`development/tool-coverage/artifacts.mjs`**

```js
// 5 · Keep · preserve behavior at the applicable shared boundary.
export async function publish(file, value)

// 10 · Keep · preserve behavior at the applicable shared boundary.
export async function captureFailure(page, directory, label)

// 21 · Keep · preserve behavior at the applicable shared boundary.
export async function waitForJson(file, timeout = 20_000)
```

**`development/tool-coverage/catalog.mjs`**

```js
// 8 · Keep · preserve portable checks, inject trusted base, repo paths or catalog declarations.
export async function buildCatalog(directory)
```

**`development/tool-coverage/check-unavailable.mjs`**

```js
// 5 · Keep · preserve portable checks, inject trusted base, repo paths or catalog declarations.
export function checkUnavailable(unavailable)
```

**`development/tool-coverage/gate.mjs`**

```js
// 7 · Keep · preserve behavior at the applicable shared boundary.
export function toolCoverage({ catalog, tested, allowlist, base, capabilities })
```

- `toolCoverage` has a return site at `development/tool-coverage/gate.mjs:16` with `covered`, `missing`, `grandfathered`, `gaps`, `unavailable`, `failures`.

**`development/tool-coverage/record.mjs`**

```js
// 6 · Keep · preserve behavior at the applicable shared boundary.
export function coverageTests(directory, getPage)
```

#### 3. What stays in DIFM

Expose `CoverageCatalog`, `EvidenceRecorder` and `CoverageGateHost` for repo/base resolution, assertion/receipt directories, allowed exemptions and platform loopback fixture. DIFM keeps its allowlist file, command/catalog scopes, app test fixtures, expected availability matrix, CI wiring and product-specific audit evidence.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:assert/strict`, `node:child_process`, `node:crypto`, `node:fs`, `node:fs/promises`, `node:path`, `node:readline`, `node:sqlite`, `node:test`, `node:timers/promises`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `development/scripts/lib/guard-ratchet.mjs`
- `development/tool-coverage/fixture.mjs`

#### 5. Edge cases

Record a tool ID only after verification resolves. The after hook publishes sorted, deduplicated IDs. A supplied set is not authenticated (`development/tool-coverage/record.mjs:5-19`). Write temporary JSON with mode 0600 and rename it. Retry missing files only for up to 20 seconds. The best-effort failure screenshot has a five-second timeout and no built-in scrubbing (`development/tool-coverage/artifacts.mjs:5-29`). Keep fixtures synthetic. Validate names, executable flags and uniqueness, reject stale exceptions and check for regression against the base (`development/tool-coverage/allowlist.mjs:11-45`, `development/tool-coverage/gate.mjs:7-32`). Preserve the synthetic engine protocol and its host calls (`development/tool-coverage/fixture-engine.mjs:1-86`).

#### 6. Existing tests

Move the engine-independent `development/tool-coverage/gate.test.mjs` for allowlist ratchet/invariants. Leave `behavior*.test.mjs` and their scope/receipt assertions wired to DIFM coverage cases.

- `development/tool-coverage/gate.test.mjs` covers reports an uncovered live addition and rejects exceptions for covered, deleted and unavailable tools (L19) and the static mode permits only shrinkage and a single todo link per tool (L28) and capability claims are separate from coverage, and an unavailable alternative is not a match (L35) and recorded eval evidence needs a passing exact command and a passing concrete outcome in the newest graded attempt (L47).

#### 7. Deleted afterwards

Remove portable implementations in the seven listed entry files as equivalents ship, keeping DIFM wrappers, `allowlist.json`, fixture prompts/route labels and browser cases. Swap imports and command invocations including package/CI scripts.

Import and re-export sites to update for moved symbols.

- `development/tool-coverage/fixture.mjs:15`
- `development/tool-coverage/run.mjs:4,7,8,9`

- `package.json`. Point tool-coverage gate and unavailable check to Jini or a DIFM wrapper with product paths.

Also migrate or retarget these consumers and source checks.

- `development/tool-coverage/behavior-a.test.mjs:8`
- `development/tool-coverage/behavior-b.test.mjs:7`
- `development/tool-coverage/behavior-c.test.mjs:9`
- `development/tool-coverage/behavior-command-conformance.test.mjs:5`
- `development/tool-coverage/behavior-d.test.mjs:11`
- `development/tool-coverage/behavior-e.test.mjs:10`
- `development/tool-coverage/behavior-f.test.mjs:9`
- `development/tool-coverage/behavior-g.test.mjs:12`
- `development/tool-coverage/behavior-goals.test.mjs:6`
- `development/tool-coverage/behavior-pdf-pages.test.mjs:9`
- `development/tool-coverage/behavior-redaction.test.mjs:5`
- `development/tool-coverage/behavior-search-ranking.test.mjs:3`
- `development/tool-coverage/behavior.test.mjs:10`
- `development/tool-coverage/gate.test.mjs:1,8,10`

Check `development/tool-coverage/fixture.mjs:40`, `package.json:13,15` for the engine path and CI commands.

#### 8. Size and risk

**L**. Trusted-base policy and assertion receipt ownership.

### C45 Architecture edge guards

#### 1. Source

**82 non-test lines** across 1 file.

- `development/scripts/lib/guard-edges.mjs:1-82`

#### 2. Public surface to keep

**`development/scripts/lib/guard-edges.mjs`**

```js
// 13 · Keep · preserve behavior at the applicable shared boundary.
export function sourceEdges(file, source)

// 53 · Keep · preserve behavior at the applicable shared boundary.
export function cssEdges(file, source)

// 68 · Keep · preserve behavior at the applicable shared boundary.
export function pluginManifestEdges(root, files)
```

#### 3. What stays in DIFM

Expose `ArchitecturePolicy` providing roots, alias resolver, manifest fields and allowed/forbidden edge evaluator. DIFM keeps boundary policy, report text, baseline, script wiring and product plugin namespace.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime `postcss`, `typescript`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `development/scripts/lib/guard-source.mjs`

#### 5. Edge cases

Extract imports, re-exports, type-only forms, import-equals and import types, dynamic imports, require variants, process.getBuiltinModule, resolve calls, import.meta.glob/globEager, URL constructors relative to import.meta.url and triple-slash references. Preserve the expression and null specifier for unresolved or glob edges. Parse CSS imports and URLs with PostCSS, skipping empty and fragment targets. Plugin and MCP manifest contributions lack source locations. The host chooses the file set (`development/scripts/lib/guard-edges.mjs:6-82`).

#### 6. Existing tests

Keep guard orchestration and negative fixtures in `development/scripts/{guard-quick.test.mjs,guard-negative-fixtures.mjs}`; port representative dependency extraction and CSS cases.

#### 7. Deleted afterwards

Remove `development/scripts/lib/guard-edges.mjs` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `development/scripts/check-feature-packages.mjs:5`
- `development/scripts/lib/guard-boundaries.mjs:5`

#### 8. Size and risk

**M**. Configurable layer rules with syntax and CSS parity.

### C46 SQLite source guards

#### 1. Source

**204 non-test lines** across 2 files.

- `development/scripts/lib/guard-sql-placeholders.mjs:1-65`
- `development/scripts/lib/guard-storage.mjs:1-139`

#### 2. Public surface to keep

**`development/scripts/lib/guard-sql-placeholders.mjs`**

```js
// 39 · Keep · preserve behavior at the applicable shared boundary.
export function numberedSqlPlaceholders(file, source)

// 59 · Keep · preserve behavior at the applicable shared boundary.
export function scanSqlPlaceholders(root)
```

**`development/scripts/lib/guard-storage.mjs`**

```js
// 65 · Keep · preserve behavior at the applicable shared boundary.
export function scanStorageSource(file, source)

// 120 · Keep · preserve behavior at the applicable shared boundary.
export function checkStorageRatchet({ root, files, base, prepare })
```

#### 3. What stays in DIFM

Expose `SqlSourceGuardPolicy` with source enumerator, baseline and approved migration/transaction helper definitions. DIFM keeps ledger conventions, adoption base and legacy baseline path.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime `typescript`. Native modules `node:fs`, `node:path`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `development/scripts/lib/debt-base.mjs`
- `development/scripts/lib/guard-ratchet.mjs`
- `development/scripts/lib/guard-source.mjs`

#### 5. Edge cases

Flag prepare or exec when any reconstructed literal alternative of the first argument contains a numbered SQLite binding. Quoted and bracketed text and comments are skipped. Anonymous placeholders are allowed (`development/scripts/lib/guard-sql-placeholders.mjs:7-65`). Check DDL and raw transaction control separately, preserving trigger and ledger exemptions and stable baseline comparisons (`development/scripts/lib/guard-storage.mjs:8-139`).

#### 6. Existing tests

Move `development/scripts/lib/guard-sql-placeholders.test.mjs:5,15` (SQL scanning vs comments/quotes and scope). Keep app migration policies in `development/scripts/guard-negative-fixtures.mjs`.

- `development/scripts/lib/guard-sql-placeholders.test.mjs` covers SQL prepare and exec reject numbered bindings even in a conditional or named query (L5) and allows anonymous bindings and does not confuse comments or quoted text with bindings (L15).

#### 7. Deleted afterwards

Remove `development/scripts/lib/guard-sql-placeholders.mjs`, `development/scripts/lib/guard-storage.mjs` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `development/scripts/check-guards.mjs:4,16`
- `development/scripts/guard-negative-fixtures.mjs:2`

Also migrate or retarget these consumers and source checks.

- `development/scripts/lib/guard-sql-placeholders.test.mjs:3`

#### 8. Size and risk

**M**. Preserve DDL/transaction scanner behavior and stable ratchet identities.

### C47 Translation source and catalog guards

#### 1. Source

**311 non-test lines** across 2 files.

- `apps/desktop/scripts/i18n-check.mjs:1-123`
- `development/scripts/lib/guard-catalogs.mjs:1-188`

#### 2. Public surface to keep

**`apps/desktop/scripts/i18n-check.mjs`**

```js
// 92 · Keep · preserve behavior at the applicable shared boundary.
export function scanI18n(root, files)
```

- `scanI18n` has a return site at `apps/desktop/scripts/i18n-check.mjs:122` with `findings`, `hard`, `stats`.

**`development/scripts/lib/guard-catalogs.mjs`**

```js
// 13 · Keep · preserve behavior at the applicable shared boundary.
export function placeholders(text)

// 184 · Keep · preserve behavior at the applicable shared boundary.
export function assembledCatalogs(root)
```

#### 3. What stays in DIFM

Expose `TranslationGuardPolicy` for JSX prop and translation-call vocabulary, map of entry modules, optional locale registration, compiler parser/resolution and exemption paths. DIFM keeps locales, user-facing word lists and expected product placeholders.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime `typescript`. Native modules `node:fs`, `node:module`, `node:path`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `development/scripts/lib/guard-source.mjs`
- `development/scripts/lib/guard-workspaces.mjs`

#### 5. Edge cases

Check visible JSX and accessibility props and recognize literal keys in t, translate and browserText calls. English requires entries for semantic dotted keys. Other catalogs also need literal-copy keys. Compare every catalog value’s placeholders to its key. At calls, report missing arguments, skipping spreads and nonliteral argument objects. Do not assume a general ban on extra keys (`apps/desktop/scripts/i18n-check.mjs:5-123`). Resolve supported catalog objects, spreads and derived forms, including optional plugin locale modules, and surface unsupported expressions (`development/scripts/lib/guard-catalogs.mjs:8-188`).

#### 6. Existing tests

Keep catalog/path cases in `development/scripts/{guard-quick.test.mjs,guard-negative-fixtures.mjs}` and renderer layout contract scenarios as applicable. Port visible text/key/placeholder fixtures to Jini.

#### 7. Deleted afterwards

Remove `apps/desktop/scripts/i18n-check.mjs`, `development/scripts/lib/guard-catalogs.mjs` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `development/scripts/check-guards.mjs:8`
- `development/scripts/lib/guard-quick.mjs:1`

#### 8. Size and risk

**M**. Static catalog assembly and false-positive control.

### C48 Static parity inventory

#### 1. Source

**145 non-test lines** across 1 file.

- `development/scripts/parity-inventory.ts:1-145`

#### 2. Public surface to keep

**`development/scripts/parity-inventory.ts`**

```ts
// 42 · Keep · preserve behavior at the applicable shared boundary.
export function walk(node: ts.Node, visit: (node: ts.Node) => void)

// 55 · Keep · preserve behavior at the applicable shared boundary.
export function analyzeContracts(root: string, files: string[])
```

- `analyzeContracts` has a return site at `development/scripts/parity-inventory.ts:140` with `toolVisibility`, `ipcActions`.

#### 3. What stays in DIFM

Expose `ParityInventoryPolicy` for contract files, discriminators, command shapes, visibility exceptions and output formatting. DIFM retains schema paths, memory and view special cases, route and receipt matching, parity JSON and CI wiring.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime `typescript`. Native modules `node:path`.

DIFM coupling is via the host contributions above and the bundle, worker or script entry. The scoped source has no DIFM-specific module import.

#### 5. Edge cases

Use a TypeScript program and checker without executing application modules. Inspect schema `_output` discriminators and reject empty or nonliteral results. Resolve literals, templates, conditionals, concatenation and inferred literal unions. Recognize command objects with id, risk and input or inputSchema. Preserve nativeOutput and uiOnly handling. Return two functions. `toolVisibility(candidateFiles)` produces visible and hidden sets and `ipcActions()` produces formatted strings. The host supplies special mappings and performs the downstream parity checks (`development/scripts/parity-inventory.ts:4-145`).

#### 6. Existing tests

`development/tool-coverage/behavior-command-conformance.test.mjs` asserts tool registry conformance; retain with DIFM. Test the portable analyzer with fixtures for direct and multiplexed commands.

#### 7. Deleted afterwards

Remove `development/scripts/parity-inventory.ts` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `development/demo-coverage/check.mjs:5`
- `development/scripts/check-route-tool-parity.ts:8`
- `development/scripts/check-transport-contracts.ts:4`
- `development/scripts/generate-ai-tool-coverage.mts:9`

- `development/scripts/check-route-tool-parity.ts`. Pass DIFM recognizers and policy paths to the shared inventory.

#### 8. Size and risk

**M**. Product AST conventions parameterized.

### C49 Synthetic feed and computer fixtures

#### 1. Source

**121 non-test lines** across 2 files.

- `evals/fixtures/fake-computer.mjs:1-104`
- `evals/fixtures/fake-feed.mjs:1-17`

#### 2. Public surface to keep

**`evals/fixtures/fake-computer.mjs`**

```js
// 9 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export const readComputerState = (dir) => …

// 16 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export function createComputerState(dir)

// 21 · Keep · preserve behavior at the applicable shared boundary.
export function showComputerScreen(dir, screen)

// 31 · Keep · preserve behavior at the applicable shared boundary.
export function fakeComputer(dir)

// 96 · Keep · preserve the supporting value, schema or bound operation; publish only where the shared entry point needs it.
export const fakeComputerControls = {
  hotkey: 'Fixture only',
  show: () => Promise.resolve(() => {}),
  approveClipboard: (signal, ask) => ask?.({
    signal, timeoutMs: 30_000, descriptor: { id: 'computer.readClipboard', metadata: {
      title: 'Share clipboard text?', summary: 'Read the clipboard from the fake desk?', actionVerb: 'Share once',
    } }, details: [],
  }) ?? Promise.resolve(false),
}
```

- `fakeComputer` has a return site at `evals/fixtures/fake-computer.mjs:43` with `capabilities`, `listApps`, `listWindows`, `screenshot`, `snapshot`, `click`, `type`, `readClipboard`, `focusApp`, `doubleClick`, `key`, `scroll`, `drag`, `waitFor`, `close`.

**`evals/fixtures/fake-feed.mjs`**

```js
// 4 · Drop · retain this product binding in DIFM. Inject its value or a host adapter where needed.
export const feedUrl = 'https://relay.eval.invalid/feed.json'

// 7 · Keep · preserve behavior at the applicable shared boundary.
export function publishFeed(dir, posts)

// 13 · Keep · shared contract or operation; replace host-specific dependencies through the named ports.
export const fakeFeedReader = (dir) => …
```

#### 3. What stays in DIFM

Expose a file-backed feed reader and publisher and a synthetic desktop fixture with injected storage and target validation. DIFM supplies the fixture URL, file names, seed data, route bindings and action IDs.

#### 4. Dependencies

- Jini imports none in the scoped sources.
- Third-party/runtime no external package imports. Native modules `node:fs`, `node:path`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `evals/lib/fixture-files.mjs`

#### 5. Edge cases

Publish JSON Feed 1.1 through a temporary file and rename. Reads check cancellation and the exact allowed URL and stamp a fresh observation time. There is no server lifecycle or feed request log (`evals/fixtures/fake-feed.mjs:4-17`). Keep simulated desktop state on disk, validate targets and desks, exercise unexpected screens and instructions, record mutations and isolate clipboard content from the OS (`evals/fixtures/fake-computer.mjs:9-104`).

#### 6. Existing tests

Keep watch and native behavior tests under `development/tool-coverage/behavior-{b,f,g}.test.mjs`. The fixtures move with synthetic transport contract; exact DIFM scenario seeds stay.

#### 7. Deleted afterwards

Remove `evals/fixtures/fake-feed.mjs`, `evals/fixtures/fake-computer.mjs` after switching the import or executable entry and moving the portable tests.

Import and re-export sites to update for moved symbols.

- `evals/fixtures/eval-host.mjs:4,6`
- `evals/lib/state-checks.mjs:5`
- `evals/run.mjs:47,48`

#### 8. Size and risk

**S**. Reuse protocol fixtures while injecting host catalog.

### C50 Meeting action-item review

#### 1. Source

**275 non-test lines** across 2 files.

- `features/tasks/src/adapters/action-items/review-store.ts:1-110`
- `features/tasks/src/react/board/MeetingActionReview.tsx:1-165`

#### 2. Public surface to keep

**`features/tasks/src/adapters/action-items/review-store.ts`**

```ts
// 66 · Keep · preserve behavior at the applicable shared boundary.
export function createActionReview({ db, tasks, newId, changed, trash }: Ports)

// 110 · Keep · shared data or error contract used by the listed surface.
export type ActionReview = ReturnType<typeof createActionReview>;

// Local types referenced by the signatures above
type Ports = { trash?: ReviewTrash; db: DatabaseSync; tasks: TaskService; newId: () => string; changed: () => void };
type TrashActor = Pick<Caller, 'actor'> & { scope?: string };

type ReviewTrash = { live: string; dismiss: (id: string, actor: TrashActor) => void };
```

- `createActionReview` has a return site at `features/tasks/src/adapters/action-items/review-store.ts:75` with `list`, `pendingItem`, `page`, `listPage`, `pendingPage`, `decide`, `propose`.

**`features/tasks/src/react/board/MeetingActionReview.tsx`**

```ts
// 151 · Keep · preserve behavior at the applicable shared boundary.
export function MeetingActionReview({ ui, useReviewDecisionHook = useReviewDecision, useQueueHook = useQueue, bridge }: { bridge: ActionReviewBridge } & { ui: TaskUi; useReviewDecisionHook?: typeof useReviewDecision; useQueueHook?: typeof useQueue })
```

#### 3. What stays in DIFM

Expose `ActionItemReviewStore` and `ActionItemTaskHost` with transactional task creation and a guarded record callback, source resolver, label/translation and selection controls. DIFM keeps task schema/routes, meeting transcript source refs and board style.

#### 4. Dependencies

Manifest sources `features/tasks/package.json`.

- Jini imports none in the scoped sources.
- Third-party/runtime `react`. Native modules `node:crypto`, `node:sqlite`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/commands`
- `@difm/contracts`
- `features/tasks/src/adapters/action-items/todo.ts`
- `features/tasks/src/adapters/tasks/service.ts`
- `features/tasks/src/adapters/transaction.ts`
- `features/tasks/src/react/ui.ts`

#### 5. Edge cases

Fingerprint source kind/ID, page, lowercase title and whitespace-normalized quote, plus a marker for meeting decisions. Persist pending/approved/dismissed with optional Trash. Keep 20-row focus/offset pages, 25-row cursor pages and 100-row bounded pending summaries. A fingerprint conflict skips insertion. Only a live pending duplicate can supply an existing ID in the result. Missing or trashed proposals throw. A repeated approval returns the existing task ID and a dismissed proposal yields null. Rejection delegates to Trash when available. Otherwise it marks the row dismissed and signals a change (`features/tasks/src/adapters/action-items/review-store.ts:21-110`). Approval delegates to tasks.createReviewed with a guarded pending-row update. DIFM owns task field mapping and the transaction around task creation (`features/tasks/src/adapters/action-items/todo.ts:19-32`). The inspector shows source and quotation on the evidence tab, formats due dates in UTC on the details tab and disables both decisions while busy (`features/tasks/src/react/board/MeetingActionReview.tsx:10-49`).

#### 6. Existing tests

Keep host evidence, approval, dismissal and failed-write coverage in `development/tool-coverage/behavior-b.test.mjs:368-402` and `development/tool-coverage/behavior.test.mjs:142-155`. Extract create-once and rejection cases into shared store fixtures.

#### 7. Deleted afterwards

Remove the migrated implementations at `features/tasks/src/adapters/action-items/review-store.ts`, `features/tasks/src/react/board/MeetingActionReview.tsx` once Jini ships their replacements. Keep a DIFM adapter for the port and stable existing composition entry.

Import and re-export sites to update for moved symbols.

- `features/tasks/src/adapters/action-items/weekly.ts:5`
- `features/tasks/src/adapters/index.ts:6`
- `features/tasks/src/react/board/ActionItemsPage.tsx:3`
- `features/tasks/src/react/index.ts:3`
- `features/tasks/src/tools/action-decisions.ts:4`
- `features/tasks/src/tools/action-review.ts:7`
- `features/tasks/src/tools/action-sources.ts:6`

#### 8. Size and risk

**M**. Exactly-once task creation after reviewed choice.

### C51 Schedule cadence and history

#### 1. Source

**144 non-test lines** across 3 files.

- `features/tasks/src/react/schedule/cadence.css:1-30`
- `features/tasks/src/react/schedule/cadence.tsx:1-90`
- `features/tasks/src/react/schedule/history.ts:1-24`

#### 2. Public surface to keep

**`features/tasks/src/react/schedule/cadence.tsx`**

```ts
// 7 · Keep · shared data or error contract used by the listed surface.
export type CadenceMode = 'once' | 'hourly' | 'timed' | 'cron';

// 15 · Keep · preserve behavior at the applicable shared boundary.
export function initialCadence(initial?: DesktopScheduleInput): Timed

// 26 · Keep · preserve behavior at the applicable shared boundary.
export function readCadence({ form, mode, timed }: { form: FormData; mode: CadenceMode; timed: Timed }): ScheduleCadence

// 70 · Keep · preserve behavior at the applicable shared boundary.
export function CadenceFields({ ui, mode, onModeChange, allowsOnce, timed, onTimedChange, initial }: {
  ui: TaskUi; mode: CadenceMode; onModeChange: (mode: CadenceMode) => void; allowsOnce: boolean;
  timed: Timed; onTimedChange: (value: Timed) => void; initial?: DesktopScheduleInput;
})

// Local types referenced by the signatures above
type Timed = Exclude<ComponentProps<typeof RecurringSchedulePicker>['value'], { kind: 'hourly' }>;

type ScheduleCadence = Pick<DesktopScheduleInput, 'timing' | 'timezone'>;
```

- `initialCadence` has a return site at `features/tasks/src/react/schedule/cadence.tsx:23` with `kind`, `time`, `timezone`.
- `readCadence` has a return site at `features/tasks/src/react/schedule/cadence.tsx:32` with `timezone`, `timing`.

**`features/tasks/src/react/schedule/history.ts`**

```ts
// 7 · Keep · preserve behavior at the applicable shared boundary.
export function useScheduleHistory({ ui, bridge, id, revision, before }: {
  bridge: SchedulesBridge; id?: string; revision: number; before?: number;
} & { ui: TaskUi })
```

- `useScheduleHistory` has a return site at `features/tasks/src/react/schedule/history.ts:23` with `page`, `error`, `next`.

#### 3. What stays in DIFM

Expose `ScheduleCadenceHost` for translation and supported timing capabilities and `ScheduleHistoryPort` for cursor reads/error localization. DIFM keeps scheduler routes, persistence, error catalog, task labels and schedule permissions. Replace the fixed timezone datalist ID with a per-instance ID and keep the label and input association intact.

#### 4. Dependencies

Manifest sources `features/tasks/package.json`.

- Jini imports `@jini-ai/ui`.
- Third-party/runtime `react`.

Cut or inject these DIFM dependencies. A relative dependency that appears in another section becomes a Jini import when that section lands.

- `@difm/contracts`
- `features/tasks/src/react/ui.ts`

#### 5. Edge cases

Default to weekdays at 08:00 in the system zone. Initialize from the existing schedule. Daily, weekdays and weekly use time fields. Convert one-time local input to epoch in the browser zone. The hourly minute bounds of 0–59 and cron length limit of 180 are UI constraints. readCadence trims and converts without enforcing them. Escape in the expanded picker prevents default and restores button focus. Enter in its input prevents default (`features/tasks/src/react/schedule/cadence.tsx:7-90`). Reload on bridge, ID, revision or cursor changes. Ignore late replies after cleanup. Only the cursor gates displayed results, so previous rows can remain during a same-cursor refresh. Show 15 rows and use row 15’s cursor for next only when more rows exist (`features/tasks/src/react/schedule/history.ts:5-24`).

#### 6. Existing tests

No focused cadence UI/history test found. Keep schedule bridge coverage in `apps/desktop/src/main/composition/bridges/tasks-schedules.test.ts` for desktop scheduling and add generic local-time/keyboard/stale-pagination cases. Retain the reminder flow in `development/tool-coverage/behavior-b.test.mjs:445`.

#### 7. Deleted afterwards

Remove the migrated implementations at `features/tasks/src/react/schedule/cadence.tsx`, `features/tasks/src/react/schedule/cadence.css`, `features/tasks/src/react/schedule/history.ts` once Jini ships their replacements. Keep a DIFM adapter for the port and stable existing composition entry.

Import and re-export sites to update for moved symbols.

- `features/tasks/src/react/schedule/SchedulesPage.tsx:8`
- `features/tasks/src/react/schedule/WatchesWorkspace.tsx:5`
- `features/tasks/src/react/schedule/editor.tsx:10`

#### 8. Size and risk

**M**. Keep local-time conversion, popover keyboard and history cursors.

## Verification

Read at the pinned base using `rg` and `cat`. Parsed source text for export headers, source ranges, dependency edges and import sites. Cross-checked behavior and test cases by reading the checked-in files.

This was a read-only specification pass. It wrote this report only. No tests, compiler, build, dependency installation or push were run.

## Astra review (12-18)

- **A1–A2** — The module map mixed desktop bridges with reusable operations and omitted testing exports. Separated the ports, documented the testing barrels and corrected undo, signing, draft ownership and export checks.
- **A3–A5** — The inventories blurred public and internal types and missed runtime assets. Matched the editor, PDF and sheets entry points to their barrels and documented worker cleanup, font loading, grid edits and query limits.
- **B and C** — Several ranges and return descriptions overstated what the code guarantees. Corrected the citations, distinguished inferred returns from individual branches and filled gaps in the provider protocols.
- **Plugin migration** — The deletion steps assumed existing upstream entries. Traced local discovery and upstream registration separately and identified the executable paths and host contributions to retain.
- **Tests and callers** — The lists missed test imports, dynamic loaders, packaging inputs and static checks. Added those sites and separated existing coverage from proposed cases.

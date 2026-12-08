# Shell split, Design shims, Jini 0.7.8 upgrade, W4b readers: review of bc7baabc..4c94a688

Reviewer area: W4d shell split (bb7e926f, 6c631792, b7eaf488), Design/canvas shims, Jini 0.7.6→0.7.8 (14c8adc6, 8e71ff6e), W4b readers (430cc369, 609f2c25, 85a051a6). Read-only review of git history only.

## Findings

### 1. HIGH: Library DOCX/PDF/XLSX parsing now runs in the Electron main process, skipping the isolated Word worker
- Where: `features/library-media/src/adapters/text.ts:21` (`if (supportsFileExcerpt(item)) return readFileExcerpt(...)` runs before the `readWord` branch at :22-27); `features/library-media/src/adapters/file-reader.ts:9-14,33-37`.
- Commit: 430cc369.
- Scenario: before this change, DOCX went through `readWord`, which runs in a `utilityProcess` fork (`features/notes-office/src/adapters/word.ts`, `--max-old-space-size=96`, 12 s timeout, then kill). Now `docxExtractor` is in `formats`, so line 21 catches DOCX before line 23 and parses it in-process with mammoth. That reader allows 48 MB expanded and 3 MB output. PDF (unpdf) and XLSX (exceljs) also parse in main. A crafted or just very large 8 MB Library file (a zip bomb near the expanded cap, or a pathological PDF) blocks or OOMs the main process, which freezes every window and IPC call. Nothing enforces a wall-clock limit: only `signal`, and most callers pass none. File search (`features/files/main/search.ts` via `main/composition/bridges/files-office.ts:16`) runs up to 12 of these reads at once, so main-process memory can grow to about 12 × 48 MB of expanded data plus parser overhead.
- Fix: run `readFileExcerpt` inside the existing utility-process worker (or a new one with the same heap cap, timeout and kill). Or at least drop `docxExtractor` from `formats` so DOCX keeps using `readWord`.

### 2. MEDIUM: reader refusals now throw, so `library.get` / `library.text` fail entirely instead of returning metadata
- Where: `features/library-media/src/adapters/file-reader.ts:38-39`; callers `features/library-media/src/tools/library.ts:77` (`readDescription` awaits `readText` with no catch) and `features/library-media/src/tools/renderer.ts:133-136` (`library.text`).
- Commit: 430cc369.
- Scenario: the Jini reader returns `ok:false` for ordinary files: an encrypted or password-protected PDF, an XLSX with more than 128 columns, a workbook whose JSON goes over 512 KB, a file whose sniffed MIME differs from the stored `item.mime` (for example a `.docx` saved by another tool, or a mislabelled upload), or a name matching Jini's sensitive-name deny list. Each becomes a `ToolInputError`. `library.get` used to return the item's metadata with no excerpt (old path: `null` for PDF/XLSX, best-effort for DOCX). Now it fails, so the AI cannot even see the item's name, size or tags. That works against the iron rule, because the AI can't describe or act on the file.
- Fix: in `readFileExcerpt`, return `null` (or `{ text: '', truncated: false, note: result.message }`) on `!result.ok` or a MIME mismatch, and keep throwing only for real I/O errors.

### 3. LOW: action items from Library PDFs over 10 pages get a misleading "too long" error
- Where: `apps/desktop/src/main/action-items/source.ts:54`, combined with `file-reader.ts:11` (the default Jini `maxPages: 10` stays in effect, and only output bytes were raised).
- Commit: 430cc369.
- Scenario: a 12-page, 20 KB-text PDF returns `nextCursor` → `truncated: true` → "Choose a shorter Library document with up to 480,000 characters." The user can't fix this by following the message.
- Fix: raise `maxPages` for the action-items read (or page through with `nextCursor` up to `maxChars`), or use a page-specific error message.

### 4. LOW: Library items whose names match Jini's sensitive-name patterns can't be excerpted
- Where: `file-reader.ts:34-36`, which passes `name: item.name` into the attachment resolver, so `checkAttachmentName` rejects it.
- Commit: 430cc369.
- Scenario: a user renames a PDF to `credentials.pdf`, `server.key.pdf` or similar. The read is refused, and through finding 2 `library.get` throws. The item is already visible in the Library, so the deny list adds no protection here.
- Fix: pass a neutral name (for example `item.id + ext`) to the resolver, or treat the refusal as `null` (see finding 2).

## Checked and clean
- App.tsx split (WorkspaceChrome/Chat/Content/Page, workspace-viewers): same props, context object, ChatPanel prop spread, DockBackdrop, PageErrorBoundary, and `filePage` evaluated during render. `useChatDock` is unchanged (sessionStorage key, Escape, ⌘K, focus return, `difm:office-assist`). I found no hook-order, effect or state-reset change.
- Design shims: the `vite.config.mts:70` alias and the `tsconfig.renderer.json:13` path both map `@jini-ai/ui/sketch-editor` to `@jini-ai/canvas/adapters/excalidraw`. web-host reuses the same vite config. The ScreenFrame→DevicePreviewFrame re-export, MarkupDialog and sketch-editor-compat are consistent.
- Jini versions: every `@jini-ai/*` dependency in every package.json, and the lockfile, is 0.7.8. The Excalidraw radix-tabs override is present in pnpm-workspace.yaml.
- Slide capture (609f2c25): Jini's `withRenderWindow` creates one hidden window per operation, destroys it in `finally`, and applies a 15 s timeout plus the signal. Only data: and about: URLs are allowed. CSS viewport is 960×540 through `setZoomFactor(scale)` on a `960*scale` surface, so output size matches the old CDP path.

## Unverified suspicions
- Slide capture builds a `data:text/html;base64` URL (Jini `htmlToDataUrl`) of HTML that already inlines Library images as base64 (`features/documents/src/adapters/slides/html.ts:47`), which is about 1.8× the image bytes. If Electron 43's Chromium still caps navigable URLs at 2 MB, image slides with photos over about 1.1 MB would fail to capture or print. The old path used `Page.setDocumentContent`, which has no such limit.
- `capturePage` waits for one `'paint'` after `invalidate()` (`electron-capture.ts:52-55`). If no frame is produced, only the 15 s Jini timeout saves it. The pending listener leaks, but only until the window is destroyed.
- Each capture or print now re-creates the window and re-loads the full slide, where the old path used one page per `openSlideCapture`. Exporting a long deck may be noticeably slower, and `load()` no longer surfaces load errors until capture.
- I didn't check whether forcing `@radix-ui/react-tabs` from 1.0.2 to 1.1.0 under `@excalidraw/excalidraw@0.18.1` changes any Tabs API Excalidraw uses (library and sidebar tabs). Peer ranges for `html2canvas-pro` and `grapesjs` under `@jini-ai/canvas` may also mismatch if those entries get loaded.

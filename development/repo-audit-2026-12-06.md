# Repo audit, 2026-12-06 (read-only, before tonight's refactor)

**Summary**
1. **Biggest problems:** god files and two-way imports between main and renderer (`main/` importing `renderer/nav` and renderer i18n), plus page-to-page and feature-to-legacy imports (about 102 edges). `local-services.ts` (884 lines) and `chat-ipc.ts` (809 lines) are the worst files.
2. **Jini duplication:** about 12 Jini UI features are re-implemented locally (memory, skills, external MCP, dropzone, schedule picker, mentions…). Three separate vaults and key files; about 50 ad-hoc migrations; hand-rolled transactions; a second command registry alongside the Jini ToolRegistry.
3. **Port pattern:** many heavy libraries are loaded with `await import`/`createRequire` straight from `main/` (sharp, pdf-lib, pptxgenjs, playwright-core, pdfmake). pdf-lib and pptxgenjs have also leaked into the renderer. playwright-core is not a desktop dependency, which is a packaging risk.
4. **Consistency:** three command registration styles, i18n and lint gates that skip `features/*/renderer` `.tsx` files, 89 empty `catch {}` blocks, and 19 literal `'difm:'` channel strings outside contracts. Google Calendar code sits in core.
5. **Security:** no keychain or safeStorage use, and IPC sender checks are everywhere. The S fixes needed: `skill.terminal` must fail closed, `skill.fileRead`/`fileWrite` can reach userData key files, `openBrowser` has no URL scheme check, and the web host defaults to port 5176.

Paths are relative to `apps/desktop/src/` unless they start with `packages/`, `plugins/` or `development/`. Effort: S (under 1h), M (half a day), L (one Codex job or more). Nothing was built or run; I only used rg, sed and ls.

**Freeze list (Tovu, until the 0.7.8 host migration):**
- `renderer/pages/design/{BoardCanvas.tsx, scene.ts, reconcile.ts, grow.ts, board-sync.ts, canvas-guards.ts, screen-store.ts, engine.tsx, capture.ts}`
- `renderer/views/{ViewCanvas.tsx, CanvasEditor.tsx, canvas-draft.ts, rebase-canvas.ts}`

Any finding that touches these files is marked **after 0.7.8 host migration**.

---

## 1. Duplication of Jini

| # | Path | Problem | Fix | Effort |
|---|---|---|---|---|
| 1.1 | `renderer/pages/memory/*` (~300 lines) | Re-implements Jini `ui` memory (`MemoryList`, `MemoryConnectedPanel`, `MemoryManualEditor`). | Use the Jini memory feature and keep only the bridge adapter. | M |
| 1.2 | `renderer/pages/Skills.tsx`, `renderer/pages/SkillImport.tsx` | Duplicates Jini `ui` skills (`SkillsTab`, `SkillRow`, `SkillDraftForm`). | Swap them in. | M |
| 1.3 | `renderer/pages/ExternalMcpPanel.tsx` (169 lines) | Duplicates Jini `ui` external-mcp `ExternalMcpTab` and `@jini-ai/mcp/react` `ExternalMcpSettingsPanel`. | Swap them in. | M |
| 1.4 | `renderer/components/FileDrop.tsx` | Duplicates Jini `file-dropzone` / `folder-path-drop`. | Swap it in. | S |
| 1.5 | `features/schedules/renderer/editor.tsx` (328 lines) | Duplicates Jini `schedule-picker` (`RecurringSchedulePicker`). | Replace the cadence part with Jini's picker. | M |
| 1.6 | `renderer/components/ChatReferencePicker.tsx`, `renderer/components/CommandPrompts.tsx` | Duplicate Jini `mention-autocomplete` and `command-palette`. | Swap them in. | M |
| 1.7 | `renderer/pages/notifications/NotificationSettings.tsx` | Duplicates Jini `notifications` `NotificationsTab`. | Swap it in. | S |
| 1.8 | `features/files/renderer/{FilesBrowser,ViewerPage,FilePreview}.tsx` | Overlap Jini `viewer-shell` (image, audio and other viewer bodies) and `asset-tree-browser`. | Use the Jini viewer bodies. Keep the DIFM list, because the owner wants thin rows that scale to 500+ files. | M |
| 1.9 | `renderer/components/workspace-overlay-focus.ts`, `renderer/components/WorkspaceDialog.tsx`, `renderer/appearance.ts` | Overlap Jini `panel-kit` (`useFocusTrap`, `ErrorNotice`, `useAsyncAction`, `useDirtyGuard`), `tabbed-dialog`, and `app-shell` `useThemePreference`. | Swap them in. | S–M |
| 1.10 | `packages/commands/src/index.ts` (285 lines) next to Jini `createToolRegistry` | Two registries. About 30 `main/**/tools.ts` files build Jini `ToolRegistration`s that `main/commands/legacy.ts` adapts into commands, using hard-coded `backgroundCommands` and `reversible` Sets. `features/command-gate/main/legacy-input.ts` also validates with ajv (draft7 and 2020). | Make `command()` the only way to register (see 4.1). Keep legacy.ts only as a thin adapter, then delete ajv. | L |
| 1.11 | `main/secrets.ts`, `main/desktop-vault.ts`, `main/desktop-vault-wiring.ts` | Three vaults with three key files (`secrets-master.hex`, `app-vault-key.hex`, `vault.key`). Two of them build `AesGcmSecretSealer`, `EnvOrFileKeyring` and `SecretsVaultService` separately. The env name `DIFM_VAULT_KEY` is ambiguous: desktop-vault declares it but stubs the env read to `() => undefined`. `main/backups/snapshot.ts` and `main/backups/archive.ts` enumerate all three. | One keyring and one vault service with named scopes. Migrate the old key files once on startup. | M |
| 1.12 | `main/backups/encryption.ts` | Hand-rolled scrypt plus AES-256-GCM streaming. Jini `platform/secrets` `sealWithPassphrase` only handles UTF-8 payloads up to 16 MiB. | Keep it for now. File a Jini request for a streaming passphrase envelope. | — |
| 1.13 | `main/skills/frontmatter.ts`, `main/plugins/skill-learning.ts` | YAML and regex frontmatter parsing that duplicates `@jini-ai/agentic/skills/install` (`validateSkillMarkdown`, `validateSkillPath`, `validateSkillFiles`). | Call the Jini validators. Supply a `YamlReaderPort` backed by `yaml`. | S |
| 1.14 | About 50 `CREATE TABLE IF NOT EXISTS` plus column-sniffing `ALTER TABLE` sites (`main/chat-runs.ts`, `main/tool-activity.ts`, `main/saved-charts.ts`, `main/views/store.ts`, `main/design/store.ts`, `packages/*/src/migration.ts`) | Ad-hoc migrations with no version table. | Use the `@jini-ai/db` `migrate` helper. Convert one store per PR. | L |
| 1.15 | Hand-rolled `BEGIN IMMEDIATE/COMMIT/ROLLBACK` in `main/sqlite-client.ts`, `main/records/store.ts`, `main/views/store.ts`, `main/views/page-grants.ts`, `main/saved-charts.ts`, `main/library/media-edits.ts`, `packages/{tasks,scheduler,library,notifications}` | Several copies of the same transaction logic. `features/files` already has its own `sqliteTransaction`. | Write one `transaction(db, fn)` helper (or the Jini db kernel) and use it everywhere. | S–M |
| 1.16 | `main/slides/render.ts` | Captures slides with `playwright-core`, which overlaps Jini integrations `web-screenshot`/`desktop-page-capture` and diagnostics `playwright-page-capture`. playwright-core is only a root devDependency. | Move it behind a `SlideCapture` port and use the Jini page-capture adapter. | M |
| 1.17 | `web-host/word-worker.cts`, `main/notes/adapters/word-worker.cts` | Near-identical `require('word-extractor')` workers. | Keep one. Later move it to `@jini-ai/file-reader`. | S |
| 1.18 | `main/chat-runs.ts`, `main/chat-run-projection.ts` | Run recovery and finalization overlap Jini chat `server/durable-runs` (accept, recover) and `createAssistantRunFinalizer`. | Check whether Jini's version fits before refactoring the chat lifecycle. Prefer adopting it. | M (investigate) |
| 1.19 | `packages/scheduler` (~590 lines), `packages/notifications/src/sqlite-outbox.ts`, `packages/mcp-oauth` (~280 lines) | Jini already ships `@jini-ai/daemon` routines (`durable-scheduler.ts`, `routine-store.ts`, `schedule.ts`), the `@jini-ai/infra` fenced outbox (`in-memory-fenced.ts`, `fenced-conformance.ts`), `@jini-ai/oauth`, and OAuth fields in the `@jini-ai/mcp` hosted store. `main/external-mcp-oauth.ts` already mixes `@difm/mcp-oauth` with `@jini-ai/oauth`. | **Delete rather than rebuild.** Adapt DIFM to the Jini routines, the fenced outbox (implemented on node:sqlite) and the Jini MCP OAuth client. Still to check: whether the remote HTTP transport takes an `authProvider`. | L |
| 1.20 | `web-host/http-server.ts`, `web-host/local-access.ts` | Hand-rolled HTTP layer. `@jini-ai/http-kit` (rate-limit, request-id, origin, sse) is not used. The current version is secure: bound to 127.0.0.1, checks host, origin and sec-fetch, and compares tokens with timingSafeEqual. | Low priority. Adopt http-kit only when this code is touched anyway. | M |

`packages/memory` wraps `@jini-ai/memory` properly. No change needed there.

## 2. Third-party packages and the port pattern

Tovu's target pattern: a small interface in the core, and each heavy library as an adapter on its own subpath, imported statically (no `import()`, `createRequire` or try/catch). The host injects the adapters, and a missing adapter returns a typed error written in plain words.

| Library | Import sites | Jini wraps it? | Action |
|---|---|---|---|
| pdfjs-dist | `packages/pdf/src/adapters/{worker,signing-text,page-layout,browser,pdfjs-text,node-document,raster}.ts` | Text reading is moving to `@jini-ai/file-reader/pdf` | Read text through file-reader once it ships. Keep signing and raster in packages/pdf. |
| pdf-lib, @pdf-lib/fontkit | `packages/pdf/src/adapters/*`. **Leaks:** `main/slides/render.ts`, `renderer/pages/slides/export.ts` (`await import('pdf-lib')`) | No | Add a `mergePdfPages` adapter to `packages/pdf` and call it from both leak sites. |
| @napi-rs/canvas | `packages/pdf/src/adapters/raster.ts` (dynamic import) | No | Static import on a `./raster` subpath. |
| pdfmake, html-to-pdfmake, html-to-docx | `main/views/embedded-exports.ts` (`createRequire` for vfs_fonts) | No | Move into a `DocumentExport` adapter, either a packages/editor subpath or a new `packages/export`. |
| mammoth, turndown, sanitize-html, jsdom | `main/views/embedded-documents.ts`, `main/views/embedded-exports.ts` | Partly (file-reader for docx) | Same adapter as above. Reading docx moves to file-reader. |
| marked | `main/views/embedded-documents.ts`, `renderer/pages/notifications/NotificationBell.tsx`, `features/page-check/main/inspect.ts` | Jini `ui/renderers` renders markdown | The renderer should use the Jini markdown renderer. Main keeps one `markdown.ts` wrapper. |
| word-extractor | `web-host/word-worker.cts`, `main/notes/adapters/word-worker.cts` | file-reader (planned) | Deduplicate the two workers (see 1.17). |
| sharp | `packages/library/src/adapters/{sharp,image-edits}.ts` (dynamic). **Leak:** `main/design/images.ts` (dynamic) | No | Static import on `@difm/library/sharp`. `main/design/images.ts` should call that adapter. |
| html2canvas-pro | `renderer/pages/design/capture.ts` | Moving to `@jini-ai/canvas` | Frozen. Do after 0.7.8 host migration. |
| @excalidraw/excalidraw | `renderer/pages/design/{BoardCanvas,board-sync,scene,engine,canvas-guards}` | Moving to `@jini-ai/canvas` | Frozen. Do after 0.7.8 host migration. |
| GrapesJS | Not imported anywhere | `@jini-ai/canvas` | Nothing to do. |
| @tiptap/* | `packages/editor/src/{images,word-extensions,editor,toolbar,simple-controls,document,word-tools}.tsx` | No wrapper | Optional `EditorEngine` port in packages/editor. Its surface is already self-contained. |
| pptxgenjs | `main/slides/render.ts`, `renderer/pages/slides/export.ts` (both dynamic) | No | One `DeckExport` adapter, so main and the renderer share a single exporter. |
| playwright-core | `main/slides/render.ts` (dynamic) | Jini page-capture | See 1.16. Packaging risk: it is a root devDependency only. |
| parse5 | `main/design/jsx.ts`, `main/scheduler/feed-source.ts`, `main/adapters/web-source.ts`, `main/slides/static-html.ts` | No | Add a small `html-parse.ts` helper. Low priority. |
| @univerjs/*, exceljs, @duckdb/node-api, csv-* | `packages/sheets/src/adapters/*` (duckdb is dynamic). csv-parse also in `main/tasks/tracker.ts`, `main/login-csv.ts`, `renderer/pages/playground/data.ts` | No | Already adapters, except duckdb, which needs a static subpath. The three csv-parse sites outside sheets should call the `@difm/sheets` csv adapter. |
| tesseract.js, file-type, croner | `packages/library` and `packages/scheduler` adapters | No | Already correct. |
| yauzl | `packages/sheets/src/adapters/xlsx.ts`, `main/plugins/archive.ts` (through the Jini yauzl port, correct), `main/notes/adapters/word.ts` | Jini `agent-plugins/lifecycle` port | `word.ts` should use the same port. |
| fflate | `main/design/export.ts` | No | Fine. Leave it. |
| @fullcalendar/* | `features/calendar/renderer/{grid,CalendarPage}.tsx` | No | Fine, it is contained in one feature. |
| recharts | `renderer/components/{ChatSurfaces,ChatCharts}.tsx` | **Yes:** Jini `ui/charts` plus `core/contracts/charts` | Swap to the Jini charts. |
| open, busboy, ws, @msgpack/msgpack | `web-host/*`, `renderer/web/{browser-events,browser-rpc}.ts` | No | Fine for the web host. |
| ajv, ajv-formats | `features/command-gate/main/legacy-input.ts` | Use zod directly | Delete once legacy tools are converted (see 4.1). |
| yaml | `main/skills/frontmatter.ts` | Jini agentic (YamlReaderPort) | See 1.13. |
| @ag-ui/core | `contracts/bridge.ts`, `contracts/chat-ag-ui.ts`, `main/chat-ipc.ts`, `main/chat-ag-ui-*.ts`, `renderer/chat-progress.ts`, `renderer/chat-transport.ts` | Jini protocol | Fine, since it is a protocol type. |
| @dnd-kit, @tanstack/react-virtual | `packages/sortable-nav/src/react/*`, `features/files/renderer/FilesBrowser.tsx` | No | Fine. |

Other places that break the static-import rule:
- `createRequire`: `packages/pdf/src/adapters/{node-document,node,text-pdf}.ts`, `main/design/tailwind.ts`, `main/views/embedded-exports.ts`
- `await import`: `main/slides/render.ts` (electron, playwright-core, pdf-lib, pptxgenjs), `renderer/pages/slides/export.ts`

Dynamic plugin loading is legitimate and should stay: `main/browser-tab/wiring.ts:137`, `main/computer-use/wiring.ts:281`, `renderer/audio/browser-provider.ts` (`import.meta.glob`).

## 3. Structure

**Top 20 files by lines (excluding tests)**

| Lines | File | Note |
|---|---|---|
| 884 | `main/local-services.ts` | God composition root: binds every service, registers IPC through `redactedIpc` (~548), imports `renderer/nav` (27–29), and hard-codes `'google-calendar'` (716). |
| 809 | `main/chat-ipc.ts` | 18 IPC handlers that parse input by hand, plus AG-UI lifecycle code. |
| 486 | `packages/editor/src/tiptap-ui/icons.tsx` | Icon data, harmless. Could use RemixIcon. |
| 474 | `main/desktop-chat-main.ts` | |
| 446 | `main/views/embedded-tools.ts` | |
| 433 | `renderer/App.tsx` | 71 imports, 22 hooks, 10 lazy pages. `WorkspacePage` (417) takes a huge prop list. The same file also holds WorkspacePageColumn, DockBackdrop, SkipLink, PageBarKeys and the loading components. |
| 423 | `renderer/pages/pdf/PdfSigningWorkspace.tsx` | |
| 380 | `packages/editor/src/simple-controls.tsx` | |
| 360 | `scripts/demo/profile.ts` | |
| 355 | `plugins/agent/browser-tab/document-policy.js` | |
| 349 | `main/scheduler-wiring.ts` | |
| 348 | `renderer/web/browser-bridge.ts` | |
| 338 | `main/desktop-agent-turn-policy.ts` | |
| 328 | `features/schedules/renderer/editor.tsx` | |
| 323 | `renderer/views/EmbeddedEditor.tsx` | |
| 317 | `features/files/main/commands.ts` | |
| 310 | `main/computer-use/wiring.ts` | |
| 305 | `main/views/tools.ts` | |
| 299 | `main/phone-chat.ts` | |
| 297 | `renderer/components/ChatPanel.tsx`, `main/views/embedded.ts` | |

**Findings**

| # | Path | Problem | Fix | Effort |
|---|---|---|---|---|
| 3.1 | `main/localized-dialog.ts` | Main imports 9 renderer i18n modules: action-modes, confirmation-text, shell, chat, library, notifications, browser, workspace and schedules. | Move the dictionaries that main needs to `contracts/i18n/` (pure data). | S |
| 3.2 | `main/commands/sidebar.ts` → `renderer/nav/sidebar-layout.ts`; `main/commands/navigation.ts` → `renderer/nav/panels.ts`; `main/local-services.ts:27-29` → `renderer/nav/{panels,nav-model,workspace-panels}.ts` | Main imports the renderer nav model. | Move the pure nav model to `contracts/nav/`. | S |
| 3.3 | `web-host/*` → `main/{local-services,profile-lease,secrets,backups/restore,notes/adapters/word,notifications-wiring,mcp-ui-sandbox,chat-ipc}.ts` | The web host reaches into main internals. | Fine for now. Route it through a `main/composition` export after step 4. | — |
| 3.4 | Imports from `features/*` into legacy `main/` and `renderer/` (~102 edges) | Feature slices depend on the code they were meant to replace. `features/tasks-run/main/*` imports `main/commands/{service,actions}.ts` 7× each and `main/tasks/service.ts` 4×. `features/files/renderer` imports ShellChrome 9×. `features/schedules` imports `renderer/pages/tasks/task-query.ts`, WorkspaceDialog, IconButton and PageLayout. | Move shared UI (ShellChrome, IconButton, PageLayout, WorkspaceDialog) to `renderer/shared/`. Imports into `main/commands/*` are acceptable as a kernel. | M |
| 3.5 | `features/first-call/renderer/index.ts` ↔ `features/files/contracts` | Type cycle. files, schedules and calendar all import first-call. | Move the shared type into `contracts/`. | S |
| 3.6 | Page-to-page imports in `renderer/pages/*` | library→notes 4, tasks→library 3, office→notes 3, notifications→tasks 3, tasks→notes 2, slides→design 2. **Cycles:** tasks↔task-runner and tasks↔notifications. `renderer/pages/notes/shared.ts` acts as a shared module. | Lift `notes/shared.ts` into `renderer/shared/` and break the two cycles. | S–M |
| 3.7 | Root `features/README.md` (orphan); `main/` (~130 flat files); `renderer/pages` mixing `.tsx` files with folders; schedules split across `features/schedules` and `renderer/pages/schedules/schedules-i18n.ts`; tasks split across `renderer/pages/tasks`, `renderer/pages/task-runner` and `features/tasks-run` | Inconsistent slicing. | Delete or move the root README. Move schedules-i18n into the feature. For new work, follow the 11 `features/*` slices (`contracts/main/renderer`). Don't mass-move files tonight. | S |
| 3.8 | `main/plugins/toggle-tool.ts` (`buildPluginToggleTool`) | Dead: no callers anywhere. | Delete it. | S |
| 3.9 | `renderer/pages/sheets/SheetEditor.tsx` | Dead: never imported. Its only mention is `development/parity/renderer-effects-baseline.json:283`. | Delete it and its baseline entry, after a 30-second check that no lazy route uses it. | S |
| 3.10 | `features/calendar/main/{provider,index}.ts` (`pluginServerId({pluginId:'google-calendar'})`), `main/local-services.ts:716`, `main/plugins/credential-tool.ts:100,130` (gmail, google calendar and home assistant aliases), `main/desktop-agent-turn-policy.ts:95`, `renderer/nav/panels.ts:75`, `renderer/pages/Dashboard.tsx:115` | Vendor code in core. This breaks the AGENTS.md plugin rule. | Move the provider to `plugins/agent/google-calendar` behind the existing `bindCalendarProvider` port. Read the credential aliases from each plugin's `plugin.json`. | M |
| 3.11 | `contracts/api-key-providers.ts` | Contains the OpenAI, DeepInfra and Azure probe URLs. | Acceptable as BYOK data. Could move to plugin manifests later. | — |

DIFM packages do not import the app, and they do not import each other. Good.

## 4. Consistency

| # | Path | Problem | Fix | Effort |
|---|---|---|---|---|
| 4.1 | `main/commands/actions.ts` (`registerAction`, ~200 uses), `registry.register(command({...}))` (~102 uses), Jini `ToolRegistration` modules through `main/commands/legacy.ts` | Three ways to register commands across ~315 IDs. Metadata such as background and reversible lives in Sets in legacy.ts, not on the definitions. | Use `command()` everywhere. Put `background`/`reversible` on the definition. Codemod one domain at a time. Re-check `development/parity/route-tool-parity.json` (3,624 lines) after each domain. | M–L |
| 4.2 | `apps/desktop/scripts/i18n-check.mjs` | Only scans `src/renderer`, so `features/*/renderer` is unchecked. | Add `src/features/*/renderer`. | S |
| 4.3 | ESLint `renderer-effects` | Covers `features/*/renderer/**/*.ts` but not `.tsx`. | Add `.tsx` and refresh the baseline. | S |
| 4.4 | Lint rule `difm/theme-values` | Only covers renderer and features. `packages/editor/src/editor.css` has 22 hex values plus fallbacks to DIFM alias variables (an implicit dependency on app tokens). `packages/sortable-nav/src/style.css` has 7 rgba literals. | Point packages at `--jini-*` tokens and extend the rule. `themes.css` (36 hex values) and `difm-theme.css` (palette) are intentional. | S–M |
| 4.5 | `themes.css` | Loads fonts through `../../../../../packages/pdf/assets/...`. | Export the fonts from `@difm/pdf` (`./assets/*`). | S |
| 4.6 | Empty `catch {}` blocks (89). Worst: `renderer/pages/slides/fullscreen.ts` 4, `renderer/chat-transport.ts` 4, `main/plugins/action-media.ts` 4, `renderer/pages/Dashboard.tsx` 3, `main/slides/render.ts` 3, `main/messaging-chat.ts` 3, `main/backups/snapshot.ts` 3 | Errors are swallowed silently. The Jini errors catalog and reporter are only used in `main/desktop-chat-main.ts`. | Lint rule `no-empty` with `allowEmptyCatch:false`. Fix the top files using the Jini reporter or a comment saying why. | S–M |
| 4.7 | `main/local-services.ts` `redactedIpc` (~548) | Error redaction only applies to handlers registered through it. `main/pdf/ipc.ts` (7 handlers) and `main/chat-ipc.ts` (18) register directly and parse input by hand. | Route every `ipcMain.handle` through one `handleIpc(channel, zodSchema, fn)` that checks the sender, parses and redacts. | M |
| 4.8 | 19 literal `'difm:…'` channel strings in main, features, renderer and web-host | Channel names are duplicated outside `contracts/*.ts`. Preload repeats 220 literals on purpose (sandbox), guarded by `main/main.test.ts`. | Import the constants from contracts. Leave preload as is. | S |
| 4.9 | Mixed `*-i18n.ts` and `i18n.ts` file naming (39 files) | Naming drift. | Pick one convention for new files. Don't rename tonight. | — |

## 5. Risky spots

| # | Path | Problem | Fix | Effort |
|---|---|---|---|---|
| 5.1 | `main/skills/access.ts` (`skill.terminal`) | `if (commands.length && !commands.includes(command))` means a skill with no declared prerequisites can run any executable on PATH (it is approval-gated). | Fail closed: an empty list allows nothing. | S |
| 5.2 | `main/skills/access.ts` (`skill.fileRead`, `skill.fileWrite`) | Accepts any absolute path, so it can read or write `secrets-master.hex`, `app-vault-key.hex`, `vault.key` and `*.db` in userData (approval-gated). | Deny userData and key files, as `web-host/vite-renderer.ts:39` already does. Jini `platform/fs` guarded-reader can help. | S |
| 5.3 | `main/desktop-mcp-wiring.ts:43` | `openBrowser = ({url}) => shell.openExternal(url)` with no scheme check. | Reuse `openPublicLink` from `local-services.ts:296`, which allows only http and https. | S |
| 5.4 | `main/index.ts:58`, `main/index.ts:156-159` | `openExternal` passthrough. Verify it has the same http/https guard. | Same fix as 5.3. | S |
| 5.5 | `web-host/index.ts:105` | `DIFM_DEV_PORT` defaults to 5176, the owner's port. That is a footgun for agents. | Require an explicit port in agent and hand-check scripts, or default to a free port. | S |
| 5.6 | IPC in general | All 78 handlers across 39 files check the sender (`assertSender`/`assertChatSender` in `main/chat-ipc.ts:74`, a banner check in `main/computer-use/native-controls.ts`, a frame check in `main/app-version-ipc.ts`). | Fine. Fold into 4.7. | — |
| 5.7 | Spawns: `main/skills/access.ts`, `main/plugins/downloaded-runtime.ts`, `packages/library/src/adapters/ffmpeg.ts`, `web-host/word-process.ts` (fork) | None use `shell:true`. The installer uses an env allowlist. | Fine. | — |
| 5.8 | Secrets | No keychain or safeStorage use. The keys are file-based. | See 1.11 for consolidation. | — |

## What still holds from `development/refactor-plan-2026-12-05.md`

- **Still valid:** the six jobs (composition split of local-services, chat lifecycle, PDF signing slice, App shell, Files split, gates and boundary checks) and running gates first. Its main→renderer edge finding is still open (3.1, 3.2). So is the i18n and renderer-effects `.tsx` gap (4.2, 4.3).
- **Out of date:**
  - Line counts have grown: local-services 888→884, chat-ipc 784→809, desktop-chat-main 440→474, embedded-tools 435→446, App.tsx 401→433.
  - Its PR #9 and A-item dependencies need a re-check before reuse.
  - Before splitting the **chat lifecycle** job, check Jini chat `durable-runs` and the run-finalizer (1.18).
  - **App shell** must not touch the frozen canvas files.

## Refactor order (each step is one Codex job, safest and highest value first)

1. **Security and footguns** (S): 5.1 `skill.terminal` fails closed; 5.2 userData and key-file deny-list; 5.3/5.4 http/https guard on `openExternal`; 5.5 explicit port; delete dead code 3.8 and 3.9. No dependencies.
2. **Gates and boundaries** (S/M): 4.2 i18n-check covers features; 4.3 renderer-effects covers `.tsx`; 4.4 theme-values covers packages CSS; 4.6 no empty catch (with a baseline); a boundary lint that bans main→renderer, page→page and feature→feature imports outside contracts, starting from a baseline. No dependencies.
3. **Untangle shared modules** (S/M): 3.1 and 3.2 move the nav model and the i18n dictionaries main needs into `contracts/`; 3.5 first-call type cycle; 3.6 lift `pages/notes/shared.ts` into `renderer/shared/` and break the tasks↔task-runner and tasks↔notifications cycles; 4.8 channel constants. No dependencies.
4. **Split `main/local-services.ts`** into `main/composition/bind-*.ts` plus one `handleIpc` helper (4.7), as job 1 of the 12-05 plan; also move Google Calendar out of `:716`. No dependencies.
5. **One command style** (M): 4.1 codemod `registerAction` and legacy `ToolRegistration`s into `command()`, put the metadata on the definitions, then delete ajv. Re-check parity JSON per domain. No dependencies, but it conflicts with step 4 on `local-services.ts`, so run it after step 4.
6. **Storage kernel** (M): 1.11 one vault and keyring with a key-file migration; 1.15 one transaction helper; begin 1.14 with `@jini-ai/db` `migrate` on 2–3 stores. No dependencies.
7. **Ports for heavy libraries** (M): sharp to `@difm/library/sharp` (fixes the `main/design/images.ts` leak); a pdf-lib merge adapter in `packages/pdf` (fixes the slides leaks); a `DeckExport` adapter for pptxgenjs shared by main and the renderer; a `SlideCapture` port that replaces playwright-core (1.16); deduplicate word-worker (1.17); a `DocumentExport` adapter for `embedded-exports.ts`. PDF *reading* waits for `@jini-ai/file-reader/pdf` (**Jini 0.7.8+**).
8. **Swap DIFM UI for Jini UI** (M): Memory, Skills, ExternalMcp, FileDrop, MentionAutocomplete, NotificationsTab, RecurringSchedulePicker, Jini charts instead of recharts, and panel-kit focus and dialogs (1.1–1.9). Excludes the frozen canvas files. Hand-check through chat each time, per the iron rule.
9. **Delete rather than rebuild** (L, **after 0.7.8 verification**): move `packages/mcp-oauth` to `@jini-ai/oauth` plus the `@jini-ai/mcp` OAuth client; move `packages/scheduler` storage and cadence onto `@jini-ai/daemon` routines; move `packages/notifications/src/sqlite-outbox.ts` onto the Jini fenced outbox; evaluate Jini chat durable-runs and the finalizer for `main/chat-runs.ts`.
10. **Navigation, page tools and canvas** (L, **Jini 0.7.8+**, **after 0.7.8 host migration** for the frozen files): split the App.tsx shell, adopt the Jini navigation and page tools, and swap the frozen `renderer/pages/design/*` and `renderer/views/*Canvas*` files for `@jini-ai/canvas` imports. DIFM implements the canvas store ports on node:sqlite.

**Needed from Jini** (to be reported in development/, per the no-Jini-edits rule): a streaming passphrase envelope in `platform/secrets` (1.12); confirmation that the `@jini-ai/mcp` remote HTTP client accepts an OAuth `authProvider` (1.19).

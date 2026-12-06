# DIFM full refactor: master plan (coordinator draft, 2026-12-06)

Status: DRAFT. Codex reviews it first (`development/refactor-plan-review-2026-12-06.md`). After that review and the owner's OK, it runs as Codex jobs.

**Inputs**
- `development/repo-audit-2026-12-06.md`: the findings. Item numbers below refer to it.
- `development/refactor-inputs-tovu-2026-12-06.md`: the freeze list and Jini's port pattern.
- Tovu's answers (2026-12-06, 15:40 PT), summarized under "Heavy libraries" below.
- The house rules come from the private app template at `/Users/la/Programming/Tovu/docs/ai-app-template.md`, §1, §1b, §3, §3b and §10 (Orc-BASH).
  - **Read it by path only, and never copy it into this repo.** Cloud jobs can't read it, so the targets each job needs are restated in short form here.

## Target shape (what "done" looks like)

**Code shape**
- Functions are at most 50 lines. This is already an error in DIFM.
- Cyclomatic complexity is at most 10, already an error in DIFM.
- Cognitive complexity is at most 10 (SonarJS). This is new.
- Nesting is at most 3 levels. This is new.
- Arguments take the form `(required, optional = {})`. This is new, and checked by a lint rule.
- Non-obvious code carries a why-comment.
- Files over 500 lines raise a warning, never a blocker.

**Feature slices**
- Each feature lives in `apps/desktop/src/features/<f>/`, with `contracts/`, `main/` and `renderer/`. Eleven slices already have this shape.
- Each slice has one public `index.ts` per side.
- The core is `rules.ts`, `service.ts` and `ports.ts`. Add a port only when a second adapter is real.
- `adapters/` holds the only I/O.
- `tools.ts` holds the slice's commands, and `bind.ts` is the slice's wiring.
- In-memory doubles go in `testing/`.

**Dependency direction**
- main never imports renderer.
- No feature imports another feature, page or legacy module. Shared code goes in `contracts/` or `renderer/shared/`.
- Cross-feature glue lives only in `main/composition/bridges/<a>-<b>.ts`.
- There are no import cycles.

**Composition**
- `main/composition/index.ts` holds an explicit list of `bind<Feature>()` calls.
- One `handleIpc(channel, schema, fn)` does the sender check, the zod parse and error redaction.

**UI (Orc-BASH)**
- Rules and ports, then a pure `useX({ port })`, then a `useWiredX()`, then the view.
- Every custom hook is injected as a prop that defaults to the real hook. Ratchet this.

**Commands**
- `command()` is the only way to register a command. Metadata (`background`, `reversible`) lives on the definition.
- The parity JSON stays green.
- The iron rule stays: every UI control has a command and context.

**Heavy libraries**
- The core never imports a vendor library.
- Each library gets one adapter file that imports it statically. No `import()`, `createRequire` or try/catch around imports.
- The host injects the adapters, and a missing adapter returns a plain-words typed error.

**Ratchets**
- Every new rule starts from a committed baseline of today's debt. A baseline may only shrink.
- New code meets the rule at zero.

## Heavy libraries (Tovu's answers)

1. **Files: `@jini-ai/file-processor` (owner-approved, ships in 0.7.8; replaces the planned file-reader).**
   - The main entry holds the `FileExtractor` and `FileExporter<TDocument>` interfaces, with no heavy libraries.
   - Reading add-ons: `/read/pdf` (unpdf), `/read/docx` (mammoth), `/read/xlsx` (exceljs).
   - Writing add-ons: `/write/pdf` (pdf-lib, including `mergePdfs`), `/write/pptx` (pptxgenjs), `/write/docx` (the npm `docx` package).
   - Libraries are optional peers, so DIFM lists the ones it uses in `apps/desktop/package.json`.
   - **Until 0.7.8:** local `FileExporter` and `PdfMerger` ports shaped exactly like those interfaces, so the swap is just an import change. One adapter file per library, each with a static import.
   - **Gap: Word export.** DIFM uses `html-to-docx` and Jini uses `docx`. Keep a local html-to-docx adapter behind `FileExporter` and decide after 0.7.8.
   - **Gap: pdfmake.** Jini doesn't cover it. Keep a local adapter behind `FileExporter`.
   - **sharp** is out of Jini's scope. DIFM keeps an `ImageProcessor` port plus a sharp adapter.
2. **Reading:** after 0.7.8, PDF, docx and xlsx text reading uses `file-processor/read/*`. Until then, merge the two word-extractor workers into one.
3. **playwright-core stays (owner, 2026-12-06), but not for page capture.**
   - We keep it for the user's real browser path: AINSEP plus the Chrome plugin, so the user logs in once and it keeps working.
   - Move it from the root `package.json` into `apps/desktop` `dependencies`, so it ships in packaged builds.
   - Put it behind one `browser-driver` adapter file in the extensions slice, with a static import.
   - Slide capture moves off it, to Electron `webContents.capturePage` on an offscreen BrowserWindow. That adapter implements Jini's `captureScreenshot({ handle?, fullPage? })` port (0.7.8 page verbs).
   - Don't use `@jini-ai/canvas/adapters/browser-capture` on desktop; it is for web builds only.
4. **Leave these alone:** tiptap gets an EditorEngine port only if it's cheap. Don't touch excalidraw or html2canvas (frozen). sheets, csv, tesseract and croner already use adapters.

## Hard constraints for every job

- **Freeze:** the 13 canvas files on the freeze list. Don't move, rename or restructure them.
- Never edit Jini.
- Never touch port 5176 or the owner's userData.
- No keychain or safeStorage.
- No local gates, typecheck, lint, build or tests on the Mac. Codex Cloud runs the gates after the owner OKs a push.
- Each job is behaviour-preserving, except for the security fixes. No UI redesign; the UI pass (`codex/ui-pass-local`) has already landed separately.
- Keep `development/parity/route-tool-parity.json` and the i18n dictionaries in sync in every job that moves a command or a string.
- A job touches only its own slice plus its own bind file. Shared files (App.tsx routes, the composition list, parity JSON) change in small, append-only hunks so parallel branches merge cleanly.

## Waves

### Wave 0: guards, serial, tonight

| Job | Content | Size |
|---|---|---|
| R0a `refactor-security` | Audit step 1. `skill.terminal` fails closed. `skill.fileRead`/`fileWrite` deny userData, key files and `*.db`. A single `openExternalSafe` (http/https only) is used at `desktop-mcp-wiring.ts:43` and `index.ts:58/156`. The web host requires an explicit port and never defaults to 5176. Delete `toggle-tool.ts` and `SheetEditor.tsx`, plus its baseline line. | S |
| R0b `refactor-guards` | Add sonarjs `cognitive-complexity` 10, `max-depth` 3, `no-empty` (no empty catch), and a `max-params` 2 or object-arg rule. Lint scope covers `packages/*` and `features/*/renderer/**/*.tsx`. The i18n check covers features. theme-values covers package CSS. Port Jini's `check-complexity` (ratchet vs base ref), `check-size`, `check-hook-injection` and `check-why-comments`, and OM's `boundaries.mjs` edge table plus dependency-cruiser `no-circular`. Every rule gets a baseline file and `npm run check:*` scripts wired into `gates`. | M |

R0a and R0b can run in parallel, since they touch different files.

### Wave 1: untangle and compose, serial

| Job | Content | Size |
|---|---|---|
| R1a `refactor-contracts` | Audit step 3. Move the nav model and the i18n dictionaries main needs into `contracts/`. Fix the first-call type cycle. Lift `pages/notes/shared.ts` and the shared UI (ShellChrome, IconButton, PageLayout, WorkspaceDialog) into `renderer/shared/`. Break the tasks↔task-runner and tasks↔notifications cycles. Channel constants come from contracts. The boundary baseline shrinks. | M |
| R1b `refactor-composition` | Audit step 4. Split `local-services.ts` into `main/composition/{index,bind-*}.ts` plus `bridges/`. Write one `handleIpc` and route chat-ipc's 18 handlers and pdf/ipc's 7 through it. Move Google Calendar into `plugins/agent/google-calendar` behind `bindCalendarProvider`. | L |
| R1c `refactor-commands` | Audit step 5. Codemod `registerAction` and the legacy ToolRegistrations into `command()`, putting metadata on the definitions. Delete ajv. Check parity per domain. Tool definitions move into their slice's `tools.ts` where a slice exists. | L |

R1b depends on R1a, and R1c depends on R1b (they share files).

### Wave 2: feature slicing, parallel, one job per slice, after Wave 1

Move the ~120 flat files in `main/` and the matching `renderer/pages/*` into slices. Each job:
- moves its files;
- adds `index.ts`, ports, service and adapters;
- writes the Orc-BASH hooks (injected as props);
- adds a memory double;
- writes the slice's `bind.ts`;
- shrinks the boundary, complexity and size baselines for what it touched.

| Slice | Main sources (examples) | Renderer |
|---|---|---|
| chat | chat-*.ts, desktop-chat-main, desktop-agent-*, phone-* | ChatPanel and chat components |
| tasks | tasks/, task-runner-*.ts (merge into the existing `tasks-run`) | pages/tasks, task-runner |
| notes-office | notes/, notes-wiring | pages/notes, office (merge into `office-session`) |
| library-media | library/, library-wiring, ocr/ | pages/library |
| documents | pdf/, sheets/, sheets-wiring, slides/ (adds the FileExporter, PdfMerger and capturePage adapters; slides stop importing playwright-core) | pages/pdf, pdfs, sheets, slides |
| messaging-notify | messaging-*.ts, notification-*.ts, notifications-* | pages/messaging, notifications |
| secrets-vault | secrets*, desktop-vault*, secret-*, api-keys*, fast-api-keys (one keyring with key-file migration, audit 1.11) | Secrets, passwords |
| extensions | plugins/, skills/, external-mcp-*, browser-tab, computer-use, ainsep | Plugins, AgentPlugins, Skills, ExternalMcpPanel, Integrations, Package* |
| admin | trash/, records/, backups/, run-activity, tool-activity, command-activity, dashboard* | Activity, Trash, Dashboard, Settings |
| views-design (non-frozen files only) | views/, design/ (outside the freeze list) | views/, pages/design (outside the freeze list) |

Merge order: each slice job merges as soon as its report is clean, and the next jobs rebase. At most 4 run at once, since node_modules is shared.

### Wave 3: storage and Jini UI, parallel, after Wave 2

| Job | Content |
|---|---|
| R3a `refactor-storage` | One `transaction(db, fn)` helper (audit 1.15). `@jini-ai/db` migrate on 3 stores (1.14), with the rest ratcheted. |
| R3b `refactor-jini-ui` | Audit step 8: swap in Jini Memory, Skills, ExternalMcp, FileDrop, MentionAutocomplete, NotificationsTab, RecurringSchedulePicker, charts (drop recharts) and panel-kit. Each swap gets a chat hand-check. |

### Wave 4: after Jini 0.7.8 is published and verified

1. Delete rather than rebuild:
   - mcp-oauth → @jini-ai/oauth plus the MCP client;
   - scheduler → daemon routines;
   - outbox → fenced outbox;
   - evaluate durable-runs for chat-runs.
2. Use file-reader for PDF, docx and xlsx reading.
3. Wire the capture adapter into the `captureScreenshot` port.
4. Adopt Jini navigation and page tools, and delete DIFM's copies.
5. Run Tovu's "Host migration" list: canvas imports and ScreenFrame → DevicePreviewFrame.
6. Split the App.tsx shell.

## Verification per wave

1. Each local Codex job ends with `node --check` only, plus a report in `development/refactor-<job>-2026-12-06.md`.
2. The coordinator reviews the diff, merges into `codex/refactor` (the integration branch, not main), and asks the owner before each push.
3. Codex Cloud runs `npm run gates` on the pushed `codex/refactor` and fixes failures.
4. Visual check on the Mac (owner rule: UI visual only), in browser mode on its own port. It sends real chat prompts in the main chat and the side panel.
5. After Waves 1 and 2, run the hard and stress evals on request, then merge `codex/refactor` into main.

## Open questions for the review

1. Should Wave 2 slices live in `apps/desktop/src/features/<f>` (the current convention) or become workspace packages (`features/<f>` with `package.json`, as in OM)? The coordinator's view is to stay in-app now and promote later.
2. Should R1c (command codemod) run before Wave 2, as planned, or happen per slice inside Wave 2?
3. Is a `max-params`/object-arg rule worth the churn now, or should it be ratcheted only on new code?

## Owner decision (2026-12-06, 15:45 PT): each feature is its own workspace package

This overrides review answer 1. The owner wants the most robust long-term shape, regardless of how big the change is. That is the template's settled default for new apps, §3b.

**Packages and folders**
- Each feature is `features/<f>/` at the repo root, as the workspace package `@difm/<f>`, with `"kind": "feature"`. Add it to the root `workspaces`.
- The domain parts of today's `packages/{tasks,notes,library,notifications,scheduler,sheets,pdf,editor,messaging}` fold into their feature package.
- Cross-cutting kernels stay in `packages/` (commands, sortable-nav, memory) and in `contracts/`.

**At most 5 subpaths per package**
- `.`: types, rules, service and ports. Pure; no I/O at import time.
- `./adapters`: the only I/O, with static imports of Node libraries and node:sqlite.
- `./tools`: command definitions and handlers, plus risk.
- `./react`: Orc-BASH hooks and views, with hooks injected as props. No Node or Electron imports.
- `./testing`: memory doubles and port suites. Production never imports it.

**Dependency rules**
- The package manifest is the boundary. A feature lists only `@difm/contracts`, kernels and Jini in `dependencies`. It never lists another feature.
- The app (`apps/desktop`) keeps only:
  - the shell and routes;
  - `main/composition` (`bind<F>`, `bridges/<a>-<b>.ts`, `handleIpc`, preload);
  - Electron adapters;
  - the two host entry points.
- Cross-feature glue lives only in the app's bridges.
- Contracts become `packages/contracts` (`@difm/contracts`, pure: no node, React or app imports).

**Effect on the waves**
- Waves 0 and 1 are unchanged, except that R1a also creates `@difm/contracts`.
- Each Wave 2 job creates one feature package. The library-media pilot also sets up the shared package template: tsconfig, exports, build and the Vite/Electron resolution.
- The Wave 2 briefs are revised by Codex before dispatch.

### Second opinion: Gemini 4 Neon agrees (asked neutrally; `gemini-feature-packages-2026-12-06.md`)

**Adopt these refinements:**
1. **Two tiers.**
   - `packages/*` holds horizontal engines (kernel, pdf, sheets, editor, scheduler and similar). These never import features.
   - `features/*` holds vertical slices. These never import another feature or the app.
   - Absorb the overlapping `packages/tasks` and `packages/library` into their features.
2. **Live-source export condition.** Each export has a `"@difm/source": "./src/....ts"` condition, used by Vite, tsx and the IDE, so there's no stale `dist/`. CI and packaging use `tsc -b` with project references.
3. **Transport-agnostic slices.** No `ipcMain` or HTTP inside a feature. Slices expose typed, zod-validated procedures, and the app mounts them on Electron IPC and on the browser-mode server.
4. **Contract test suites.** Each feature's `./testing` exports `run<Port>ContractTests(factory)`, run against both the memory double and the SQLite adapter.
5. **Inversion for admin and extensions.** Features export contributions (SettingsSection, HealthCheck and similar), and composition hands them to admin and extensions. This avoids god slices.
6. **A conformance check.** Every `features/*` package has the required exports shape, no electron dependency and no feature-to-feature dependency. Plus the uniform internal-layer rules (core does no I/O; react doesn't import adapters; production never imports testing).
7. **One composition file per slice,** `composition/slices/<f>.ts`, plus `bridges/` and a one-line-per-slice manifest.

**Not adopted without the owner:**
- **Switch npm to pnpm.** *Corrected 2026-12-06:* Jini, Open Marketing and Jenzi already use pnpm; only Tovu and DIFM use npm. The switch is recommended and needs the owner's OK. Until then, an undeclared-dependency check covers the gap.
- **A slice-local hooks Provider/context.** Not adopted; the owner confirmed hooks are passed as props. This conflicts with the owner rule that every custom hook is injected as a prop. Keep props.

### Tovu's review of the refinements (2026-12-06)
- **Procedures are the tool catalog.** A slice's zod-checked `./tools` catalog is its procedure set. Don't build a second procedure registry. The app's one dispatcher mounts that catalog on IPC, the browser-mode HTTP server and MCP, which gives UI and AI the same actions (the iron rule).
- **The live-source condition is for private workspace packages only.** Never put it in a published package. CI still builds with `tsc -b`.
- **The composition manifest is the bind-completeness list.** Keep one list, not two.
- **Contribution hosts.** Admin, settings and extensions receive contributions from `bind()`.

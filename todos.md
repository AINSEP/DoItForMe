# DoItForMe — session task list (2026-12-01)

Legend: [ ] todo · [~] in progress · [x] done

## CURRENT (Dec 8) — read this first
Everything from waves 1–3 is on main: command registry, AG-UI chat, key icon + keys modal, in-chat key cards, Page Builder, Office (Docs/Sheets/Slides), FAB + dock, Views, Playground tabs, Hermes memory/recall/triggers, channels (Slack/Discord/Signal/email/WhatsApp/Telegram), phone tasks, browser tab, voice, meetings, OCR, Home Assistant, setup wizard + backups, Trash, PDF signing, image/video/security plugins, computer use (Cua), browser-use + action modes, background plugin use in schedules/phone, English + Spanish.

### Dec 3–4 owner requests (added by doitforme-36 takeover; full audit: development/takeover-audit-2026-12-03.md)
- [ ] DASHBOARD above Chat in the nav: latest notifications, most urgent items, severity levels. Start with 2–3 mockups for the owner to pick from. The old plan was lost with DoItForMe-research.
- [~] AI knows the current page and open item and acts on it; understandable PDF signing (place on page, draw/type); Docs and file-page drag-and-drop. Codex job page-context (DoItForMe-page-context) is running.
- [~] One engine session per chat (no new session per message), calendar flood from hourly schedules, duplicate schedules, `notification.test`. On codex/chat-speed (6d128792), not merged. A Sonnet-high check is running.
- [~] Demo data plus 40+ real user-task tests run with a REAL AI. Codex job seed-stress is paused with 53 scenarios uncommitted.
- [ ] Dev watcher: browser-mode HMR (web-host/vite-renderer.ts:30 has hmr:false) plus main-process auto-restart.
- [ ] Gate guards: icon button without a tooltip, dialog without an X, raw MIME text, hard-coded colors (promised Dec 4, not built).
- [ ] Self-solving anti-cheat test loop (scripted Playwright, locked/hidden tests, builder ≠ checker, daily summary). Waiting for owner approval.
- [ ] Restyle the remaining pages in the new theme: Slides, Sheets, Design, Docs/Tiptap toolbar, Library, Plugins/Secrets/Trash, notifications popover. Fix the stale styles/README.md.
- [ ] Stickies follow-ups (hand-check 2026-12-06). Do these on the Mac in Electron:
  - Pin and floating-window checks (step 3).
  - Library still shows "No files found" under matching stickies.
  - The Library tool's "Found no results" summary ignores `stickies` results.
  - At 1160px the chat-history close button blocks clicks on New chat.
- [ ] Design canvas (frozen code): shrinking the window while a board is open pushes screens out of view, and reopening the board fixes it. Fixing it needs an owner OK to touch the frozen canvas files. Found in the samples hand-check on 2026-12-06.
- [ ] Swappable design systems (Administration → Appearance, like Jenzi; owner confirmed 2026-12-06: themes such as Glide, Mono and Classic, plus color mode, accent and font). Ships as a Jini package in 0.7.9: Appearance page, theme upload, Glide, Mono and Classic, with Jini's theme as the fallback. When it ships, import it and set the default theme in one line. Jenzi will ping us. Trap: never pass AdminShell a `theme` prop, because its inline --jini-* on <html> overrides every app stylesheet. DIFM doesn't pass it today.
- [ ] White/black/purple design system (ec95a817) was checked only on Chat and To-dos. Sweep every page in both themes for grey fills and hard-coded hex. `--surface-2` is now lavender #f5f3ff, so segmented controls and pills turn lavender: check that is intended.
- [ ] Font choice (Inter/Geist) persists in saved settings, not sessionStorage (renderer appearance.ts).
- [ ] Marketing logo (chart with up-arrow): only on Open-Marketing's list. Ask the owner whether to tell that session.
- [ ] showMessageBox native dialogs still in browser-tab/wiring.ts, action-modes/router.ts, computer-use/native-controls.ts, external-mcp-confirmation.ts. Confirm they are only no-chat fallbacks.
- [ ] Unmerged local-only branches: codex/inbox-triage, claude/html-slides, codex/approval-inline (merged but never pushed). Keep or drop?

### Running
- [x] tools job PUSHED 37ee652: 0 gaps across 331 routes; AI can change language/theme/notifications/sidebar; PDF signing stays owner-only; Codex empty-reply bug, mic moved next to Attach, sidebar groups verified.

### Next
- [ ] Refactor job R1d, error boundaries and observability (owner, 2026-12-06). Runs after R1c lands; write the brief then, because pushing earlier would break R1c's fast-forward. Follow §1c of the Tovu playbook (`Tovu/docs/ai-app-template.md`, path only) and copy Open Marketing's shape (`apps/studio/src/app/shell/StudioErrorBoundary.tsx` and `src/composition/index.ts`).
  - The composition root injects a noop observability port and error reporter from `@jini-ai/core/contracts/observability`.
  - A React boundary on the shell and one per page. They track fixed crash codes, never exception text, and show translated fallback words.
  - Electron main catches uncaught exceptions, unhandled rejections and renderer-process-gone.
  - IPC failures go through the reporter with one error ID.
  - AI tools for this (iron rule): read the error log by error ID, and send a test error.
  - Each Wave 2 slice then adds its own boundary and `trackOperation` calls.
  - Jini 0.7.4 already has `installFatalExceptionHandlers` (`@jini-ai/desktop-host`) and `runOperation`/`createErrorReporter` (`@jini-ai/core`). It lacks `mountRecoveringRenderer`, `UiFailureProvider` and `fanOutProductAnalytics`: use those after the Jini upgrade, and write an app-owned shell boundary until then. Tovu updated playbook §1c and §14 on 2026-12-06.
- [ ] Memory profiling like Tovu's (owner, 2026-12-06): the settings-wheel dropdown shows a short summary of the app's memory, and clicking it opens a modal with the full breakdown. The AI also gets a read tool (`diagnostics.memory.get`). Tovu's answer: reuse Jini.
  - Jini parts: `@jini-ai/desktop-host/electron/memory-sampler` (`readDesktopMemory`, `groupMemoryMetric`), `@jini-ai/platform/process`, the `@jini-ai/core/contracts/site/contracts-resources` types, and `@jini-ai/ui/resource-monitor` (`ResourceTable`, `useResourceReadings`).
  - Copy only the rules from Tovu's `apps/desktop/src/desktop-resources.ts`, `renderer/ResourcesPanel.tsx` and `resources-ipc.ts`: count only the app's own process tree, warn at 1.5 GB or at CPU ≥80% across 2 samples, and never show unknown as 0.
  - Jini 0.7.9 will add the ready-made chip-and-modal and `diagnostics.memory.get`. Until then DIFM builds its own.
  - Plan: add it to the admin slice job (batch 3) on the refactor branch.
  - Tovu playbook §9b item 7.
- [ ] PostHog product analytics as a provider plugin behind the Jini port, never in core. Wait for the EU/EEA consent decision Open Marketing is settling (on by default with notice elsewhere).
- [x] Mac app rebuilt; packaged app crashed at startup (main imported renderer files that the renderer build deleted). Fixed build order. Launch check with throwaway data: wizard, Chat, Tasks, Docs, Sheets, Library, Schedules, Trash, Settings open, 0 page errors. dmg: DoItForMe-release/apps/desktop/release/.
- [ ] Proper fix: move modules main imports from src/renderer (routes, panels, i18n catalogs) into src/contracts or a shared folder.

### Open
- [ ] SELF-LEARNING loop like Hermes (owner, Dec 2): after-turn background review saves facts and creates/patches skills from successes and corrections, plus a curator (archive/merge, backups, report). Learned things apply AUTOMATICALLY (user does no work), but a sidebar "Learning" page shows the live feed with source chat, diff, edit and undo, so a wrong lesson can be fixed. Design of the review/correct UX still TBD: figure out later.
- [ ] LIVE browser/computer use: decided Chrome tab (default) + browser-use 0.11.13 (isolated, optional) and Cua Driver 0.71.1 behind ComputerUseProvider (UI-TARS stub). Code and install prompts shipped, but nothing has been downloaded or run for real yet. Needs a live install + real task, and macOS Accessibility/Screen Recording grants from the owner.
- [ ] research-doc follow-ups (Sonnet, Dec 3): Claude doesn't load the research skill reliably and cites "Source A/B" as plain text (evals 0/3; add a hint on doc.create/doc.insert); cited URLs sometimes missing from the Sources list; Codex never flags thin sourcing; an agent edit to an open Doc stays a pending suggestion and blocks doc.export; the eval judge screenshot must include the Sources section.
- [ ] tasks-run follow-ups (Sonnet check, Dec 3): (1) Action Items can't read a doc created earlier in the same chat (source gate; needs a design call); (2) `task.list` has no text search or total count (Codex used 112 calls for an inbox summary); (3) task import refuses .csv; (4) the "review no longer current" error should tell the AI to call `taskRun.refresh`; (5) `actionItems.weeklyTasks` returned invalid on an inbox question; live phone stop/approve/deny not tested.
- [ ] BUG (office-check-2, Dec 3): `doc.read {}` right after `doc.open` in a new turn fails ("No doc is open") because the run's active doc is fixed at turn start; doc.open should wait for the live editor and register as the run's active doc (a naive fallback 0877b81 made it worse, reverted). Codex opening a deck during export navigates the main Chat page away. Slides export buttons are disabled until "Save slide" with no hint.
- [ ] First-try rejections still open (gate-check, Dec 3): to-dos have no `priority` field, so "…high priority" fails once on both engines with only "Unknown field: priority." (apps/desktop/src/main/tasks/types.ts:15): list the valid fields in the error, or add priority. doc.read needs the page open first; AI doc edits stay suggestions only the owner can accept, which blocks AI export. Feed into the first-call Codex job.
- [ ] Calendar polish (calendar-check, Dec 3): docked at 1280, month event titles truncate; Events list buttons have heavy borders; the "declined" notice stays visible over the New event dialog; toggling All day resets times to 09:00; calendar.open from the main Chat page navigates away mid-conversation (consider opening beside the chat); the New/Edit event dialogs are modals (owner prefers side panels). Tasks-run: task page uses word buttons (Back/Edit/Trash): switch to icons.
- [ ] office-export check UNFINISHED (office-check died with session 9d, Dec 3): branch codex/office-export (DoItForMe-office-export, HEAD has its alias fixes, gates not re-run). Sonnet checker to do: gates; browser check of every save/export control and opening the exported PDF/DOCX/PPTX; new eval cases on Claude Code + Codex; 4 hand prompts in main chat + dock ("write a short doc about our Q1 goals and save it", "export this doc as PDF and Word", "make a 3-slide deck about our launch and export it as PDF and PowerPoint", "open my launch deck"); Verification section in development/office-export-2026-12-02.md. Then merge.
- [ ] BUG (files-check, Dec 3): the command registry's revision is GLOBAL, so any user write (even an unrelated sidebar move) voids every pending AI approval ("command changed while awaiting approval"). Scope approval staleness to the affected entity. Also: an unexplained user `sidebar.move` was logged during an approval (Schedules and Memory swapped), maybe related to the earlier sidebar self-reorder. PDF signing panel and inspector are cramped beside the dock at 1440 px.
- [ ] USE CASE (owner, Dec 2 late): "watch Tibo's X account; tell me on my phone when he announces a Codex reset" — general pattern: schedule → read a social account → notify only on NEW match → push to phone. Have: schedules, notifications, browser-tab (reads x.com in owner's logged-in Chrome), web-search, xurl skill (X API, paid reads), Telegram/WhatsApp/Signal channel plugins. Gaps: phone delivery of schedule results never verified live (Telegram easiest; WhatsApp needs Meta Business; no SMS/Twilio plugin); schedules only run while DIFM is open; confirm the handle (likely @thsottiaux) with owner. Make it an eval case + a Codex job (schedule 'notify only if new' with dedupe state).
- [~] Folders (owner, Dec 2): FOLDERS-FIRST page (root = folders only; open a folder → its items by reference; labels in SQLite, searchable by AI; Library/Media stay the all-items places) + thin one-line virtualized list (500+ files) + ONE "Viewer" tab (owner rejected a tab per file, 23:39) instead of modals (assistant usable beside every tab; files.open/tabs.list/focus/close; active tab in page context). Codex running in DoItForMe-files (brief codex-jobs/files-viewer.md); feature-sliced pilot (features/files/). Aborted double-run stashed as stash@{0} on claude/files-page.
- [ ] OWNER DECISIONS pending: (0) APPROVE dashboard + severity plan DoItForMe-research/dashboard-severity-plan-2026-12-02.md (incl. X via Chrome tab? Telegram default?); (1) should rejected-then-retried tool calls fail an eval case? (2) add an evals `--smoke` tier? (3) image key: DeepInfra or OpenAI? (4) Fast mode in the model picker? (5) delete old logs in ~/Programming root (OM-integrate-1201.log, autofix.log)? (6) stop designrec server on 5211 + remove DoItForMe-designrec worktree? (7) keep or remove /private/tmp/difm-i18n-integration (unmerged 3b8cb01)? (8) Microsoft app registration for Outlook.
- [ ] Workflow (owner, Dec 2 late; for upcoming jobs): Codex plans → owner approves → Codex codes → one Opus subagent checks (browser + real chat). Coordinator reviews/merges only; save Claude credits for owner's motion/UI design. Complex stress evals (`npm run evals`) after every big merge batch, on request/coordinator-started only, never CI.
- [ ] BUG (app-wide, pdfs-check Dec 2): every user-initiated download/plugin toggle pops an "Approve command" card with raw JSON — packages/commands approves every `external` command incl. user clicks. User-initiated calls must skip approval; only AI calls get cards. Same family as the plugin-toggle approval bug. Also: `pdf.remove_field` description hint (remove the one obvious extra field instead of asking); re-run the 2 new PDF main-chat/side-panel eval cases on Codex; fresh window jumps to last sign route (view state server-side).
- [ ] QUEUED (owner, Dec 2): feature-slicing re-architecture. Plan: DoItForMe-research/arch-migration-plan-2026-12-02.md; coordinator trims in arch-migration-plan-review-2026-12-02.md (no DDL re-adoption sweep, no 79-file driver sweep). ~8–10 Codex jobs, one at a time BETWEEN feature batches: stage 1 (Library/OCR cycle) after inbox/office/pdfs merge; gate after Files+Calendar pilots.
- [ ] PDF follow-ups: find_text needs an OCR fallback for image-only PDFs (the real pitch deck has no text layer, so Find returns nothing); pdf.page_image so the AI can see a page; rotate/reorder commands (package has them). Compress, redact, annotate: later, on request.
- [ ] Auto-plugins leftovers (main 0cde459): verify the Using strip after reload and that a plugin excluded before first load isn't injected; finish the redesign comparison (Codex auto vs off, the "hi" recheck); "Design a screen" also loads slide-design (Jini req 10); give design turns a capture of the current page (both runs guessed DIFM's sidebar, which mattered more than the plugin). Also: the user's own plugin toggle clicks still show an "Approve command" card (user clicks shouldn't need approval); existing profiles with these plugins installed-but-off stay off. Handoff: DoItForMe-autoplug/development/auto-plugins-handoff-3-2026-12-02.md. Jini requests 10–14 in development/jini-requests-auto-plugins.md.
- [ ] BUG (pdfs-page-2): every page requests `difm:app:read-display` ~10–20×/s while idle — refresh loop in use-interface-preferences or sortable nav. Likely part of the machine load.
- [ ] PDFs follow-ups (owner): AI drives everything on the signing panel (pdf.find_text with page+box; signer/assign/required/move/resize/delete commands), signing UI redesign (tabs side panel, icon palette, slim toolbar) following Jini ui-ux-design skill, real-PDF test with ~/Desktop/tovu-pitch-deck.pdf (copy only), AI-assisted signing with saved signature + one approval card. PDFs page itself is on main (b088c54).
- [ ] Architecture: feature slicing — each feature becomes one folder with an index.ts public API (main + renderer + contracts together), drop-in/removable; lint boundary rule (no deep imports). Part of the architecture fix pass.
- [ ] AI-gap fixes (iron rule): plan DoItForMe-research/ai-gaps-fix-plan-2026-12-02.md (audits done; sent to tovu-6c). Batches G1–G4 via Codex 6.2 Sol High, interleaved with top-10 batches, at most 3 jobs running. G1 next: gate + registry, first-call schema fixes + get_page_context, tasks (task.run etc.).
- [ ] QUEUED (owner, Dec 2) AI-assisted signing: owner saves a signature once (exists: saved signature + Forget); AI reads the PDF, finds where to sign (pdf.detect_sign_fields), places boxes (pdf.add_field), then a new `pdf.sign_with_saved` shows ONE approval card with a preview of every placement (signature, initials, date, name) → owner taps Approve → signed copy + certificate page saved to Library → download or (later) email back. Never signs without that approval. Builds on claude/pdfs-page once merged.
- [ ] EVAL BUGS (ai-evals-2, Dec 2; feed into top-10 item 8 reliability): (1) first call to many commands rejected as invalid input then retried (task.*, doc.*, memory.propose, schedule.create, design.*, view.get, plugin.*) — biggest reliability issue; (2) doc-derived to-dos need Action Items, off in a new workspace → stalls; (3) unshared Library files invisible + no Library rename; (4) logins.save fails on fresh browser-mode data dir, no tool lists logins; (5) no chat path for deck → PDF; (6) Weather US-only; (7) AI-built pages: frozen snapshot or tasks.list binding without "this week"/due sort; (8) design.screen.update rejected repeatedly; (9) no custom-skill create command on that base (tool-errors added skill.create — recheck); (10) split replies (base predates para-break fix — recheck). Baselines: --quick 3/10 (all outcomes OK, failed-tool count), --stress 1/15.
- [ ] QUEUED (owner, Dec 2): modals vs AI control. ~31 dialog/modal components in 60 renderer files. Rule: the AI never drives a modal by clicking; every modal's action is a registry command the AI calls directly, and AI-started actions confirm through the in-chat approval card. Job: audit every modal → list its fields/actions and the matching command (add missing ones + parity); add `ui.open` with prefill so the AI can open a dialog pre-filled for the user to review; turn edit-style modals (settings, rename, details) into inline panels/side sheets where it reads better; keep modals only for confirmations. Extend the parity gate to flag dialog actions without a command.
- [~] Top-10 market items: plan DONE (DoItForMe-research/plan-top10-codex-2026-12-02.md + review). BUILDING via Codex 6.2 Sol High from DoItForMe-research/codex-jobs/queue.tsv (≤3 jobs incl. Opus checkers). Inbox triage built (needs Opus check; Outlook needs owner's Microsoft app registration); save/export built (office-check verifying).
- [ ] Architecture fix pass (review done: DoItForMe-research/architecture-review-2026-12-02.md). Verdict: modular Partly, feature-sliced No, DI Partly. Top flaws: (1) no feature boundaries in main/ (135 flat entries, 170 deep imports, 66-file type cycle, no lint boundary/cycle rule); (2) local-services.ts 674-line god root; (3) DatabaseSync used directly in 79 files, no migration runner; (4) main imports renderer in 13 places, 56% of IPC routes chatless, 63 raw ipcMain.handle bypass the registry; (5) 16 tests for 651 files, untyped plugin .mjs unlinted.
- [x] SUPERSEDED: market gaps 1–5 → folded into the top-10 plan and codex-jobs/queue.tsv.
- [ ] Owner direction: legal docs, bookkeeping and taxes come as agentic plugins (not core). Music: just a folder to put files in, no generation.
- [ ] NEXT agent slot (owner, Dec 2): Docs redesign to look like Google Docs (clean single-row toolbar, page canvas, menus); plain portable docs, not every feature. Audit TipTap coverage vs Tovu's post editor (Tovu has: highlight/colors, font/size/line-height pickers, quote, code block, task list, embed, image by URL, YouTube, mention, character count; DIFM has extras Tovu lacks: page size/margins, page breaks, columns, header/footer regions, footnotes, table of contents, comments, find, zoom, format painter, emoji). Owner (Dec 2): add what Tovu has that we lack — font/size/line-height pickers, quote, code block, task list, highlight/colors visible, image by URL, YouTube, @mentions (skip Tovu's script embeds). Character count later as a plugin. Tovu itself doesn't need DIFM's Word features. Keep DOCX/PDF export clean.
- [x] PDF opening "broken": NOT a bug — the owner saw an old copy whose server had stopped (pdfs-page-2, Dec 2).
- [ ] QUEUED ai-stress unfixed bugs (DoItForMe-stress/development/ai-stress-2026-12-02.md "Ranked bugs"): #1 Codex ~59 s startup (find DIFM vs Jini launch cost; Jini request if Jini); #3 no chat save for live doc edits + no PDF/DOCX doc export from chat; #4 library.* hides unshared items outside files.* (recheck after files-page; Action Items hint leads there); #6 AI-built "My Week" page empty (wrong status value) + "binding result does not match" warning, AI can't verify pages it builds; #7 missing commands: activity.list (uiOnly), list all logins, rename Library files, open a specific deck; #9 image rename/edit only via Apply in image view; #10 approval friction: schedule double confirm (2nd raw JSON), no badge on memory Candidates, credential card expires ~2 min reported as HTTP 500; unexplained sidebar self-reorder (Studio above Files).
- [ ] QUEUED design-recreate leftovers: markup covers only first screen-height; rows don't shrink back; long diagonal arrows cross screens; real photos need an image key (owner: DeepInfra or OpenAI?).
- [ ] QUEUED tool-errors leftovers: final Codex reruns (to-dos, notes, plugins, secret); re-measure Codex plugin listing with plugin.list (was 453 calls). Jini requests already sent to tovu-6c.
- [ ] Jini invoke-failure trace for tovu-6c (development/jini-trace-invoke-failures-*.md) was never written by design-recreate; collect it when a Design agent next runs.
- [~] INTEGRATION branch integrate/1202 (worktree DoItForMe-mergestress): stress-1202 + icon/rail + design-recreate + ui-pass merged clean; tool-errors conflicts only in tasks/records.ts (direct vs approval To-dos, owner to decide). Push blocked by classifier until owner says "push".
- [x] Agent plugins "Using:" bar above the chat: DONE (0cde459). Leftovers in the Auto-plugins line above.
- [ ] QUEUED (owner, Dec 2): readable URLs. (a) `slug` column with a unique index on every routed entity (design boards, docs, sheets, decks, custom pages, views…): ALTER TABLE migration, backfill from title (dedupe -2, -3), routes use the slug, old id URLs redirect, the AI resolves slugs. (b) Drop the `#`: history routing in browser mode (SPA fallback) + a privileged custom protocol in Electron instead of file:// (loadFile can't do path routes); `difm://` deep links keep working. Example: localhost:5211/#/design/83f33040-… → /design/matcha-app.
- [x] PDFs page DONE (b088c54 on main; follow-ups 849f8bf gates green, push pending owner OK). Leftovers in the PDF follow-up lines above.
- [ ] Jini 0.7.5 upgrade (all @jini-ai/* together) once tovu-6c publishes stable; take ui-ux-design/slide-design 0.7.5.
- [ ] QUEUED (owner OK, Dec 2; one Opus agent once ≤2 agents run): AI evals from the 48 ai-stress cases (DoItForMe-stress/development/ai-stress-2026-12-02.md) + wrong-page, Files and Design cases. Scenarios as data (seed, page, dock/main, engines, prompt + follow-ups); outcome checks on app state + process checks (failed tools, secrets, approvals, time); LLM-judge rubrics for subjective results; --repeat for flakiness; `npm run evals -- [--page] [--engine] [--quick] [--repeat]` → development/evals/<date>.md with a diff vs last run; --quick ≈10 Claude cases after merges. AGENTS.md exception line (owner/coordinator-run only; never CI/Codex Cloud/automatic).
- [ ] QUEUED (owner OK, Dec 2; start as Opus agents after ui-pass lands): OSS adoption per DoItForMe-research/oss-audit-2026-12-02.md + oss-audit-codex-2026-12-02.md. Jini UI kit everywhere, auto-animate, signature_pad (PDF signing), dnd-kit task board + slide sorter, TanStack Table + Virtual (10 plain tables), react-day-picker, wavesurfer.js (recordings/meetings), FullCalendar (free MIT plugins only; Schedules + Tasks calendar view), pdf-lib → @cantoo/pdf-lib, full-screen media viewer (yet-another-react-lightbox or Jini lightbox), cronstrue + chrono-node, Motion. Pin exact versions, MIT/BSD/Apache only, registry commands for new actions.
- [ ] Cua NOT downloaded yet: live install + real computer-control test still open (owner must grant Accessibility + Screen Recording).
- [ ] Higgsfield sign-in test (needs owner): old servers stopped; start a fresh dev server when the owner is ready to sign in.
- [ ] QUEUED (owner, Dec 2; start after design-recreate lands): Figma-style Studio › Design, all via design.* registry commands, in order: (1) clickable prototypes (links between screens, transitions, Play mode); (2) components (shared header/tab bar, defined once, updates everywhere); (3) version history per screen/board with restore + comments pinned to screens; (4) Inspect/dev handoff (spacing, colors, fonts, CSS). Later: responsive variants. Skip hand vector editing (would mean integrating Penpot).
- [~] Calendar (owner, Dec 2): 2nd in codex-jobs/queue.tsv (brief calendar.md): FullCalendar MIT standard packages only, two-way Google sync, feature-sliced pilot. Starts at next free slot.
- [ ] TODO LATER: finish translations for the other 20 languages (see line below in log; branch codex/translations-22, packets in DoItForMe-research/translations-work/, Sonnet 5.5 Medium one agent per language).
- [ ] Antigravity schedules are text-only until Jini adds run-scoped MCP: send the request to the Tovu peer.
- [ ] Live checks not done yet: browser-use install, Cua native computer control, packaged desktop app.
- [ ] Chat: history panel cut off at the right edge; past-chats list; engine picker limited to Claude Code / Codex / agy.
- [ ] UI polish: one tabbed Library page, trim top-bar icons, FAB overlap, general visual pass to Tovu level.
- [ ] Top-100 / Hermes coverage tracker; top-20 gaps from the use-case research (inbox triage first).
- [ ] Plugins: per-user overlays re-applied on update, uninstall, ffmpeg tools, Tavily key.
- [ ] Real-tasks stress run (~30 real tasks, report in development/).
- [ ] Owner questions: "create the tag"? Work vs Tasks sections? AI-Dev-Shop in CLAUDE.md? Build the Hermes desktop app?
- [ ] Not now: observability like Tovu.
- [x] Stray dev servers 9536 (5190) and 38591 (5207) stopped by b9 with owner OK.

## LOG (older entries; many [~] items here are finished and merged)
## Running now
- [x] WAVE 3 PUSHED 47b3a32: wave3a + wave3b + trash + pdf-sign (+4 smoke-found fixes). Smoke OK on 25 routes. Leftovers: Trash.tsx strings not in t(); Custom pages keep own trash; harmless 400 on library trash close; schedule pin label shows raw id.
- [x] WAVE 3 final PUSHED 1776917: hermes-plugins-ts (image/video/security as registry cmds) + computer-use (Cua + UI-TARS stub). 328 routes, smoke OK, Español renders.
- [ ] On hold until Codex credits return Dec 8 (or Claude does them): translations-22, browser-use backend, action-modes follow-up, schedule/phone plugin check.
- [x] Codex back (owner). Merged codex/cloud-setup + aligned AGENTS.md rules (95288c8).
- [~] Codex local jobs (each pushes to main when green + hand-checked): i18n (i18n-full merge + t() new screens + wizard/catalog bugs), actmodes (browser-use 22 + action-modes 23), bgcheck (schedule/phone plugin use + pin label, trash 400, custom-pages trash). NEXT after i18n: translations-22 (GPT-6.1 Sol Medium).
- [x] bgcheck PUSHED ca11c80: schedules/phone use plugin tools via registry; paid/write wait for approval; AI CRUD on schedules; pin label, trash 400, custom pages → shared Trash. Gap: agy schedules text-only until Jini adds run-scoped MCP (Jini request for tovu peer).
- [x] i18n PUSHED 849ac9b: EN+ES full merge, new screens in t(), wizard "Set up later" fix, plugin catalog refresh. Hand-checked both languages.
- [x] actmodes PUSHED 6565e82: BrowserProvider (Chrome tab default; isolated browser + Cua optional downloads), Settings "How the AI can act", modes shown in Work Inbox/Activity. Live install + native control unverified.
- [x] Mac app: unsigned dmg at DoItForMe-release/apps/desktop/release/ (built from 6565e82; electronVersion pinned). Uses owner data folder; rebuild after translations.
- [ ] TODO LATER (owner, Dec 8): finish the 20 remaining translations. Work is saved on GitHub branch codex/translations-22 (fe4e054: 22-language picker, RTL, export/import workflow; about 23% done, Spanish complete). Packets for all 20 languages are ready in DoItForMe-research/translations-work/ with BRIEF.md and tr.py. Plan: Sonnet 5.5 Medium, one agent per language, then import, gates, push. Worktree copies deleted.
- [~] tools job (6.2 Sol High, restarted): 12 parity gaps, open chatless prefs (language etc.), codex no-text bug, mic row, sidebar dup check.
- [ ] Stray dev server PID 9536 on port 5190 (old keycards job): kill was blocked by the classifier; owner can stop it.
- [ ] Local main had 2 stray i18n commits; saved as backup/local-main-i18n-attempt and reset main to origin.
- [~] KEY CARDS in chat (MCP-UI secret card exists: credential_save / secrets.requestCredential): verify + polish for providers, plugins, MCP, custom; pasted-key redaction; FAB chat; AG-UI. Local job local/keycards, pushes when green.
- [ ] ACTION MODES follow-up (lazy-start/optional-install heavy runtimes; router plugin→browser tab→isolated browser→computer; distinct banners; Settings "How the AI can act"): cloud-jobs/23-action-modes.md, apply after computer-use + browser jobs land.
- [~] CLOUD job COMPUTER USE on Cua (MIT) behind ComputerUseProvider interface; UI-TARS stub; host-enforced safety. SUBMITTED 6b0f771c.
- [ ] Browser provider interface + browser-use (MIT) isolated backend: brief cloud-jobs/22-browser-use.md; submit after wave3a (browser-tab) lands.
- [x] OWNER: no Google Forms/Contacts/whiteboard/etc. Only Slides (done, merging in wave3b). Google Calendar plugin is enough.
- [ ] After wave3a: verify scheduled + phone runs can use ALL plugin tools (Calendar, Gmail, web, weather, HA) and the AI can create/edit schedules from chat; fill gaps.
- [~] CLOUD job Hermes plugins in TS (image-gen, video-gen, security-guidance agent plugins) SUBMITTED 6b0f71e8.
- [~] CLOUD MERGES: wave3a (tovu-port-p0, hermes-wave1, hermes-skills-byok, channels, phone-tasks, browser-tab) 6b0f6ef7; wave3b (office-slides, voice, meetings, ocr, home-assistant, onboarding-backup) 6b0f6f52. Then local browser hand-check + push.
- [x] PLAYGROUND tabs + chart sizing done (see jobs/pg-tabs.last.md).
- [~] CLOUD job PDF SIGNING (DocuSign-style fields, type-to-cursive/draw/upload signature, guided signing, signed copy + certificate page; AI never signs without approval) SUBMITTED 6b0f6d35.
- [x] Pushed docs/research/tovu-i18n-port-guide.md to main (04af900) for the translations job.
- [~] CLOUD job TRASH (unified, 30-day auto purge, restore, delete permanently with approval) SUBMITTED.
- [x] WAVE 2a PUSHED to main 0ceb095: command registry + tool/plugin search, Gmail plugin, holes-fix, AG-UI, key modal; all @jini-ai 0.7.4. Playground bug fix running (resumed).
- [x] Hermes SKILLS pushed to main 1f51a30: all 44 listed with compatibility reasons, 12 bundled, import from Skills page or chat, per-skill terminal/file grants; 8/8 end-to-end checks passed (5 Claude, 2 Codex, 1 agy).
- [~] CLOUD job 14 full i18n submitted.
- [ ] TRANSLATIONS into Tovu's 22 languages (GPT-6.1 Sol MEDIUM, owner) brief: cloud-jobs/15-translations-22.md; submit when cloud/i18n-full is pushed. tovu-6c answered (no script/glossary in Tovu; reuse @jini-ai/ui I18nProvider + createDictionaryTranslator; copy SettingsUi picker; RTL via dir + logical CSS; plugin descriptor i18n). Brief updated to do better: translate script + glossary + missing/stale/placeholder checks. Locale list: Tovu packages/contracts/src/admin-locales.ts.
- [x] Playground bug FIXED + pushed d3b7f9e (host waits for chart handlers; stale tabs show Reload; Retry).
- [x] UI: select chevron padding fixed + pushed.
- [x] UI AUDIT pushed 25f5623 (shared dialogs: sticky header/actions, scroll, focus trap/restore; long chat fits). Gaps: page management surface, live OAuth, Telegram delivery.
- [x] FAB pass 78ef9e4: FAB + Cmd/Ctrl+K, context-aware dock (sheet range, text selection, image, page), media commands, big Docs toolbar, comments, suggestions, exports.
- [x] WAVE 2b PUSHED 2dac909: Page Builder (Custom pages, templates, widgets, plugin pages), Office (Docs/Sheets, TipTap Simple Editor, Univer), embedded editors, FAB + docked chat on all pages except Chat (AG-UI + registry), media commands, big Docs toolbar. Gaps: native file controls, credential flows, individual TipTap/Univer controls as commands.
- [~] CLOUD jobs 8-13 SUBMITTED (DoItForMe env, High): phone-tasks 6b0f6212, OCR 6b0f62a2, voice 6b0f6318, meetings 6b0f637f, Home Assistant 6b0f63e5, onboarding+backup 6b0f6425. Total DIFM cloud jobs today: 15. Composer handed back to open-marketing-81.
- [x] Cloud branches pushed: holes-fix, hermes-wave1, tovu-port-p0, browser-tab, hermes-skills-byok, office-slides (+ registry, gmail earlier). channels pending.
- [~] CLOUD jobs (DoItForMe env, all High): 1 holes-fix (pushed cloud/holes-fix), 2 Hermes memory/recall/triggers v2 (6b0f560b), 3 Tovu port P0 parity/audit/redaction (6b0f5a33), 4 browser-tab control (6b0f5abd), 5 Hermes skill learning + BYOK fast lane (6b0f5b25). 6 Office Slides RUNNING (6b0f5cd4), 7 channels Slack/Discord/Signal/Email RUNNING (6b0f5d07). 8 phone-tasks NOT sent yet (page froze; composer handed to open-marketing-81 for ~10 min; resend after "done"). NOTE: ChatGPT composer drafts + macOS clipboard are shared with other sessions: re-check text + env chip before every Send. Earlier Tovu-Build cloud jobs DONE: cloud/command-registry (24 min), cloud/gmail-plugin; both go into wave 2.
- [ ] Hermes gaps not started: Slack/Discord/Signal/email channel plugins, full phone-initiated tasks with results back, always-on remote host.
- [x] OWNER: standing OK for all pushing + merging (saved to memory).
- [x] PAGE BUILDER steps 2-4 done (local/page-builder 0bed6a5, f7cb0c6, 14ceb6a): Collections + Budget template + upgrade review, canvas + chat editing, JSON transfer, isolated React plugin page, permission revocation, exact-payload receipts with Outcome unknown.
- [x] SIDEBAR CHAT per-page test done (codex/wave1 9b63b76): fixed page awareness, live tab/plugin updates, action-item confirm, note rename w/ draft protection, vault guidance; approvals cancel/confirm OK; conversation survives navigation. Still UI-only: Library search, placing Playground card, saving new View, rotating vault value (→ command registry).
- [x] AG-UI DONE abf8a04 (local/ag-ui): all 20 @jini-ai/* at 0.7.4, @ag-ui/core 1.0.4, Jini run client + fetch agent + approval relay, Tovu SSE marker, replay on reload; plugin Details modals fixed; browser check OK. Ready for wave 2.
- [~] KEY ICON + API KEY MODAL job (local/keys-modal, DoItForMe-keys): combined modal (AI providers + plugin credentials + custom key), vault-only, masked, test where declared. Guide: DoItForMe-research/tovu-api-key-modal.md (from tovu-6c).
- [x] EMBEDDED sheet + doc f975bc3: AI fills sheet (SUM 375, chart), writes doc sections, undo, DOCX/XLSX/PDF export, reload OK.
- [x] OFFICE dd32fb7 (local/page-builder): TipTap Simple Editor UI, Univer full UI, Office Docs/Sheets with tabs/search/recent/trash, Notes→Docs redirect, Library opens in Office.
- [~] CLOUD (DoItForMe env, created + published): job 1 holes-fix running (chatgpt.com/local/6b0f5572-3b68-83e8-a2ff-74a26409302b); job 2 Hermes wave running (6b0f560b-c344-83e8-aaff-515101ab3032). GitHub @codex and CLI still can't see new-style envs, so jobs go through the web composer.
- [x] PAGE BUILDER step 1 a8daacb (local/page-builder, 72 min, includes views-v1): Custom nav, Project Tracker template (install + AI tailor), sandboxed Status Board widget, composed page, pin + reload, template upgrade conflict, widget repair, full-plugin-page stub. Collection proposals await Records. Joins wave 2 merge.
- [x] OWNER RULE: Codex hand-checks in BROWSER MODE only, no Electron desktop launch (save memory). Saved to memory.
- [x] PAGE BUILDER plan: DoItForMe-research/page-builder-plan.md (136 lines; builds on Views v1 + command registry). Build after those land.
- [x] UI POLISH b50831b (codex/ui-polish, 28 min): shared card/spacing/type, quieter buttons, single sidebar, header = Assistant + Notifications, FAB removed, Notes Remix icon toolbar, i18n EN/ES. 22 before/after shots in DoItForMe-ui/development/ui-polish-2026-12-01/. Library/PDFs/Media/Documents still separate nav items (real-tasks job builds the tabbed Library).
- [ ] Top-100 / Hermes coverage tracker: one living table of which job covers which use case.
- [x] EXTRACT verified 89286f3 (weather live via Claude Code + Celsius edit OK). PUSHED to main 9b63b76 (incl. sidebar fixes).
- [x] OWNER OK: push main after the merge job.
- [x] REAL-TASKS done (codex/real-tasks a19ddc4): 29 tasks: 14 work, 14 partial, 1 broken (Studio page creation). Built the 4-tab Library. Top holes: turn stalls (#1), agy has no tools (#2), weak price/date verification, single-feed job watch, no cross-chat references, weekly review missing action items, charts not durable, no page proposals, MCP grants hidden after restart, slides as text. Jini requests sent to tovu-6c: queued in Tovu development/todos.md; J1-J4 built on Jini branches (feat-d1b, feat-difm-j2..j4), not merged; all ship in 0.7.5+ after the cuts. tovu-6c suggests bumping #1 (turn stalls) first; that is the owner's call.
- [x] WAVE 1 merged 1f7fe1f (codex/wave1): real-tasks Library + UI polish + Views + web-search + calendar + whatsapp; gates green; browser walkthrough OK (Library, Notes toolbar, 7 plugins, forecast→Celsius saved+pinned, DuckDuckGo 3 citations). Unverified: some nested controls, Calendar OAuth, messaging delivery. Awaiting owner OK to push to main.
- [ ] Owner wants as much as possible in the CLOUD, not on the Mac.
- [x] Fix job done: codex/integrate f46694d (attachments, web+NWS weather, editable A2UI, hybrid PDFs; hand-check development/handcheck-2026-12-01.md).
- [x] Browser mode done: codex/web 3e82749 (npm run dev = browser, npm run desktop = Electron).
- [x] Merge done + PUSHED: main = 66ef417 (fix job + browser mode). Owner: stop dev, `npm install`, `npm run dev` (browser) or `npm run desktop` (Electron).
- [x] Hermes capability parity map: DoItForMe-research/hermes-capability-parity.md (282 rows, priorities, first 10).
- [x] Cleanup: removed merged worktrees lane-a/b/c, pdf, secrets, tasks, cloud + stale agent worktree; deleted merged branches. Left: DoItForMe-integrate only; web worktree + codex/web + codex/integrate deleted.
- [x] Removed 6 more finished worktrees (calendar, websearch, whatsapp, views, ui, keys); branches kept. Owner added ~/Programming to Spotlight privacy.
- [~] Codex Cloud: DoItForMe added to Tovu Build; DIFM install block (npm ci + build) verified passing in cloud; start-skill section added; PUBLISHING (10:5x).
- [x] Merge pdf + lanes A, B, C into `codex/integrate` (a0b70e1); local `main` fast-forwarded to it 09:30. Owner: stop dev, `npm install`, `npm run dev`.
- [~] Browser mode (Codex, worktree DoItForMe-web, branch `codex/web`) started 09:30.
- [~] Fix attachments (paste/drop/paperclip images + PDFs), web access + NWS weather tool, A2UI cards/charts, live-edit surfaces. Same Codex fix job, then a hand-check in its own app copy (the window you saw).
- [x] Top-100 use cases research → /Users/la/Programming/DoItForMe-research/use-cases-top-100.md (13 work, 34 partial, 53 missing on main).

- [x] Debate done: DoItForMe-research/debate/CONSENSUS-REPORT.md (9/10 agreed). Verdict: one command registry for UI+chat, typed kinds, bound Views, bundled web MCP.
- [~] CLOUD job 1 RUNNING (11:4x, High): command registry → branch cloud/command-registry. chatgpt.com/local/6b0f2170-9548-83ea-946d-5dc874c44007
- [~] CLOUD job 2 RUNNING (11:5x, High): Gmail agent plugin → branch cloud/gmail-plugin. Timing both vs local to decide cloud vs Mac.
- [x] Sent follow-up to CLOUD job 1: AI plugin-catalog search (FTS5 + doc2query + bm25), plugin.search/describe/install(approval), all installed toolKeywords.
- [x] Tovu+Jini port list: DoItForMe-research/tovu-jini-port-list.md (45 rows: 16 P0, 20 P1, 9 P2). Jini requests J1-J4 accepted by tovu-6c: J1 folded into Jini codex/feat-d1; J2-J4 queued after the over-engineering cuts; next publish = 0.7.5 (version info will come from tovu-6c).
- [~] LOCAL Codex jobs (cloud UI too flaky to submit): Calendar plugin, Web-search plugin, WhatsApp channel plugin (+ generic message.send), Views v1. Worktrees DoItForMe-{calendar,websearch,whatsapp,views}, branches local/*.
- [x] Views v1 VERIFIED 432738c (local/views-v1): gates green; browser check :5182 forecast→Celsius same card, saved, pinned, reload OK, undo OK. Page-builder job merges it at the end.
- [x] Web search plugin cd81efe (local/web-search-plugin, 32 min): keyless DuckDuckGo + optional vault Brave; gates pass; live unverified.
- [x] Google Calendar plugin 12acbc1 (local/calendar-plugin, 32 min): list, free/busy, draft; create/update need approval; gates pass; needs OWNER Google sign-in hand-check.
- [x] WhatsApp channel plugin (local/whatsapp-plugin): see jobs/local-whatsapp.last.md
- [x] Page-builder plan v2 (4 layers: built-in components, plugin widgets, plugin page templates, plugin full pages; AI-composed fallback): DoItForMe-research/page-builder-plan.md (v1 kept as page-builder-plan-v1.md). 17–27 eng days after Views+registry.
- [x] Tovu search port guide: DoItForMe-research/tovu-search.md. Plan: swap substring tools.catalog for @jini-ai/registry tool-catalog-builder; bump ALL @jini-ai/* to 0.7.4 together; node:sqlite needs memory or local FTS5 factory; component routes not mounted (search_components 404). Feed into the command-registry Codex job.
- [ ] Hermes messaging: platforms are gateways (talk TO the agent); Hermes deliberately has NO agent-callable send_message (Discord is the exception). Port idea: Channel plugins (WhatsApp next) + DIFM `message.send` command behind approval.
- [~] Codex Cloud setup files (Claude subagent, branch `codex-cloud-setup`, not pushed): setup script, AGENTS.md, e2e smoke, development/codex-cloud.md for the "Tovu Build" env.

## Chat fixes from owner screenshot (09:28)
- [ ] Right-hand chat history panel is cut off at the window edge (New chat button, titles clipped).
- [ ] Chats saved? Owner sees no list of past chats. Verify chats.db persistence + history list shows all chats, newest first, with search.
- [ ] OpenCode defaults to "Beam Free" (an OpenCode Zen free model). Default to a model from the owner's own providers; show provider names; never silently pick a free/unknown model.
- [ ] Engine picker: only engines the owner uses: Claude Code, Codex, OpenCode, Gemini (Antigravity `agy`). Hide Aider etc. Check Gemini via agy works as an engine.
- [ ] OpenCode reply slow ("Still working… 32 s") — investigate.

## Next (queued, in order)
- [ ] Merge fix job + browser mode into main.
- [ ] Real-tasks stress run (Codex): ~30 real tasks in a VISIBLE Chrome window + a few in desktop; report `development/real-tasks-2026-12-01.md` (brief: scratchpad/day2/tasks.md).
- [ ] Codex Cloud: push `codex/integrate` (branch, not main) and run the written-but-never-run tests (PDF stress, cron stress, unit). Needs owner to add `AINSEP/DoItForMe` to the "Tovu Build" environment.

## UI cleanup (owner: "the UI looks awful")
- [x] Tovu i18n + icons notes → /Users/la/Programming/DoItForMe-research/tovu-i18n-icons.md
- [x] Icons + i18n plan: DoItForMe-research/difm-icons-i18n-plan.md (from Tovu source; screenshots failed, admin rendered blank headless). Site stop requested from tovu-ad. Apply after extract job.
- [ ] Codex visual check of Tovu (fake-test-site only) + DIFM side by side → icon-first + i18n plan; then apply in DIFM (after fix + browser-mode merge to avoid conflicts).
- [ ] Nav: one "Library" link → tabbed page (All · Images · Videos · Documents); remove the Library group (Media/Documents/Sheets) and separate PDFs item; decide where Notes/Action Items/Schedules/Memory/Sheets live.
- [ ] Top bar: too many icons; trim to essentials.
- [ ] Notes editor: toolbar is a row of plain boxed text buttons; make it a real TipTap toolbar (icons, grouped, compact), cleaner form layout.
- [ ] Floating ✦ button overlaps content; review FAB placement.
- [ ] General visual pass (spacing, buttons, dialogs) to Tovu's level.

## Owner questions still open
- [ ] "Create the tag" — what did it mean?
- [ ] Work and Tasks: separate nav sections or one with an inbox?
- [ ] Wire AI-Dev-Shop into CLAUDE.md?
- [ ] Build the Hermes desktop app locally (`hermes desktop`, Intel Mac)?

## Backlog
- [ ] Observability + error handling like Tovu (@jini-ai/diagnostics observability sinks, crash/error reporting, incident view, diagnostics export, optional telemetry). Owner: not now. Audit log + redaction already coming via the cloud tovu-port-p0 job.
- [ ] Generic tool set: chat can do anything a human can in the app (sheets, PDFs, uploads, library, every page). Design comes from the debate.
- [ ] Top-20 gaps from the use-cases research (inbox triage is #1).
- [ ] Plugin layers: per-user overlays, re-apply on update, conflict flags.
- [ ] Plugin uninstall, GitHub card, ffmpeg tools, Tavily key.
- [ ] Codex/OpenCode word-by-word streaming (needs Jini).
- [ ] i18n (copy Tovu's approach).
- [ ] Send Jini requests from the overnight modules + `@jini-ai/pdf` handoff to tovu-ad.
- [ ] AINSEP in Chrome: own private repo (paused).
- [ ] LOW PRIORITY, look at later (owner, Dec 4): password manager for logins the AI creates. Question: keep passwords in a separate open-source KeePass (.kdbx) file per app (kdbxweb; opens in KeePassXC on Mac / KeePassDX on Android) vs. the current Jini SQLite vault that holds API keys? Is a SQLite leak a realistic worry? Today the vault key file sits next to the DB in userData. Bitwarden is an optional add-on. Draft spec: development/jini-site-login-vault-spec.md. Undecided: approval cards only for spend/post/send/delete (OM's Dec 4 rule) vs. also account changes.
- [ ] TONIGHT, overnight (owner, Dec 5; reminder 8 PM): Codex Cloud refactor of the codebase on a separate branch/copy, not main: feature-sliced, self-contained features, good practices, low cyclomatic and cognitive complexity, tested.
- [ ] Dec 5, 8 PM: check Jini for the software-engineering agentic plugin (use it for the refactor if it exists).
- [x] Decided (owner, Dec 5): account changes keep an approval card.


- [ ] FFmpeg split (owner, 2026-12-06): video editing and image touch-up move to Sanaa Studio, so remove the "FFmpeg Transcode" agent plugin from DIFM. Keep the Library video thumbnails (`packages/library/src/adapters/ffmpeg.ts`). Do it on codex/refactor after Wave 2. Brief: `development/codex-jobs/refactor-ffmpeg-out.md` (on codex/refactor).
- [x] Overnight Dec 6→7 done: codex/refactor at ccf6c7b4, summary in development/overnight-2026-12-07.md. (owner: "work autonomously, keep having Codex do the work"): batch 3 (admin + memory view, views-design) → merge main into codex/refactor → Wave 3 (storage, Jini UI) + FFmpeg removal in parallel. No Wave 4 (needs the Jini upgrade OK), no merge to main, no main push.
- [ ] Jini 0.7.8 is on npm (Tovu, night of Dec 6→7). Upgrading needs the owner's OK, and it unblocks Wave 4. Notes: if DIFM builds its own MCP tool set, pass the runManagement/agentList options to keep start_run, get_run, cancel_run, list_agents; canvas, file-processor, theming, theme-*, voice are not published yet.
- [ ] Morning Dec 7 (owner asked for this): an Opus subagent sweeps Codex's refactor changes for bugs (diff bc7baabc..codex/refactor, slice by slice).

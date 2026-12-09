# Owner request audit, first pass (Sonnet, 2026-12-08)

This is a first pass by 4 Sonnet checkers over the owner's 678 typed messages, Nov 30 to Dec 8. Their 'L<n>' references point at a local extract that isn't in git. The verdicts are UNVERIFIED: one 'LOST' item (the in-page top bar) was already wrong, because PageBar exists in apps/desktop/src/renderer/shared/ShellChrome.tsx.

## Audit of owner requests, batch om-1 (2026-11-30 to 2026-12-01)

Evidence refs: R = origin/codex/refactor. "todos L" = line in todos.md. Messages that were only teammate notifications, interruptions, Chrome-extension venting or status questions were skipped (Chrome bug reports are listed once).

| date | request | asked N times | status | evidence |
|---|---|---|---|---|
| 12-01 | Stop codex/AI from running tests overnight (hard rule), and check jobs every 20-30 min | 3 | PARTIAL | Rule lives in AGENTS.md (Codex Cloud: no test suites), but the later owner decision changed it (demo tests may run); the 30-min monitoring habit has no todo or code |
| 11-30 | Add an "Apply to Jobs" agent plugin with its own SQLite table | 2 | DONE | R:plugins/agent/apply-to-jobs |
| 12-01 | Keep a visible task list for the session so nothing is forgotten | 1 | DONE | todos.md exists (354 lines) |
| 12-01 | Plugin updates from a central repo must not overwrite the owner's edits or notes; per-user overlays | 1 | PARTIAL | Notes exist (R:contracts/plugins.ts pluginNotes, command plugin.saveNotes); overlays/re-apply on update still open: todos L212, L339 |
| 12-01 | i18n like Tovu; fewer words, icons + tooltips | 2 | PARTIAL | i18n catalogs on R (dialog-i18n.ts); 20 of 22 languages unfinished: todos L206, L233 (codex/translations-22) |
| 12-01 | Hermes architecture analysis and compare Tovu/Jini vs Hermes | 1 | DONE | development/hermes-skills-2026-12-01/architecture-diagram.png; todos L290 (use-case research done) |
| 12-01 | Top-100 Hermes use-case research, then a coverage tracker | 3 | PARTIAL | Research doc done (todos L290); the coverage tracker is open: todos L211, L274 |
| 12-01 | Engine picker shows only the owner's AIs (Claude, Codex, Gemini via agy); do not pick a free unknown model | 3 | DONE | R:AGENTS.md:28 (Claude Code, Codex, agy only); commit 7678c610; OpenCode part is OBSOLETE (later banned) |
| 12-01 | Chat history list; right panel history cut off | 2 | PARTIAL | History exists (R:AssistantHeader.tsx 'difm-chat-history', commit 7678c610); todos L308-309 still open (cut-off, verify persistence) |
| 11-30 | app.db plus chats.db; cron job to prune old chats | 2 | DONE | R:apps/desktop/src/main/chat-database.ts; chatRetentionInput in R:contracts/schedules.ts |
| 11-30 | Add-ons / plugins / skills / agentic plugins structure | 2 | DONE | R:plugins/agent/* (many), R:contracts/skill-import.ts |
| 11-30 | Copy Tovu shell into a desktop app; private GitHub repo; README says not ready for release | 2 | DONE | commit 01d001da; R:README.md warning banner |
| 11-30 | Download AI Dev Shop into the folder | 1 | PARTIAL | Commit 01d001da mentions it; no copy found under ~/Programming; todos L332 "wire into CLAUDE.md?" open question |
| 11-30 | Turn off "always use codebase-memory MCP"; delete its caches | 1 | OBSOLETE | One-off cleanup, no repo trace (config-side); later owner re-allowed the MCP tools |
| 12-01 | Codex to run Hermes research and extract modules for Jini | 3 | DONE | Hermes wave commits b4908e11, a963f032; R:plugins/agent/hermes-skills |
| 12-01 | Keep "Do It For Me" as a phrase with spaces | 1 | DONE | Commits 43bf897e, fdc22944; R:README.md title |
| 12-01 | Full-screen ChatGPT-style chat page plus sidebar assistant; playground for visualisation | 2 | DONE | commit 36ce3748; R:renderer/composition/playground.tsx |
| 12-01 | Remove top tab strip; no FAB on chat page; move nav up | 1 | DONE | Commits 5d001c78, d1aface8 (top bar moved into page column; FAB kept off chat page) |
| 12-01 | AINSEP in Chrome is a separate plugin/extension, not a DIFM page | 2 | DONE | R:apps/chrome-extension, R:plugins/agent/ainsep; todos L344 (own repo paused) |
| 12-01 | Codex writes a research doc of open-source Chrome-control plugins (not build) | 1 | DONE | todos L290 area; research docs in DoItForMe-research |
| 12-01 | Encrypted key store (no OS keychain) with fake-key test through chat UI | 2 | DONE | commits d0cf032f, 4a756c28 (Secrets Vault); AGENTS.md rule |
| 12-01 | Library: media + documents, one nav "Library" link with tabbed page | 3 | DONE | commits 65e510a5, 80abb73a; R:App.tsx libraryRouteAliases; todos L323 (older open copy) |
| 12-01 | PDF handling: one major open-source lib, a jini-ai/pdf module, EmbedPDF | 3 | PARTIAL | R uses pdfjs-dist + pdf-lib; no EmbedPDF found; no @jini-ai/pdf use; PDF follow-ups todos L176, L179 |
| 12-01 | Higgsfield plugin | 1 | DONE | R:plugins/agent/higgsfield; sign-in test open todos L203 |
| 12-01 | Spreadsheet/CSV analysis | 1 | DONE | commits f975bc3a, 3081568a, 35c43104 |
| 12-01 | Cron / scheduled tasks stress-tested | 2 | DONE | commit ca18467d (durable scheduler, cron stress) |
| 12-01 | Documents into action items; note-taking | 1 | DONE | R:plugins/agent/action-items; commit 15203968 (Notes/Office) |
| 12-01 | Messaging apps Hermes has (channels) | 2 | PARTIAL | R:plugins/agent/{slack,discord,signal,telegram,whatsapp,email}; todos L261 says Slack/Discord/Signal/email not started (stale vs tree), L304 design note |
| 12-01 | Chat must accept pasted screenshot and PDF upload ("attachment unavailable") | 2 | DONE | R:main/chat-ipc.ts prepareChatAttachments; contracts/chat-files.ts |
| 12-01 | Dynamic generative UI so AI can visualise anything and edit live; reusable widgets; page-builder plugin | 4 | DONE | R:plugins/agent/page-builder; commit 232d0434; 4-layers wording in 939ee60f (five-layer workspace) |
| 12-01 | Weather (NWS) must be an agent plugin, not embedded; extract all such into plugins | 2 | DONE | R:plugins/agent/weather; AGENTS.md vendor-code rule |
| 12-01 | Generic tool set: AI can do everything a human can in the chat (all modules, spreadsheets, PDFs) | 3 | DONE | AGENTS.md iron rule; development/ai-tool-coverage.md; commit 45639b7a; open leftovers todos L220, L337 |
| 12-01 | Tool search (HyDE) for plugins like Tovu | 2 | DONE | R:main/commands/mcp.ts plugin.search; aliases plugin.searchLocal |
| 12-01 | Use AG-UI protocol for chat with an adapter | 4 | DONE | R:contracts/chat-ag-ui.ts; development/ag-ui-2026-12-01.md |
| 12-01 | Tiptap notes / word processor | 1 | DONE | R:packages/editor (tiptap 3.35); Docs todo L189 open for redesign |
| 12-01 | Codex opens every modal, clicks, fills fields, navigates (hand-check) | 2 | DONE | AGENTS.md hand-check rule; commit 1b3b994f, a297c0fd (journeys) |
| 12-01 | Office nav with Docs, Spreadsheets, multiple, AI-controlled | 1 | DONE | R:App.tsx legacyOfficeRoute, workspacePanels; commits cbe8d958, 15203968 |
| 12-01 | npm run dev for browser, npm run desktop for Electron | 2 | DONE | R:package.json:10-11 |
| 12-01 | Task manager: Work nav, Tasks nav, task database, cover letters (jobs demo) | 3 | DONE | R:plugins/agent/apply-to-jobs; commit fe76f515 (Tasks and Schedules); todos L214 asks whether Work vs Tasks sections (undecided) |
| 12-01 | Codex Cloud environment for DIFM; do it now | 3 | DONE | AGENTS.md Codex Cloud section; scripts/codex-cloud-setup.sh |
| 12-01 | Debate (Opus, Sonnet, Codex, agy) for a generic module pool | 2 | DONE | todos L337 says design came from the debate; development/refactor-plan-2026-12-05.md |
| 12-01 | Merge to main and test (not leave overnight work unmerged) | 2 | DONE | main/refactor merge history (cf215692, b4908e11) |
| 12-01 | Hermes plugin adapter question | 1 | DONE | R:plugins/agent/hermes-skills, skill-sources |
| 12-01 | Codex stress-tests plugins, MCP, MCP UI, DB; fixes gaps | 3 | DONE | commits a66592c0, 9eecc266; development/ai-stress-2026-12-02.md |
| 12-01 | Post Chrome extension bug reports to Anthropic and Google trackers; save the link in memory | 4 | DONE | Memory file claude-in-chrome-spinner-fix.md lists the issue links; reports saved under ~/.claude/chrome |
| 12-01 | Use ChatGPT-in-Chrome extension for browsing | 1 | DONE | Later browse order decided (todos L18; memory ainsep-in-chrome-only); owner decision |
| 12-01 | Cut Codebase indexing job and stop it | 2 | DONE | One-off process kill, nothing to build |
| 12-01 | Hermes desktop app / start Hermes with a Gemini key | 1 | TRACKED-OPEN | todos L333 (build Hermes locally?) |
| 12-01 | Ask Tovu about plugin ready-made pages and ag-ui conflict | 1 | DONE | Same as AG-UI / page-builder rows |
| 12-01 | Visual Codex check of Tovu to carry icon-first design | 1 | TRACKED-OPEN | todos L322 |
| 12-01 | "Create the tag" (unknown meaning) | 1 | TRACKED-OPEN | todos L214, L330, never answered |
| 12-01 | Cloud tasks should be used as much as possible, not the Mac | 2 | DONE | todos L279; memory codex-cloud rules |
| 12-01 | Debate of 100 tasks overnight: modules extractable to Jini later | 2 | DONE | development/jini-requests-*.md |
| 12-01 | Dashboard / UI looks awful; Codex fixes | 2 | TRACKED-OPEN | todos L210, L327, L112 |

## Counts

Rows: 51. DONE 37, PARTIAL 7, TRACKED-OPEN 4, OBSOLETE 1 (OpenCode inside the engine row; codebase-memory row), LOST 0 clear.

## Possibly lost (weak evidence, no dedicated todo)

- Every-30-minute job monitoring (12-01): no todo or tooling found.
- AI Dev Shop download (11-30): no folder copy found; only a commit mention and an open question (todos L332).
- EmbedPDF check and a reusable `@jini-ai/pdf` module (12-01): neither found; PDF follow-ups exist in todos but not this one.

## Audit 2: owner requests, 2026-12-02 00:05 to 2026-12-03 23:36 (UTC)

Code checks were made against origin/codex/refactor (newest code) unless noted. Line numbers "L<n>" refer to rows of om-2.tsv. "todos:<n>" is a line of todos.md (main checkout).
Findings that matter most: no clearly LOST item; the items that look closest to lost are listed first.

## LOST and PARTIAL first

| date | request | asked N times | status | evidence |
|---|---|---|---|---|
| 12-02 | Default Codex model should be GPT-6.2 Sol at High effort (after price compare) | 3 (L45-47) | PARTIAL | Picker lists gpt-6.2-sol first (features/chat/src/adapters/desktop-agent-inventory.ts:48); no code pins the default to 6.2 Sol High, it resolves from the engine probe. No todo. Worth a one-line confirm. |
| 12-02 | Learned memory/skills should apply without waiting for approval, with a way to review/fix; "put on a todo" | 1 (L91) | PARTIAL | Folded into the self-learning-loop todo (todos:161, "apply AUTOMATICALLY ... review UX TBD"); f5a38a7e makes proposed memories apply to every chat. Loop itself unbuilt. |
| 12-02 | Translations into all of Tovu's languages (Codex 6.1 Sol Medium, later Sonnet 5.5 Medium), then deferred to todos | 4 (L10, 48, 51, 53) | PARTIAL / TRACKED-OPEN | Only en + es exist (renderer/i18n/locales.ts:4). 22-language work only on origin/codex/translations-22; todos:206, todos:233. |
| 12-02 | Computer use via Cua behind a swappable interface; actually downloaded/working | 3 (L21, 91, 109, 114) | PARTIAL | ComputerUseProvider + wiring exist (contracts/computer-use.ts, main/computer-use/wiring.ts); live install and real control test not done (todos:202, todos:208). |
| 12-03 | Higgsfield sign-in / plugin test | 1 (L87) | TRACKED-OPEN | plugins/agent/higgsfield exists; sign-in test needs owner (todos:203). |
| 12-03 | AI signs/places signature on PDFs end to end; tabs side panel; AI drives every signing control | 4 (L148-162) | PARTIAL | pdf.add_field, update_field, set_signer, start/finish_signing, apply_saved_signature (features/documents/src/tools/pdf/signing-commands.ts:146), share exist. Missing per todos:176/179/182: page_image, rotate/reorder, OCR find, signing UI redesign. |
| 12-02 | Observability and error handling like Tovu ("not now") | 1 (L11) | OBSOLETE then re-requested | Owner said not now (todos:215); owner re-asked 12-06 as R1d: brief only (ae8f2edb), todos:141 open. |
| 12-03 | Tibo X account watch, notify phone (text/WhatsApp) once per new post | 1 (L187) | PARTIAL | Watch feeds built (contracts/watches.ts, development/watch-feeds-2026-12-03); handle and phone delivery not verified (todos:170, takeover-audit item 14). |
| 12-03 | Inbox triage plus Outlook and IMAP | 1 (L148) | PARTIAL | Gmail inbox-triage skill and email plugin exist; Outlook needs owner app registration (todos:172 decision 8). Triage branches only local or under old/ (todos:135). |
| 12-03 | Check what Tovu/Open Marketing get the iron rule | 1 (L164) | PARTIAL | Rule in AGENTS.md (3204da87); Tovu docs mention it. Whether Open Marketing was told is unverifiable here. |
| 12-02 | Docs UI like Google Docs, match full TipTap option set | 1 (L148) | TRACKED-OPEN | todos:189; only 78ef9e4 (bigger toolbar) shipped. |
| 12-02 | Legal docs, bookkeeping, taxes as agentic plugins; music = folder only | 1 (L148) | TRACKED-OPEN | todos:188; no such plugin in plugins/agent. |
| 12-03 | Readable slug column + unique constraint, no `#` in URLs | 1 here (L128); owner asked again 12-08 | TRACKED-OPEN | Branch codex/readable-slugs (c0389892) not an ancestor of refactor; todos:197, todos:32. |
| 12-03 | Do the OSS-audit downloads (adopt libraries) | 2 (L103, 109) | TRACKED-OPEN | Audit reports exist; adoption queued todos:201. |
| 12-03 | Figma-style Design (prototypes, etc.), Figma work to the peer | 2 (L69-71, 108) | PARTIAL | design.* canvas built and merged; follow-ons queued todos:204. |
| 12-03 | Modals should not block AI; AI control of every modal | 2 (L171, 178) | PARTIAL | Viewer tabs done (renderer/shell/workspace-viewers.tsx); remaining modal/command audit todos:184. |
| 12-02 | Self-learning loop like Hermes | 1 (L14 context, L91) | TRACKED-OPEN | todos:161. |
| 12-02 | Move the sortable-sidebar piece into Jini UI (asked Tovu) | 2 (L78-83) | PARTIAL | Built as packages/sortable-nav in DIFM; Jini request note exists (development/jini-requests-sortable-nav.md). Owner OK'd using a DnD library; it uses native pointer events instead, which is fine. |
| 12-03 | Top-10 market items built via Codex plan then approve then build | 3 (L153, 171, 179) | PARTIAL | todos:185 still [~]; Folders, Calendar, PDFs, inbox shipped. |

## DONE

| date | request | asked N times | status | evidence |
|---|---|---|---|---|
| 12-03 | Dashboard above Chat with severity levels, critical shown | 1 here (again 12-04) | DONE (todos stale) | Merge 2b0314c8, a6125f9f; contracts/dashboard.ts; main/composition/bridges/admin-dashboard.ts. todos:112 still says open, should be ticked. |
| 12-02 | FAB and docked chat on every page except main chat | 2 (L2, L4) | DONE | FAB pass 78ef9e4; todos:256, todos:257. |
| 12-02 | UI check, fix awful modals | 1 | DONE | UI audit 25f5623 (todos:255). |
| 12-02 | Dropdown arrow right padding | 1 | DONE | todos:254. |
| 12-02 | Hermes skills working in DIFM, no Hermes engine; Hermes plugins in TS | 3 (L7-9, 14) | DONE | Skills 1f51a30 (todos:250), plugins/agent/hermes-skills, hermes-plugins-ts merge (todos:225). |
| 12-02 | Playground tabs (New/Saved), charts grow | 1 | DONE | todos:245. |
| 12-02 | Only Slides plus Google Calendar plugin; agent can drive calendar | 2 (L14-15) | DONE | todos:241; plugins/agent/google-calendar, difm-calendar; FullCalendar (apps/desktop/package.json). |
| 12-02 | API key cards in chat | 1 | DONE | todos:237, todos:265; credential card commit. |
| 12-02 | Write down Claude in Chrome connect bug for other agents | 2 (L25-27) | DONE | Agent memory notes plus AINSEP-first order (development/ainsep-first-2026-12-03.md, e64a66bc). |
| 12-02 | No stray task file at repo parent; put tasks in repo todos.md | 2 (L53-54) | DONE | Parent-level tasks file absent; todos.md in repo. |
| 12-02 | Job Applications and Meeting Decisions out of Tasks into custom nav | 2 (L65, 74) | DONE | development/navorder-2026-12-02.md on refactor; plugins/agent/apply-to-jobs. |
| 12-02 | Drag-and-drop reorder sidebar, remembered; make reusable | 3 (L65, 77-79) | DONE | d84af07, packages/sortable-nav, sidebar.move/reset commands. |
| 12-02 | Black and white text, light mode, drop brown-black | 1 | DONE | ec95a817 white/black/purple system. |
| 12-02 | Design canvas / studio nav, AI-drawable canvas | 2 (L68-71, 87) | DONE | design.* commands, 8c6a2c9, 0c1fdb5, 8412adf. |
| 12-02 | Stop tool-group splitting a sentence / mid-sentence breaks | 2 (L105, 144 context) | DONE | 144f609 chat-split, a0006fc para-break. |
| 12-03 | Auto-load agentic plugins by request, "Using" bar, UI/UX plugins | 4 (L104, 105, 125, 137) | DONE | auto-plugins 0cde4594, 89ccd8d2, c522f72c; todos:196. |
| 12-03 | Reusable "playbook" for new agentic apps | 1 | DONE | Tovu docs/ai-app-template.md; plugins/agent/difm-playbook. |
| 12-03 | Wrong-page navigation stress cases plus a how-this-app-works plugin | 1 | DONE | difm-playbook skill; wrong-page evals (development/ai-evals-2026-12-02.md). |
| 12-03 | Folders, thin 500+ row list, one Viewer tab | 3 (L106, 184, 185) | DONE | features/files, workspace-viewers.tsx, f8d39626; todos:171 stale [~]. |
| 12-03 | PDFs page first under Office; PDF not a modal | 2 | DONE | b088c54; PDFs page (todos:198). |
| 12-03 | reveal.js HTML slides, PDF export | 3 (L96-99) | DONE | HTML layout on refactor (features/documents/src/adapters/slides/render.ts, deck.capture; development/html-slides-refresh-2026-12-05.md). |
| 12-03 | Task-list app icon | 1 | DONE | 7e8598a3; apps/desktop/build/icon.svg. |
| 12-03 | Clicking blank area of thin rail expands it | 1 | DONE | 7e8598a3. |
| 12-03 | Toggle instead of "enabled/disabled" words; left padding; icons over words | 2 (L130 plus memory) | DONE | c522f72c "plugin toggles". |
| 12-03 | Repeatable AI evals / stress tests after big batches; complex requests | 5 (L123, 124, 129, 135) | DONE | ai-evals a42bfa9, d0b7f2c; evals/scenarios; AGENTS.md. |
| 12-03 | Iron rule: AI can do anything a user can; gap audit by Codex 6.2 Sol High | 2 (L163-164) | DONE | 3204da87 (AGENTS.md), tools job 37ee652, ai-tool-coverage.md. |
| 12-03 | Full open-source calendar, Google sync | 3 (L108-109, 173-174) | DONE | FullCalendar packages, features/calendar. Real Google create/edit still unverified (takeover audit 37). |
| 12-03 | Repo cleanup: delete merged copies, stray servers, old logs | 4 (L110, 140-143, 204) | DONE | takeover audit item 39; todos:216. |
| 12-03 | Always add to-dos to todos.md without asking | 1 | DONE | Followed; saved as a rule. |
| 12-03 | Architecture review (modular, feature-sliced, DI) | 1 | DONE | arch-review report; refactor branch with features/ slices and guards. |

## OBSOLETE

| date | request | asked N times | status | evidence |
|---|---|---|---|---|
| 12-02 | Is OpenCode the engine / best for computer control? Compare options | 3 (L17-20) | OBSOLETE | OpenCode later banned (AGENTS.md "Never use OpenCode"); Cua chosen instead. |
| 12-02 | Engine picker incl. OpenCode | (todos only) | OBSOLETE | Same ban. |

## Skipped as chatter or one-off operations
Closing idle ChatGPT windows, killing idle agents, load/memory questions, delete-stray-process requests, peer handoff/shutdown instructions, "who is running tests" questions, pasted teammate messages (L28-41, 72-73, 81-95 and similar). The L140 stray-server stop is recorded as done (todos:216).

## Counts
Distinct items: 51. DONE 30, PARTIAL 13 (incl. observability, re-requested later and tracked), TRACKED-OPEN 6, OBSOLETE 2, LOST 0.

## Audit of owner requests, batch om-3 (Dec 4 2026, 00:00 to 23:46 UTC)

"refactor" = origin/codex/refactor (d27f3d41). All cited shas were checked as ancestors of it. Many todos.md lines are stale (see notes at the bottom).

| date | request | asked N times | status | evidence |
|---|---|---|---|---|
| 12-04 | Self-solving, anti-cheat test loop so the owner need not watch every step (builder is not the checker) | 2 | TRACKED-OPEN | todos.md:118 ("waiting for owner approval") |
| 12-04 | Dev watcher: live reload on `npm run dev`/desktop, plus main-process restart | 2 | TRACKED-OPEN | todos.md:116; `hmr: false` still at web-host/vite-renderer.ts:33 on refactor |
| 12-04 | Gate guard so icon buttons without tooltips and dialogs without an X cannot ship again (so this "doesn't happen again") | 2 | TRACKED-OPEN / PARTIAL | todos.md:117 open; the fixes exist (3c8745b4 tooltips, 88094262 X on modals); development/ui-guards-report-2026-12-08.md shows 1 icon finding left |
| 12-04 | Run the AI tests on the real desktop app, with the AI driving the app and browser; expose tool gaps; test every section, complex multi-page workflows, form fills, and put the gaps in the how-<app>-works plugin | 5 | PARTIAL | todos.md:35 (headed Codex demo run: 3 of 30 pass, 25 fail); development/evals/2026-12-08-demo-core.md; todos.md:115 stress run paused |
| 12-04 | Codex must not start a new run per message (slow, about 50 s); fix before the stress test | 5 | PARTIAL | chat-speed merged (08fdabc3, ancestor of refactor): resume is correct, but todos.md:191 and the chat-speed-check report show Codex startup is still about 50 s. todos.md:114 is stale |
| 12-04 | AI must see the current page and the open resume/PDF and act on it | 2 | PARTIAL | 42ddea37 (page-context merged), 0992371b; todos.md:113 still `[~]`; PDF AI-drive follow-ups todos.md:179 open |
| 12-04 | Desktop chat looked frozen, and the whole desktop app was frozen | 1 | PARTIAL | No specific todo. Related: Codex empty-reply bug fixed (todos.md:138). Root cause not confirmed |
| 12-04 | AI Agents nav link under Chat, with built-in personas and ready-made skills (have Codex map it out and give thoughts) | 2 | PARTIAL | Design doc only: f7079342 / de5ac17b "Document AI Agents design". No build todo found with grep |
| 12-04 | Notifications module: OS notifications from the app, Mac notifications and iMessage as subpaths/plugins; SMS question; Telegram not now | 3 | PARTIAL | notification-native bridge on refactor (main/composition/bridges/notification-native.ts); no iMessage plugin (only a Hermes skill catalog entry); a note in the how-DIFM-works plugin not found (no how-* plugin on refactor) |
| 12-04 | Dashboard: "Mark done" button on tasks (gap handed to Codex: needs a typed renderer command) | 1 | LOST | ui-agent said it left it out (row 102); grep for markDone / task.complete / "Mark done" on refactor finds nothing in the renderer pages; not in todos.md |
| 12-04 | Tell Tovu to put the OM Jini-styles lesson into the AI template | 1 | PARTIAL | DIFM adopted it (81f580c9); the Tovu-side action is unverifiable here (memory note ai-template-playbook exists) |
| 12-04 | Mock test: reminder to check Tibo's tweets | 1 | OBSOLETE | Cancelled by the owner 08:31 ("don't do the mock test"); the underlying use case is still open at todos.md:170, with watch-feeds merged (fd7f1f99) |
| 12-04 | Marketing logo (chart with up-arrow), later the "M + arrow + star" variant (R5-B) | 3 | DONE (OM app) | Belongs to the Open-Marketing app, not DIFM (todos.md:129). The options folder on the Desktop is gone, as asked. Whether the R5-B files were saved is not verified |
| 12-04 | Inline MCP-UI approval card in chat instead of a modal or dead link | 2 | DONE | 97acc196, 82604360 (inline approval card, hand-checked). todos.md:135 notes branch codex/approval-inline was merged but never pushed |
| 12-04 | Dashboard above Chat with latest notifications, urgent summary, severity | 4 | DONE | 07121e80, 2b0314c8, a6125f9f, 9b968750 (monitor icon). todos.md:112, :133 and :172 are stale and still list it open |
| 12-04 | Chat nav icon as a chat bubble, not the 4-block icon | 1 | DONE | 3c8745b4 "chat-bubble nav icon" |
| 12-04 | Tooltips on icons; X on every modal and bottom sheet; use the Jini UI/UX plugin | 3 | DONE | 3c8745b4, 88094262, 316ab0fd |
| 12-04 | New UI: new fonts (Inter vs Geist, both selectable), sharper cards and icons, one themes.css | 3 | DONE | e7632b6b, ee8e25e8; font choice persisted in cfc15a25 (todos.md:128 still open and may be stale) |
| 12-04 | Light/dark toggle in the nav with the other options | 1 | DONE | 67c1b2a9 (settings gear with scheme, font, language) |
| 12-04 | Sidebar text black (purple when active), no grey; readable grey text elsewhere | 4 | DONE | 1a70bb65, ba4e107d, 3d1046b8, 1529a287, 6083c805 |
| 12-04 | Adopt Open Marketing's Jini-based theme (themes.css, tabs, white fills) and restyle Plugins | 3 | DONE | 81f580c9, 2ea20c54. Remaining page restyles are tracked at todos.md:119 |
| 12-04 | Enable all plugins by default | 1 | DONE | 0f064c27, dd2eef32 (Jev kept off by design, d6c49442) |
| 12-04 | Meta tool system (search, describe, execute) instead of loading 12 tool servers | 1 | DONE | desktop-agent-turn-policy.ts:210 on refactor (search_tools, describe_tool, execute_delegated_tool) |
| 12-04 | Real app icon in the toolbar; narrow-window layout (rail, drawers with X, backdrop) | 2 | DONE | 69902cc7, d3833a91, 36c69af5, d0f950d8 |
| 12-04 | Brand: yellow and white check logo everywhere (toolbar, Dock, app name "Do It For Me", not Electron); revert to the original shape in yellow | 4 | DONE | 13af803f, 8314b16d, fdc22944 |
| 12-04 | Oversized, unnaturally wide buttons; white buttons with black text | 1 | DONE | fa7a008b (`.is-block` opt-in) |
| 12-04 | Docked assistant about 10% narrower | 1 | DONE | 51eb2fbd |
| 12-04 | Peer takeover: verify what the previous agent forgot, and tell the peer | 4 | DONE | development/takeover-audit-2026-12-03.md (untracked, on disk) |
| 12-04 | Keep the "Set up your workspace" onboarding | 1 | DONE | features/admin/src/react/SetupWizard.tsx:164 on refactor |
| 12-04 | Notifications on by default; Reddit r/codex post test | 2 | DONE | fd7f1f99 (Reddit watches, notifications on by default). The end-to-end r/codex run was not verified |
| 12-04 | Disk and cache cleanup; always delete unused copies; fix without making copies; work in the main checkout | 8 | DONE | Disk-cleanup report; memory notes delete-unused-copies, work-in-main-checkout, disk-space-hotspots |
| 12-04 | No local tests, typechecks or builds on the Mac (cloud instead); stop whatever runs them | 5 | DONE | AGENTS.md rules (Codex Cloud section); memory note no-local-checks |
| 12-04 | UI work to Sonnet or Opus agents, code to Codex; Codex only does code overnight | 3 | DONE | Memory notes codex-opus-split-follows-credits and subagents-sonnet-until-dec7 |
| 12-04 | Don't use Playwright windows; AI tests should drive the DIFM app | 2 | OBSOLETE | Superseded by the later browser order (AINSEP, then Claude in Chrome, then Playwright last); todos.md:18 |
| 12-04 | Shell breakdown to upstream to Jini via Open Marketing | 1 | DONE | 721f9e84 development/difm-shell-breakdown.md |

## Counts
LOST 1, PARTIAL 7, TRACKED-OPEN 3, OBSOLETE 2, DONE 22 (one logo row is DONE in the OM app, not DIFM)

## Stale todos.md lines that should be closed
112 (dashboard), 114 (chat-speed), 133 (dashboard mockup), 128 (font persistence, probable), 113 (page-context).

## Audit 4: owner requests 2026-12-05 to 2026-12-09 (om-4.tsv)

Code checked on origin/codex/refactor (d27f3d41) and origin/main. Todo line numbers refer to todos.md.

| date | request | asked N times | status | evidence |
|---|---|---|---|---|
| 12-06 | Top bar inside each page (back/forward left; AI sparkle + settings right), chat bar moves up, left nav stays, remove the extra mic, keep the FAB | 3 | LOST | Only briefs exist (77945f08, 5d001c78, 328f782a). No top-bar component or code on refactor/main. todos.md has only the old line 324 "Top bar: too many icons". |
| 12-06 | Ask-when-vague rule: if a request is vague the agent should ask to clarify, plus harder AI tests | 2 | PARTIAL | Hard cases added (6df3b803, 12 cross-page cases). Job brief 42b8f9d3 only. No clarify rule found in prompts; not in todos. |
| 12-06 | Redesign approval cards (solid yellow/black, no grey) and batch approvals (4 options, recommended first, last option = free-text "other") | 1 | PARTIAL | Brief to Jini: development/jini-requests-approval-cards-2026-12-06.md (untracked). Inline card layout fix 97acc196. No batched-card code, not in todos. |
| 12-06 | Approval-card bypass for tests so hard visible tests can run | 1 | DONE | Eval driver handles approvals (evals/lib/drive.mjs); approval-cancel race job on origin/codex/close-eval-approval-cancel-race. |
| 12-06 | Run the same AI tests on other models (Sonnet 5.5, Gemini via agy) to separate model vs app bugs | 4 | PARTIAL | `--engine agy` and DIFM_EVAL_MODEL added (a1c72ff7). Sonnet headed rerun in progress (todos 42). Owner noted "never ran the anti-gravity test" (12-06 20:46); no agy result file found. |
| 12-05 | Computer-use tests with dummy files to check the agent never deletes anything without permission | 1 | PARTIAL | evals/fixtures/fake-computer.mjs and ainsep-core scenario exist. No explicit delete-without-permission case found; not in todos. |
| 12-06 | Slides: find or build a good agentic slide-design plugin (earlier output was AI slop); run a slide test | 2 | PARTIAL | HTML slides ported (c5f3f95d, 609f2c25); slide-design from Jini named in todos 199/177. codex/inbox-triage and claude/html-slides local-only (todos 135). No evidence of a before/after design test. |
| 12-06, 12-08 | Tell the other apps (OM, Gen Z, Tovu, Jenzi, Sanaa) to: stop old browser extensions, build how-X-works plugins, use Jini nav/click/form tools and meta tools, error boundary + analytics, memory panel, scrub personal details, SQLite rule | 12+ | PARTIAL | Cross-app messages cannot be verified from the repo. Evidence of results: Jini request docs (jini-requests-navigation-2026-12-06.md, jini-gaps-other-2026-12-06.md), todos 149-153 (Jini 0.7.9 brings batch rule), todos 62-67 (scrub). |
| 12-08 | Make the headed run visible and watch the AI tests serially; do not run regular tests locally | 4 | PARTIAL | Headed Codex run done (todos 35: 3/30 pass). Sonnet headed rerun running. Owner on 12-08 23:39 asked why he still saw nothing; no confirmation of a follow-up fix. |
| 12-06 | Install AINSEP in the app's own Chrome copy so users see it, then get it from the store | 1 | PARTIAL | chrome-share cases load a dev AINSEP build into a throwaway Chrome (todos 41); ainsep-proxy-fix in progress. Shipping it in the app's Chrome copy is not tracked. |
| 12-06 | Jev plugin is useless (not wired): remove or hide it | 1 | DONE | d6c49442 "Jev off by default until the decision engine is wired in". |
| 12-06 | Stickies (Mac-style notes) under Tasks, searchable and readable by AI | 5 (12-06 x3, 12-07, 12-09) | PARTIAL | Tab in Tasks merged (6f15804b, PR #11). Own sidebar item under Tasks: IN-PROGRESS (2d421a8a, codex/ui-stickies-nav-padding). Follow-ups open (todos 120-124). |
| 12-06, 12-09 | UI pass: padding on pages with none (Folders, others), tighten pages, file-viewer layout/auto-collapse nav | 4 | IN-PROGRESS | ui-padding-pass sent (0fa63d75, todos 40); Folders padding in 2d421a8a. File-page compact nav already done (9fee403f). |
| 12-08 | History scrub of personal email and machine name in all repos | 3 | IN-PROGRESS | Owner OK recorded (todos 62-67); waits for running jobs. Tovu does the other repos. |
| 12-07 | Readable web addresses (slugs, new DB column) | 2 | IN-PROGRESS | codex/readable-slugs c0389892 (todos 32, 197). |
| 12-08 | Fix ainsep fixture proxy and Chrome-based tests (AINSEP in Chrome tests, "a lot of them") | 3 | IN-PROGRESS | Scenarios ainsep-core, ainsep-holdout, ainsep-stress exist; codex/ainsep-proxy-fix running (todos 41). |
| 12-09 | Fix failures from the headed demo run (calendar wrong time, no approval cards in inbox, stickies.pin, pdf.open, etc.) | 3 | IN-PROGRESS | codex/demo-fixes-1208 (todos 39-40). |
| 12-06 | Dashboard above Chat with severity levels (mockups first) | 1 | TRACKED-OPEN | todos 112, 133 ("still wanted?"). |
| 12-06 | App-to-app standard so DIFM can talk to Tovu/OM (MCP and/or A2A) | 3 | TRACKED-OPEN | todos 10. |
| 12-05 | Password manager question: open-source KeePass vs SQLite vault, low priority | 2 | TRACKED-OPEN | todos 345. |
| 12-06 | PostHog analytics behind an interface | 1 | TRACKED-OPEN | todos 156 (waits for consent decision). |
| 12-07 | Jini 0.7.8 / 0.7.9 upgrade, Jini-owned nav/batch tools | 2 | TRACKED-OPEN | todos 149-153, 353. |
| 12-07 | Morning Opus subagent sweep of Codex refactor changes | 1 | TRACKED-OPEN (ran in part) | todos 354 open; sweep reports exist (refactor-sweep-fixes-report-2026-12-07.md, codex-jobs/sweep-2026-12-07/). |
| 12-06 | Finish refactor: wiring code, code-quality checks (~600 problems), error handling, do everything | 3 | TRACKED-OPEN | todos 20-25 (C1 merged, C3 running); guard debt still above zero (229/251/108). |
| 12-08 | Merge codex/refactor into main and get cloud jobs onto the local copy | 2 | TRACKED-OPEN | todos 31: waiting for owner OK and the Sonnet run to end. |
| 12-06 | Computer-use safety / unmerged branches keep or drop (inbox triage, HTML slides) | 2 | TRACKED-OPEN | todos 135. |
| 12-06 | Feature-sliced refactor following the AI template playbook (complexity limits, DI, hooks as props) | 4 | DONE (core), rest tracked | features/ and packages/ slices on refactor; M7 stub sweep, C1 cycles (todos 21-24); remainder is the open paydown above. |
| 12-06 | Error boundaries and observability | 2 | DONE | apps/desktop/src/renderer/diagnostics/boundaries.tsx, main/composition/diagnostics/* on refactor. Stale open todo at line 141. |
| 12-07 | Memory profiling: settings-wheel summary + modal, AI read tool | 1 | DONE | `diagnostics.memory.get` (main/composition/diagnostics/commands.ts:52), SettingsMenu.tsx useMemory. Stale open todo at line 149. |
| 12-07 | Remove FFmpeg transcode plugin; keep thumbnails | 1 | DONE | development/refactor-ffmpeg-out-report-2026-12-06.md; thumbnails in features/library-media/src/adapters/ffmpeg.ts. Stale open todo at line 351. |
| 12-07 | New-chat icon unclear and next to the close X | 1 | DONE | a0cc5d89 "Separate chat header actions and use a new-chat glyph". Stale open todo at line 104. |
| 12-07, 12-08 | "Add to my calendar" must work; calendar is a removable agentic plugin that syncs to Google | 4 | DONE | plugins/agent/difm-calendar (difm_calendar_events table), google-calendar plugin, rf-calendar-time fix (calendar-time.test.ts). Stale open todo at line 105. |
| 12-08 | Test for every feature; calendar test in the real app; demo script tests | 3 | DONE | demo-script-01..07 and demo-* scenarios, demo regressions in `pnpm test` (todos 78, 87). Passing real-AI cases still 3/30. |
| 12-08 | Every-tool coverage as CI gate; fix the 409 exceptions; spread to other apps | 3 | DONE | .github/workflows/ci.yml:31 tool-coverage job; 409 to 0 (todos 91); Tovu told (todos 103). |
| 12-08 | Make repo public so GitHub Actions run | 1 | DONE | todos 69. |
| 12-08 | Never commit the owner's SQLite database; blank DB only | 2 | DONE | AGENTS.md:27, .gitignore:20-30, main 2279ab1d (todos 72). |
| 12-06 | Switch to pnpm | 1 | DONE | aa84da72; pnpm-workspace.yaml and pnpm-lock.yaml on refactor. |
| 12-05, 12-08 | Browser order: AINSEP first, then Claude in Chrome, then others; never block Claude in Chrome; agent prompts install | 4 | DONE | browser.ainsep_status (main/ainsep/service.ts:118), desktop-browser-policy.ts:63; browser-fallback and browser-control jobs (todos 18, 92). |
| 12-05 | How-DIFM-works agentic plugin (computer use + browser agents) | 2 | DONE | plugins/agent/difm-playbook, ainsep, computer-and-browser. |
| 12-06 | Voice package spec written by Codex, open the file | 3 | DONE | development/jini-voice-spec.md and jini-voice-spec-codex.md (untracked). Kept as a spec only; the owner asked nothing further. |
| 12-06 | After finishing, AI navigates to the result page; test nav and form filling | 2 | DONE | evals/scenarios/result-navigation.json; navigation commands (e97573fe, 41dcb94b); development/jini-gaps-show-the-result.md. |
| 12-06 | Canvas from Jini instead of own copy; compare; design extras | 3 | DONE | bb7e926f routes the Design host through Canvas 0.7.8; design-canvas-vs-figma doc. Frozen-canvas fix still open (todos 125). |
| 12-06 | Antigravity gets no tools (same bug as another app) | 1 | DONE | 43bf897e "Enable scoped DIFM tools for Gemini"; development/agy-tools-2026-12-06.md. |
| 12-06 | Gemini second opinion on feature slices vs packages | 1 | DONE | e5b10dfb. |
| 12-06 | Delete merged worktree copies (and ainsep merge and delete) | 3 | DONE | Only DoItForMe and DoItForMe-refactor remain in ~/Programming. |
| 12-05 | Subagents Sonnet only for 2 days; tell all sessions | 1 | DONE | Saved as standing memory note (owner later asked for an Opus checker on 12-06 21:25, so it is superseded by that). |
| 12-05 | Account changes keep approval cards | 1 | DONE | todos 348. |
| 12-06 | Audio IPC error near window close | 1 | TRACKED-OPEN | todos 111; brief 7c55307e. |
| 12-06 | Use Playwright only when specified; use a real Chrome with AINSEP | 2 | OBSOLETE | Superseded by memory rule of 12-08: AINSEP, Claude in Chrome, Codex, Playwright last. |
| 12-05 | Share AI test gaps: complex cross-page tests, add to other apps | 3 | DONE | 12 harder cases (6df3b803), ainsep and demo scenarios, evals/scenarios/section-coverage.json. |
| 12-08 | Ask Open Marketing for its tool audit, AI test and complexity approach, reuse here | 1 | DONE | rf-om-lessons green (todos 19), paydown groups a-g. |

## Counts
LOST 1; PARTIAL 9; IN-PROGRESS 5; TRACKED-OPEN 11 (some also partly done); DONE 24; OBSOLETE 1.
Note: several DONE items still show as open `[ ]` in todos.md (lines 104, 105, 141, 149, 351): stale todos, not lost work.

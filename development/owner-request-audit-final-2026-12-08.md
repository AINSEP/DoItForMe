# Owner request audit — verified against 6e7016fd

This is a read-and-report audit of all 191 entries in the first pass, using the tree at `6e7016fd` (parent `d27f3d41`). No application code was changed. References without a named remote are to the audited tree. DONE means tracked code, configuration or a tracked deliverable supports the request, not that a live service was exercised. NOT-DONE means there is no verified completion in scope. For one-off actions outside the repo, it is not a claim that the action never happened.

The two clearest corrections are the **in-page top bar**, which is implemented as `PageBar`, and **Dashboard task completion**, which is still missing. The Dashboard's mark-as-read action is for notifications and does not complete tasks.

### Remote branches

Fetched all remote heads and compared their ancestry and relevant paths with the audit tree. Of the 79 remote heads, 13 are not ancestors of this checkout. `codex/translations-22` has a 22-locale implementation. `codex/ui-stickies-nav-padding`, `codex/inbox-triage-refresh`, `codex/ainsep-evals`, and `codex/close-eval-approval-cancel-race` have code not on the audit branch. The archived `old/html-slides` and `old/inbox-triage` branches also have distinct implementations. `codex/readable-slugs`, `codex/ainsep-proxy-fix`, `codex/ui-padding-pass`, and `codex/rf-c3` are brief-only relative to their merge bases here. `codex/demo-fixes-1208` and `codex/audit-stale-2026-12-05` add documentation, not app fixes. The audio IPC, Calendar time, watch-feeds and UI-guard branches are already ancestors of the audit tree. The fetched `main` tip was `2279ab1d`, which does not contain `d27f3d41`.

### Verification run

- `pnpm run gates` passed with Node 24.22.3 and pnpm 10.33.2, using the fetched `6e7016fd` target as `DIFM_GUARD_BASE`, matching the pre-push base. Route parity classified 695 routes and IPC actions with zero errors. The tool coverage allowlist ratchet was 0 versus 0. This does not count as running the separate tool-coverage or test suite.
- Browser and in-app AI hand-checks were blocked. Playwright's pinned Chromium download returned HTTP 403 (“Domain forbidden”). The installed system Chromium was not substituted because the brief requires Playwright's bundled Chromium. Live sign-in and account-specific flows are not marked verified.
- No automated test suite, AI eval suite, or scripted journey ran. An unauthenticated request to the repository page returned HTTP 200.

## Counts

- DONE: 82
- PARTIAL: 75
- NOT-DONE: 24
- DONE-UNMERGED: 1
- OBSOLETE: 9
- Total: 191 source rows. Repeated requests remain separate rows.

## Still owed to the owner

Implementation gaps come first. Some items need external confirmation rather than another implementation. Sizes are suggestions (S/M/L).

- #115 (M) Dashboard: "Mark done" button on tasks (gap handed to Codex: needs a typed renderer command) — Dashboard task rows open the target; markRead is notification-only, not task completion (features/admin/src/react/Dashboard.tsx:33–51). No typed Dashboard completion action found.
- #112 (L) Desktop chat looked frozen, and the whole desktop app was frozen — No verified diagnosis or fix for the desktop freeze.
- #109 (L) Run the AI tests on the real desktop app, with the AI driving the app and browser; expose tool gaps; test every section, complex multi-page workflows, form fills, and put the gaps in the how-<app>-works plugin — Prior live run is documented; broad passing coverage and playbook follow-up remain open.
- #157 (L) Fix failures from the headed demo run (calendar wrong time, no approval cards in inbox, stickies.pin, pdf.open, etc.) — Some handling already exists, but codex/demo-fixes-1208 has report/brief changes rather than app code for all remaining failures.
- #110 (M) Codex must not start a new run per message (slow, about 50 s); fix before the stress test — Session resume is wired, but per-turn startup latency remains unverified as fixed.
- #32 (L) Generic tool set: AI can do everything a human can in the chat (all modules, spreadsheets, PDFs) — Deterministic checks cannot establish every UI outcome through live chat. Continue closing real demo gaps.
- #60 (M) AI signs/places signature on PDFs end to end; tabs side panel; AI drives every signing control — Typed signing actions exist. Verify all signing controls and the complete chat-driven side-panel workflow.
- #172 (M) "Add to my calendar" must work; calendar is a removable agentic plugin that syncs to Google — Plugins are present; live add-to-calendar against Google is not verified.
- #63 (L) Inbox triage plus Outlook and IMAP — Gmail/email setup is present; Outlook/IMAP live coverage is not established. Inbox triage refresh is on codex/inbox-triage-refresh, unmerged.
- #70 (L) Modals should not block AI; AI control of every modal — Viewer tabs avoid some modal friction, but per-modal command parity is not established.
- #143 (M) Redesign approval cards (solid yellow/black, no grey) and batch approvals (4 options, recommended first, last option = free-text "other") — Inline slot exists, but yellow/black batch options with recommendation and free-text other are not verified.
- #154 (L) History scrub of personal email and machine name in all repos — No verified completed cross-repository rewrite. No history was rewritten in this audit.
- #107 (M) Dev watcher: live reload on `npm run dev`/desktop, plus main-process restart — Vite middleware exists with HMR disabled. Main-process restart and full live reload are not verified.
- #108 (M) Gate guard so icon buttons without tooltips and dialogs without an X cannot ship again (so this "doesn't happen again") — Guard work exists; the documented icon baseline means it does not enforce zero existing violations.
- #122 (M) Tooltips on icons; X on every modal and bottom sheet; use the Jini UI/UX plugin — Icon/close work exists, but every dialog, sheet and icon was not established as covered.
- #166 (M) Computer-use safety / unmerged branches keep or drop (inbox triage, HTML slides) — Local policy exists; keep/drop decisions and live safety checks are not established. old/html-slides and inbox branches are unmerged.
- #146 (S) Computer-use tests with dummy files to check the agent never deletes anything without permission — Fixture exists, but no verified explicit negative no-delete-without-permission case.
- #174 (M) Every-tool coverage as CI gate; fix the 409 exceptions; spread to other apps — DIFM gate exists; peer adoption not verified.
- #173 (L) Test for every feature; calendar test in the real app; demo script tests — Demo and regression cases exist, but broad green real-app coverage is not established.
- #164 (L) Finish refactor: wiring code, code-quality checks (~600 problems), error handling, do everything — Guards exist and refactor slices ship, but zero outstanding quality debt and final wiring are not established. codex/rf-c3 is brief-only.
- #106 (L) Self-solving, anti-cheat test loop so the owner need not watch every step (builder is not the checker) — No verified builder/checker retry workflow.
- #55 (S) Default Codex model should be GPT-6.2 Sol at High effort (after price compare) — Model is listed but the requested model plus high-effort default and price comparison are not established.
- #58 (M) Computer use via Cua behind a swappable interface; actually downloaded/working — Swappable provider is wired; a real Cua install and control session were not verified.
- #62 (M) specified X account watch, notify phone (text/WhatsApp) once per new post — Watch contract exists; once-only delivery to a real phone via the requested route is not established.
- #114 (M) Notifications module: OS notifications from the app, Mac notifications and iMessage as subpaths/plugins; SMS question; Telegram not now — Native notification bridge exists, but iMessage and SMS delivery were not established.
- #153 (M) UI pass: padding on pages with none (Folders, others), tighten pages, file-viewer layout/auto-collapse nav — File viewer is wired. Wider padding work is not present on codex/ui-padding-pass beyond the brief; limited nav/padding work is on codex/ui-stickies-nav-padding.
- #165 (M) Merge codex/refactor into main and get cloud jobs onto the local copy — Main contains earlier refactor work, but d27f3d41 is not an ancestor of the fetched main tip. No owner-machine sync verified.
- #67 (L) Readable slug column + unique constraint, no `#` in URLs — Remote codex/readable-slugs has a brief, not a demonstrated slug migration and hashless routing implementation.
- #155 (L) Readable web addresses (slugs, new DB column) — codex/readable-slugs contains only the job brief relative to this base. Same delivery as row 67.
- #149 (S) Make the headed run visible and watch the AI tests serially; do not run regular tests locally — Run artifacts exist; owner-visible serial observation was not verified.
- #150 (M) Install AINSEP in the app's own Chrome copy so users see it, then get it from the store — Dev integration exists; bundled or store-installed extension in the app Chrome profile is not established.
- #152 (S) Stickies (Mac-style notes) under Tasks, searchable and readable by AI — Search and typed tools exist. Dedicated nav work on codex/ui-stickies-nav-padding is unmerged; confirm the owner’s preferred placement.
- #9 (S) Chat history list; right panel history cut off — History ships, but narrow-dock clipping and persistence need a reproducible runtime check.
- #1 (S) Stop codex/AI from running tests overnight (hard rule), and check jobs every 20-30 min — in CI Monitoring every 20–30 minutes is not evidenced.
- #2 (S) Add an "Apply to Jobs" agent plugin with its own SQLite table — The plugin has a dedicated seen-post table, but application records use the shared typed tasks store, not a separate application table. Confirm whether that distinction is still wanted.
- #5 (M) i18n like Tovu; fewer words, icons + tooltips — English and Spanish ship here. The broader catalog is on codex/translations-22, unmerged.
- #7 (M) Top-100 Hermes use-case research, then a coverage tracker — Related research exists, but a tracked top-100 request-to-coverage ledger was not found.
- #13 (S) Download AI Dev Shop into the folder — No tracked copy or verified download.
- #15 (M) Codex to run Hermes research and extract modules for Jini — DIFM has a Hermes adapter, but upstream Jini extraction is not established by it.
- #21 (S) Encrypted key store (no OS keychain) with fake-key test through chat UI — Vault implementation is tracked, but the fake-key chat exercise was not verified.
- #23 (L) PDF handling: one major open-source lib, a jini-ai/pdf module, EmbedPDF — PDF support exists using PDF.js and pdf-lib, not the requested EmbedPDF/Jini module.
- #26 (M) Cron / scheduled tasks stress-tested — Scheduler and retention logic exist. Stress results are not established by code.
- #28 (L) Messaging apps Hermes has (channels) — Connector manifests do not establish live end-to-end coverage of the requested channels.
- #36 (L) Codex opens every modal, clicks, fills fields, navigates (hand-check) — The rule exists, but not evidence of an exhaustive hand-check for this revision.
- #41 (S) Debate (Opus, Sonnet, Codex, agy) for a generic module pool — Architecture plan exists, but participation by all requested models is not verified.
- #42 (M) Merge to main and test (not leave overnight work unmerged) — Main has earlier merged work but does not include the current refactor base; runtime testing is incomplete.
- #44 (M) Codex stress-tests plugins, MCP, MCP UI, DB; fixes gaps — Prior runs are recorded, but they do not establish all plugin/MCP/MCP-UI/database gaps closed.
- #45 (S) Post Chrome extension bug reports to Anthropic and Google trackers; save the link in memory — Tracker submissions and saved links cannot be verified from this repository.
- #47 (S) Cut Codebase indexing job and stop it — One-off local process shutdown cannot be verified in Cloud.
- #48 (M) Hermes desktop app / start Hermes with a Gemini key — No standalone Hermes desktop validation or Gemini sign-in evidence.
- #49 (S) Ask Tovu about plugin ready-made pages and ag-ui conflict — Adapter and page-builder are present; cross-product answer not verified.
- #50 (S) Visual Codex check of Tovu to carry icon-first design — No verified Tovu visual review in this repository.
- #51 (S) "Create the tag" (unknown meaning) — Intended tag was not specified or verified.
- #53 (M) Debate of 100 tasks overnight: modules extractable to Jini later — Architecture planning is tracked, but completion of the full 100-task comparison was not verified.
- #54 (M) Dashboard / UI looks awful; Codex fixes — Dashboard is implemented and styled; satisfaction with the wider UI redesign is not verifiable.
- #56 (M) Learned memory/skills should apply without waiting for approval, with a way to review/fix; "put on a todo" — Memory review exists. Skill proposals still require explicit acceptance before activation.
- #59 (S) Higgsfield sign-in / plugin test — Higgsfield plugin exists, but owner sign-in and live smoke test are not verified.
- #64 (S) Check what Tovu/Open Marketing get the iron rule — DIFM rule is present; receipt/adoption in the other repositories is not verified.
- #65 (L) Docs UI like Google Docs, match full TipTap option set — Tiptap is present; the single-row Docs-style layout and requested toolbar audit are not established.
- #66 (L) Legal docs, bookkeeping, taxes as agentic plugins; music = folder only — No verified implementation of the requested legal, bookkeeping and tax plugins.
- #68 (L) Do the OSS-audit downloads (adopt libraries) — OSS evaluations exist, but the adoption set is not verified as implemented.
- #69 (L) Figma-style Design (prototypes, etc.), Figma work to the peer — Canvas exists; full Figma-style prototyping and the peer handoff are not verified.
- #71 (M) Self-learning loop like Hermes — Proposal generation, review, history and rollback exist. The loop does not automatically apply proposals as requested.
- #72 (M) Move the sortable-sidebar piece into Jini UI (asked Tovu) — Reusable code remains in DIFM, not upstream Jini UI.
- #73 (L) Top-10 market items built via Codex plan then approve then build — Some features shipped, but not all ten with the requested plan and approval trail.
- #76 (M) UI check, fix awful modals — Individual fixes are present, but an exhaustive modal hand-check is not established.
- #88 (S) Stop tool-group splitting a sentence / mid-sentence breaks — Stream adapter present, but no independent check that tool groups never split a rendered sentence.
- #94 (M) reveal.js HTML slides, PDF export — HTML print to PDF is wired. No reveal.js dependency or renderer reference was found in the audited application.
- #100 (M) Full open-source calendar, Google sync — Calendar implementation is present; real Google create/edit and sync are unverified.
- #101 (S) Repo cleanup: delete merged copies, stray servers, old logs — Local cleanup and process state not verifiable from Git.
- #113 (L) AI Agents nav link under Chat, with built-in personas and ready-made skills (have Codex map it out and give thoughts) — Design was reported but no AI Agents nav implementation with personas and ready-made skills verified.
- #116 (S) Tell Tovu to put the OM Jini-styles lesson into the AI template — DIFM adopted the theme, but Tovu template uptake not verified.
- #118 (S) Marketing logo (chart with up-arrow), later the "M + arrow + star" variant (R5-B) — Open Marketing artifact not verifiable in this repository.
- #127 (S) Enable all plugins by default — There is an explicit Jev exception; not literally all plugins are enabled. Retain exception unless owner reverses it.
- #132 (S) Docked assistant about 10% narrower — Dock is present; the claimed relative width reduction is not verified against a baseline or rendered check.
- #133 (S) Peer takeover: verify what the previous agent forgot, and tell the peer — Peer receipt and untracked takeover report cannot be verified.
- #135 (S) Notifications on by default; Reddit r/codex post test — Watch path exists; live default notification delivery for the Reddit case unverified.
- #136 (S) Disk and cache cleanup; always delete unused copies; fix without making copies; work in the main checkout — Owner-machine cleanup cannot be verified from Git.
- #138 (S) UI work to Sonnet or Opus agents, code to Codex; Codex only does code overnight — Operational staffing and overnight activity are not verifiable in Git.
- #145 (M) Run the same AI tests on other models (Sonnet 5.5, Gemini via agy) to separate model vs app bugs — Multi-engine harness exists, but comparable completed Sonnet and agy runs were not verified.
- #147 (M) Slides: find or build a good agentic slide-design plugin (earlier output was AI slop); run a slide test — HTML slide rendering exists; no verified design-quality comparison or successful live run.
- #148 (M) Tell the other apps (OM, Gen Z, Tovu, Jenzi, Sanaa) to: stop old browser extensions, build how-X-works plugins, use Jini nav/click/form tools and meta tools, error boundary + analytics, memory panel, scrub personal details, SQLite rule — DIFM has local artifacts; delivery and adoption across all peer apps are not verified.
- #151 (S) Jev plugin is useless (not wired): remove or hide it — Jev is disabled by default but remains a catalog entry, not removed or hidden.
- #156 (M) Fix ainsep fixture proxy and Chrome-based tests (AINSEP in Chrome tests, "a lot of them") — Existing fixtures and unmerged codex/ainsep-evals work do not establish the proxy fix; codex/ainsep-proxy-fix adds only a brief.
- #158 (S) Dashboard above Chat with severity levels (mockups first) — Dashboard order and severity are done; no verified prior mockup selection.
- #159 (L) App-to-app standard so DIFM can talk to Tovu/OM (MCP and/or A2A) — No verified interoperable DIFM–Tovu–OM discovery and action contract.
- #160 (S) Password manager question: open-source KeePass vs SQLite vault, low priority — No verified KeePass versus SQLite recommendation or adoption decision.
- #161 (M) PostHog analytics behind an interface — No verified PostHog adapter and consent-gated instrumentation.
- #162 (M) Jini 0.7.8 / 0.7.9 upgrade, Jini-owned nav/batch tools — Jini dependencies exist, but the requested version-and-ownership transition for nav and batching is not fully verified.
- #163 (S) Morning Opus subagent sweep of Codex refactor changes — Recorded sweep fixes exist; completeness of agent review is not established.
- #176 (M) Never commit the owner's SQLite database; blank DB only — The ignore rules and policy ship, but no CI check for disguised SQLite files or rows in blank templates was found.
- #180 (S) Voice package spec written by Codex, open the file — No tracked voice spec located at the claimed paths; viewing an external draft is not verified.
- #181 (M) After finishing, AI navigates to the result page; test nav and form filling — Navigation/form case exists; consistent live completion not established.
- #182 (M) Canvas from Jini instead of own copy; compare; design extras — Jini canvas integration is present; verify the frozen-canvas follow-up and requested design extras.
- #185 (S) Delete merged worktree copies (and ainsep merge and delete) — Owner-machine worktree removal is not verifiable from Cloud.
- #187 (S) Account changes keep approval cards — Approval recording exists, but account-change survival and correct ownership across the transition were not verified.
- #188 (S) Audio IPC error near window close — Sender teardown handling is integrated; native shutdown was not rerun.
- #190 (S) Share AI test gaps: complex cross-page tests, add to other apps — Cross-page cases exist; sharing and peer adoption not verified.
- #191 (S) Ask Open Marketing for its tool audit, AI test and complexity approach, reuse here — DIFM has corresponding coverage and complexity guards, but the peer conversation itself was not independently verified.

## Stale todo lines

Line numbers below refer to `todos.md` at the audit base. This report leaves the todo file untouched.

| Recorded state | Line | Reconciliation |
|---|---:|---|
| Open | 50 | New Chat uses the distinct chat-new glyph, with intervening header controls before the close action. Keep any separate narrow-width history repro open (#9, #171). |
| Open | 58, 79, 118 | Close the Dashboard ordering and severity subtask. It is first in navigation and marks critical/high items. Keep the historical mockup question separate (#74, #120, #158). |
| Partial | 59 | Close current-page and PDF context plus typed PDF open. Do not close full signing UX or unrelated drag-and-drop items (#60, #111). |
| Open | 87, 161, 282 | Error boundary and diagnostic command wiring exist. Split out optional analytics and consent from the old blanket observability item (#61, #161, #168). |
| Open | 95 | Settings resource summary, details and AI read command are present (#169). |
| Partial | 117 | Folders-first workspace and shared viewer exist. Split remaining padding and viewer polish instead of reopening the whole implementation (#92, #153). |
| Open | 156 | Close the single tabbed Library subtask. Leave general polish and any reproducible overlap issue open (#22, #153). |
| Open | 158, 286, 297 | Close overlays and notes under updates as well as transcode removal with thumbnail retention. Leave unrelated plugin lifecycle and key requests open (#4, #170). |
| Open | 207 | Connector/plugin presence is no longer “not started.” Track live delivery and interoperability separately (#28). |
| Checked | 84 | “0 gaps” describes the route audit, not real-engine coverage of every owner workflow. Track live demo outcomes separately (#32, #109, #173). |
| Checked | 200, 201 | Chevron padding has CSS backing, but the historical modal sweep cannot close remaining universal tooltip/dialog parity (#76, #77, #108, #122). |
| Checked | 209 | Page-builder code exists, but the checked line is not evidence that every dynamic UI can be generated and edited live (#30). |
| Checked | 236 | The marked-done research points outside this repo. Do not count that as a verified, maintained coverage tracker (#7). |

Do **not** close the readable-URL, runtime Calendar, full translation, chat-history clipping, or native audio shutdown checks as a result of this audit. Their code and runtime status are distinct.

## Full corrected table

### Nov 30–Dec 1

| # | Date | Request | Times asked | Verdict | Evidence or outstanding gap |
|---:|---|---|---:|---|---|
| 1 | 12-01 | Stop codex/AI from running tests overnight (hard rule), and check jobs every 20-30 min | 3 | PARTIAL | `AGENTS.md:11`. in CI Monitoring every 20–30 minutes is not evidenced. |
| 2 | 11-30 | Add an "Apply to Jobs" agent plugin with its own SQLite table | 2 | PARTIAL | `plugins/agent/apply-to-jobs/plugin.json:72`. `features/tasks/src/adapters/tasks/schema.ts:10`. The plugin has a dedicated seen-post table, but application records use the shared typed tasks store, not a separate application table. Confirm whether that distinction is still wanted. |
| 3 | 12-01 | Keep a visible task list for the session so nothing is forgotten | 1 | DONE | `todos.md:1`. |
| 4 | 12-01 | Plugin updates from a central repo must not overwrite the owner's edits or notes; per-user overlays | 1 | DONE | `features/extensions/src/adapters/plugins/layers.ts:19`. `features/extensions/src/adapters/plugins/layers.ts:81`. `features/extensions/src/adapters/plugins/layers.ts:34`. |
| 5 | 12-01 | i18n like Tovu; fewer words, icons + tooltips | 2 | PARTIAL | `apps/desktop/src/renderer/i18n/locales.ts:4`. English and Spanish ship here. The broader catalog is on codex/translations-22, unmerged. |
| 6 | 12-01 | Hermes architecture analysis and compare Tovu/Jini vs Hermes | 1 | DONE | `docs/research/hermes-architecture.md:1`. `docs/research/hermes-to-jini-modules.md:1`. |
| 7 | 12-01 | Top-100 Hermes use-case research, then a coverage tracker | 3 | PARTIAL | `docs/research/hermes-what-people-love.md:1`. Related research exists, but a tracked top-100 request-to-coverage ledger was not found. |
| 8 | 12-01 | Engine picker shows only the owner's AIs (Claude, Codex, Gemini via agy); do not pick a free unknown model | 3 | DONE | `features/chat/src/adapters/desktop-agent-inventory.ts:48`. `AGENTS.md:28`. |
| 9 | 12-01 | Chat history list; right panel history cut off | 2 | PARTIAL | `apps/desktop/src/renderer/components/AssistantHeader.tsx:20`. History ships, but narrow-dock clipping and persistence need a reproducible runtime check. |
| 10 | 11-30 | app.db plus chats.db; cron job to prune old chats | 2 | DONE | `apps/desktop/src/main/chat-database.ts:9`. `apps/desktop/src/main/desktop-database.ts:5`. `features/tasks/src/adapters/schedule/service.ts:15`. |
| 11 | 11-30 | Add-ons / plugins / skills / agentic plugins structure | 2 | DONE | `apps/desktop/src/contracts/skill-import.ts:1`. |
| 12 | 11-30 | Copy Tovu shell into a desktop app; private GitHub repo; README says not ready for release | 2 | OBSOLETE | `README.md:1`. The later decision to make the repository public replaced the private-repo requirement. |
| 13 | 11-30 | Download AI Dev Shop into the folder | 1 | NOT-DONE | No tracked copy or verified download. |
| 14 | 11-30 | Turn off "always use codebase-memory MCP"; delete its caches | 1 | OBSOLETE | Later browser/tool policy no longer required the MCP cleanup; historical local cache deletion is not verifiable here. |
| 15 | 12-01 | Codex to run Hermes research and extract modules for Jini | 3 | PARTIAL | `plugins/agent/hermes-skills/plugin.json:1`. DIFM has a Hermes adapter, but upstream Jini extraction is not established by it. |
| 16 | 12-01 | Keep "Do It For Me" as a phrase with spaces | 1 | DONE | `README.md:1`. |
| 17 | 12-01 | Full-screen ChatGPT-style chat page plus sidebar assistant; playground for visualisation | 2 | DONE | `apps/desktop/src/renderer/composition/playground.tsx:1`. `apps/desktop/src/renderer/shell/WorkspaceChrome.tsx:1`. |
| 18 | 12-01 | Remove top tab strip; no FAB on chat page; move nav up | 1 | DONE | `apps/desktop/src/renderer/shell/WorkspaceChrome.tsx:1`. `apps/desktop/src/renderer/shell/WorkspaceChrome.tsx:32`. |
| 19 | 12-01 | AINSEP in Chrome is a separate plugin/extension, not a DIFM page | 2 | DONE | `apps/chrome-extension/manifest.json:1`. `plugins/agent/ainsep/plugin.json:1`. |
| 20 | 12-01 | Codex writes a research doc of open-source Chrome-control plugins (not build) | 1 | DONE | `docs/research/browser-extensions-how-they-work.md:7`. |
| 21 | 12-01 | Encrypted key store (no OS keychain) with fake-key test through chat UI | 2 | PARTIAL | `features/secrets-vault/package.json:1`. Vault implementation is tracked, but the fake-key chat exercise was not verified. |
| 22 | 12-01 | Library: media + documents, one nav "Library" link with tabbed page | 3 | DONE | `apps/desktop/src/renderer/App.tsx:11`. |
| 23 | 12-01 | PDF handling: one major open-source lib, a jini-ai/pdf module, EmbedPDF | 3 | PARTIAL | `apps/desktop/package.json:53`. PDF support exists using PDF.js and pdf-lib, not the requested EmbedPDF/Jini module. |
| 24 | 12-01 | Higgsfield plugin | 1 | DONE | `plugins/agent/higgsfield/plugin.json:1`. |
| 25 | 12-01 | Spreadsheet/CSV analysis | 1 | DONE | `features/documents/src/tools/sheets/tools.ts:1`. |
| 26 | 12-01 | Cron / scheduled tasks stress-tested | 2 | PARTIAL | `features/tasks/src/adapters/schedule/service.ts:15`. Scheduler and retention logic exist. Stress results are not established by code. |
| 27 | 12-01 | Documents into action items; note-taking | 1 | DONE | `plugins/agent/action-items/plugin.json:1`. `features/notes-office/package.json:1`. |
| 28 | 12-01 | Messaging apps Hermes has (channels) | 2 | PARTIAL | `plugins/agent/whatsapp/plugin.json:1`. Connector manifests do not establish live end-to-end coverage of the requested channels. |
| 29 | 12-01 | Chat must accept pasted screenshot and PDF upload ("attachment unavailable") | 2 | DONE | `apps/desktop/src/main/chat-ipc.ts:49`. |
| 30 | 12-01 | Dynamic generative UI so AI can visualise anything and edit live; reusable widgets; page-builder plugin | 4 | DONE | `plugins/agent/page-builder/plugin.json:1`. |
| 31 | 12-01 | Weather (NWS) must be an agent plugin, not embedded; extract all such into plugins | 2 | DONE | `plugins/agent/weather/plugin.json:1`. |
| 32 | 12-01 | Generic tool set: AI can do everything a human can in the chat (all modules, spreadsheets, PDFs) | 3 | PARTIAL | `development/tool-coverage/gate.mjs:1`. Deterministic checks cannot establish every UI outcome through live chat. Continue closing real demo gaps. |
| 33 | 12-01 | Tool search (HyDE) for plugins like Tovu | 2 | DONE | `apps/desktop/src/main/commands/mcp.ts:54`. |
| 34 | 12-01 | Use AG-UI protocol for chat with an adapter | 4 | DONE | `apps/desktop/src/contracts/chat-ag-ui.ts:1`. |
| 35 | 12-01 | Tiptap notes / word processor | 1 | DONE | `packages/editor/package.json:23`. |
| 36 | 12-01 | Codex opens every modal, clicks, fills fields, navigates (hand-check) | 2 | PARTIAL | `AGENTS.md:16`. The rule exists, but not evidence of an exhaustive hand-check for this revision. |
| 37 | 12-01 | Office nav with Docs, Spreadsheets, multiple, AI-controlled | 1 | DONE | `apps/desktop/src/renderer/App.tsx:11`. |
| 38 | 12-01 | npm run dev for browser, npm run desktop for Electron | 2 | DONE | `package.json:11`. |
| 39 | 12-01 | Task manager: Work nav, Tasks nav, task database, cover letters (jobs demo) | 3 | DONE | `plugins/agent/apply-to-jobs/plugin.json:1`. `features/tasks/package.json:1`. |
| 40 | 12-01 | Codex Cloud environment for DIFM; do it now | 3 | DONE | `scripts/codex-cloud-setup.sh:1`. |
| 41 | 12-01 | Debate (Opus, Sonnet, Codex, agy) for a generic module pool | 2 | PARTIAL | `development/refactor-master-plan-2026-12-06.md:1`. Architecture plan exists, but participation by all requested models is not verified. |
| 42 | 12-01 | Merge to main and test (not leave overnight work unmerged) | 2 | PARTIAL | `.github/workflows/ci.yml:1`. Main has earlier merged work but does not include the current refactor base; runtime testing is incomplete. |
| 43 | 12-01 | Hermes plugin adapter question | 1 | DONE | `plugins/agent/hermes-skills/plugin.json:1`. |
| 44 | 12-01 | Codex stress-tests plugins, MCP, MCP UI, DB; fixes gaps | 3 | PARTIAL | `development/ai-stress-2026-12-02.md:1`. Prior runs are recorded, but they do not establish all plugin/MCP/MCP-UI/database gaps closed. |
| 45 | 12-01 | Post Chrome extension bug reports to Anthropic and Google trackers; save the link in memory | 4 | NOT-DONE | Tracker submissions and saved links cannot be verified from this repository. |
| 46 | 12-01 | Use ChatGPT-in-Chrome extension for browsing | 1 | OBSOLETE | `apps/desktop/src/main/desktop-browser-policy.ts:1`. Later AINSEP-first policy replaced the specific ChatGPT extension. |
| 47 | 12-01 | Cut Codebase indexing job and stop it | 2 | NOT-DONE | One-off local process shutdown cannot be verified in Cloud. |
| 48 | 12-01 | Hermes desktop app / start Hermes with a Gemini key | 1 | NOT-DONE | No standalone Hermes desktop validation or Gemini sign-in evidence. |
| 49 | 12-01 | Ask Tovu about plugin ready-made pages and ag-ui conflict | 1 | PARTIAL | `apps/desktop/src/contracts/chat-ag-ui.ts:1`. Adapter and page-builder are present; cross-product answer not verified. |
| 50 | 12-01 | Visual Codex check of Tovu to carry icon-first design | 1 | NOT-DONE | No verified Tovu visual review in this repository. |
| 51 | 12-01 | "Create the tag" (unknown meaning) | 1 | NOT-DONE | Intended tag was not specified or verified. |
| 52 | 12-01 | Cloud tasks should be used as much as possible, not the Mac | 2 | DONE | `AGENTS.md:13`. |
| 53 | 12-01 | Debate of 100 tasks overnight: modules extractable to Jini later | 2 | PARTIAL | `development/refactor-master-plan-2026-12-06.md:1`. Architecture planning is tracked, but completion of the full 100-task comparison was not verified. |
| 54 | 12-01 | Dashboard / UI looks awful; Codex fixes | 2 | PARTIAL | `features/admin/src/react/Dashboard.tsx:86`. `apps/desktop/src/renderer/shell/WorkspaceChrome.tsx:1`. Dashboard is implemented and styled; satisfaction with the wider UI redesign is not verifiable. |

### Dec 2–3

| # | Date | Request | Times asked | Verdict | Evidence or outstanding gap |
|---:|---|---|---:|---|---|
| 55 | 12-02 | Default Codex model should be GPT-6.2 Sol at High effort (after price compare) | 3 | PARTIAL | `features/chat/src/adapters/desktop-agent-inventory.ts:48`. Model is listed but the requested model plus high-effort default and price comparison are not established. |
| 56 | 12-02 | Learned memory/skills should apply without waiting for approval, with a way to review/fix; "put on a todo" | 1 | PARTIAL | `features/chat/src/react/MemoryPage.tsx:1`. `features/extensions/src/tools/skill-review.ts:33`. Memory review exists. Skill proposals still require explicit acceptance before activation. |
| 57 | 12-02 | Translations into all of Tovu's languages (Codex 6.1 Sol Medium, later Sonnet 5.5 Medium), then deferred to todos | 4 | DONE-UNMERGED | `codex/translations-22`, unmerged. Catalog and locale picker at apps/desktop/src/renderer/i18n/locales.ts:5 on that branch; completeness and linguistic quality not live-verified. |
| 58 | 12-02 | Computer use via Cua behind a swappable interface; actually downloaded/working | 3 | PARTIAL | `apps/desktop/src/main/computer-use/wiring.ts:1`. `plugins/agent/computer-use/providers.mjs:1`. Swappable provider is wired; a real Cua install and control session were not verified. |
| 59 | 12-03 | Higgsfield sign-in / plugin test | 1 | NOT-DONE | Higgsfield plugin exists, but owner sign-in and live smoke test are not verified. |
| 60 | 12-03 | AI signs/places signature on PDFs end to end; tabs side panel; AI drives every signing control | 4 | PARTIAL | `features/documents/src/tools/pdf/signing-commands.ts:154`. Typed signing actions exist. Verify all signing controls and the complete chat-driven side-panel workflow. |
| 61 | 12-02 | Observability and error handling like Tovu ("not now") | 1 | DONE | `apps/desktop/src/renderer/diagnostics/boundaries.tsx:1`. `apps/desktop/src/main/composition/diagnostics/commands.ts:1`. |
| 62 | 12-03 | specified X account watch, notify phone (text/WhatsApp) once per new post | 1 | PARTIAL | `apps/desktop/src/contracts/watches.ts:1`. Watch contract exists; once-only delivery to a real phone via the requested route is not established. |
| 63 | 12-03 | Inbox triage plus Outlook and IMAP | 1 | PARTIAL | `plugins/agent/email/plugin.json:1`. Gmail/email setup is present; Outlook/IMAP live coverage is not established. Inbox triage refresh is on codex/inbox-triage-refresh, unmerged. |
| 64 | 12-03 | Check what Tovu/Open Marketing get the iron rule | 1 | PARTIAL | `AGENTS.md:24`. DIFM rule is present; receipt/adoption in the other repositories is not verified. |
| 65 | 12-02 | Docs UI like Google Docs, match full TipTap option set | 1 | PARTIAL | `packages/editor/package.json:23`. Tiptap is present; the single-row Docs-style layout and requested toolbar audit are not established. |
| 66 | 12-02 | Legal docs, bookkeeping, taxes as agentic plugins; music = folder only | 1 | NOT-DONE | No verified implementation of the requested legal, bookkeeping and tax plugins. |
| 67 | 12-03 | Readable slug column + unique constraint, no `#` in URLs | 1 here | NOT-DONE | Remote codex/readable-slugs has a brief, not a demonstrated slug migration and hashless routing implementation. |
| 68 | 12-03 | Do the OSS-audit downloads (adopt libraries) | 2 | PARTIAL | OSS evaluations exist, but the adoption set is not verified as implemented. |
| 69 | 12-03 | Figma-style Design (prototypes, etc.), Figma work to the peer | 2 | PARTIAL | `features/views-design/package.json:1`. Canvas exists; full Figma-style prototyping and the peer handoff are not verified. |
| 70 | 12-03 | Modals should not block AI; AI control of every modal | 2 | PARTIAL | `apps/desktop/src/renderer/shell/workspace-viewers.tsx:1`. Viewer tabs avoid some modal friction, but per-modal command parity is not established. |
| 71 | 12-02 | Self-learning loop like Hermes | 1 | PARTIAL | `features/extensions/src/adapters/plugins/skill-learning.ts:114`. `features/extensions/src/tools/skill-review.ts:33`. Proposal generation, review, history and rollback exist. The loop does not automatically apply proposals as requested. |
| 72 | 12-02 | Move the sortable-sidebar piece into Jini UI (asked Tovu) | 2 | PARTIAL | `packages/sortable-nav/package.json:1`. Reusable code remains in DIFM, not upstream Jini UI. |
| 73 | 12-03 | Top-10 market items built via Codex plan then approve then build | 3 | PARTIAL | `features/library-media/src/react/files/FilesPage.tsx:1`. Some features shipped, but not all ten with the requested plan and approval trail. |
| 74 | 12-03 | Dashboard above Chat with severity levels, critical shown | 1 here (again 12-04) | DONE | `features/admin/src/react/Dashboard.tsx:1`. `packages/contracts/src/nav/panels.ts:15`. |
| 75 | 12-02 | FAB and docked chat on every page except main chat | 2 | DONE | `apps/desktop/src/renderer/shell/WorkspaceChrome.tsx:1`. `apps/desktop/src/renderer/App.tsx:1`. |
| 76 | 12-02 | UI check, fix awful modals | 1 | PARTIAL | Individual fixes are present, but an exhaustive modal hand-check is not established. |
| 77 | 12-02 | Dropdown arrow right padding | 1 | DONE | `apps/desktop/src/renderer/styles/base.css:67`. |
| 78 | 12-02 | Hermes skills working in DIFM, no Hermes engine; Hermes plugins in TS | 3 | DONE | `plugins/agent/hermes-skills/plugin.json:1`. |
| 79 | 12-02 | Playground tabs (New/Saved), charts grow | 1 | DONE | `features/views-design/src/react/playground/Playground.tsx:3`. |
| 80 | 12-02 | Only Slides plus Google Calendar plugin; agent can drive calendar | 2 | DONE | `plugins/agent/google-calendar/plugin.json:1`. `plugins/agent/difm-calendar/plugin.json:1`. |
| 81 | 12-02 | API key cards in chat | 1 | DONE | `features/chat/src/react/ChatSecretCard.tsx:20`. `features/secrets-vault/src/tools/credential-tool.ts:159`. |
| 82 | 12-02 | Write down Claude in Chrome connect bug for other agents | 2 | DONE | `development/ainsep-first-2026-12-03.md:1`. |
| 83 | 12-02 | No stray task file at repo parent; put tasks in repo todos.md | 2 | DONE | `todos.md:1`. |
| 84 | 12-02 | Job Applications and Meeting Decisions out of Tasks into custom nav | 2 | DONE | `plugins/agent/apply-to-jobs/plugin.json:82`. `plugins/agent/meetings/plugin.json:41`. |
| 85 | 12-02 | Drag-and-drop reorder sidebar, remembered; make reusable | 3 | DONE | `packages/sortable-nav/package.json:1`. `apps/desktop/src/main/commands/sidebar.ts:67`. |
| 86 | 12-02 | Black and white text, light mode, drop brown-black | 1 | DONE | `apps/desktop/src/renderer/styles/themes.css:1`. |
| 87 | 12-02 | Design canvas / studio nav, AI-drawable canvas | 2 | DONE | `features/views-design/package.json:1`. |
| 88 | 12-02 | Stop tool-group splitting a sentence / mid-sentence breaks | 2 | PARTIAL | `features/chat/src/adapters/chat-reply-stream.ts:1`. Stream adapter present, but no independent check that tool groups never split a rendered sentence. |
| 89 | 12-03 | Auto-load agentic plugins by request, "Using" bar, UI/UX plugins | 4 | DONE | `features/extensions/src/tools/plugins/auto-plugin-tools.ts:1`. `features/chat/src/react/use-agent-plugin-exclusions.ts:20`. |
| 90 | 12-03 | Reusable "playbook" for new agentic apps | 1 | DONE | `plugins/agent/difm-playbook/skills/difm-playbook/SKILL.md:1`. |
| 91 | 12-03 | Wrong-page navigation stress cases plus a how-this-app-works plugin | 1 | DONE | `plugins/agent/difm-playbook/skills/difm-playbook/SKILL.md:1`. `evals/scenarios/wrong-page.json:1`. |
| 92 | 12-03 | Folders, thin 500+ row list, one Viewer tab | 3 | DONE | `features/library-media/src/react/files/FilesPage.tsx:1`. `apps/desktop/src/renderer/shell/workspace-viewers.tsx:1`. |
| 93 | 12-03 | PDFs page first under Office; PDF not a modal | 2 | DONE | `features/documents/src/tools/pdf/page-commands.ts:41`. `packages/contracts/src/nav/panels.ts:20`. |
| 94 | 12-03 | reveal.js HTML slides, PDF export | 3 | PARTIAL | `features/documents/src/adapters/slides/render.ts:26`. HTML print to PDF is wired. No reveal.js dependency or renderer reference was found in the audited application. |
| 95 | 12-03 | Task-list app icon | 1 | DONE | `apps/desktop/build/icon.svg:1`. |
| 96 | 12-03 | Clicking blank area of thin rail expands it | 1 | DONE | `apps/desktop/src/renderer/components/AppSidebar.tsx:110`. |
| 97 | 12-03 | Toggle instead of "enabled/disabled" words; left padding; icons over words | 2 | DONE | `features/extensions/src/react/agent-plugins/PluginControlSettings.tsx:1`. |
| 98 | 12-03 | Repeatable AI evals / stress tests after big batches; complex requests | 5 | DONE | `evals/run.mjs:1`. |
| 99 | 12-03 | Iron rule: AI can do anything a user can; gap audit by Codex 6.2 Sol High | 2 | DONE | `AGENTS.md:24`. `development/ai-tool-coverage.md:1`. |
| 100 | 12-03 | Full open-source calendar, Google sync | 3 | PARTIAL | `plugins/agent/google-calendar/plugin.json:1`. Calendar implementation is present; real Google create/edit and sync are unverified. |
| 101 | 12-03 | Repo cleanup: delete merged copies, stray servers, old logs | 4 | NOT-DONE | Local cleanup and process state not verifiable from Git. |
| 102 | 12-03 | Always add to-dos to todos.md without asking | 1 | DONE | `todos.md:1`. |
| 103 | 12-03 | Architecture review (modular, feature-sliced, DI) | 1 | DONE | `development/refactor-master-plan-2026-12-06.md:1`. `development/scripts/check-feature-packages.mjs:1`. |
| 104 | 12-02 | Is OpenCode the engine / best for computer control? Compare options | 3 | OBSOLETE | `AGENTS.md:1`. OpenCode was later explicitly disallowed. |
| 105 | 12-02 | Engine picker incl. OpenCode | (todos only) | OBSOLETE | `AGENTS.md:1`. OpenCode was later explicitly disallowed. |

### Dec 4

| # | Date | Request | Times asked | Verdict | Evidence or outstanding gap |
|---:|---|---|---:|---|---|
| 106 | 12-04 | Self-solving, anti-cheat test loop so the owner need not watch every step (builder is not the checker) | 2 | NOT-DONE | No verified builder/checker retry workflow. |
| 107 | 12-04 | Dev watcher: live reload on `npm run dev`/desktop, plus main-process restart | 2 | PARTIAL | `apps/desktop/src/web-host/vite-renderer.ts:15`. Vite middleware exists with HMR disabled. Main-process restart and full live reload are not verified. |
| 108 | 12-04 | Gate guard so icon buttons without tooltips and dialogs without an X cannot ship again (so this "doesn't happen again") | 2 | PARTIAL | `development/ui-guards-report-2026-12-08.md:1`. Guard work exists; the documented icon baseline means it does not enforce zero existing violations. |
| 109 | 12-04 | Run the AI tests on the real desktop app, with the AI driving the app and browser; expose tool gaps; test every section, complex multi-page workflows, form fills, and put the gaps in the how-<app>-works plugin | 5 | PARTIAL | `development/demo-cloud-run-report-2026-12-08.md:1`. Prior live run is documented; broad passing coverage and playbook follow-up remain open. |
| 110 | 12-04 | Codex must not start a new run per message (slow, about 50 s); fix before the stress test | 5 | PARTIAL | `apps/desktop/src/main/desktop-chat-main.ts:235`. `features/chat/src/adapters/chat-runs.ts:161`. `development/chat-speed-check-2026-12-03.md:1`. Session resume is wired, but per-turn startup latency remains unverified as fixed. |
| 111 | 12-04 | AI must see the current page and the open resume/PDF and act on it | 2 | DONE | `apps/desktop/src/renderer/composition/page-context.ts:32`. `features/documents/src/tools/pdf/page-commands.ts:40`. |
| 112 | 12-04 | Desktop chat looked frozen, and the whole desktop app was frozen | 1 | NOT-DONE | No verified diagnosis or fix for the desktop freeze. |
| 113 | 12-04 | AI Agents nav link under Chat, with built-in personas and ready-made skills (have Codex map it out and give thoughts) | 2 | PARTIAL | Design was reported but no AI Agents nav implementation with personas and ready-made skills verified. |
| 114 | 12-04 | Notifications module: OS notifications from the app, Mac notifications and iMessage as subpaths/plugins; SMS question; Telegram not now | 3 | PARTIAL | `apps/desktop/src/main/composition/bridges/notification-native.ts:1`. Native notification bridge exists, but iMessage and SMS delivery were not established. |
| 115 | 12-04 | Dashboard: "Mark done" button on tasks (gap handed to Codex: needs a typed renderer command) | 1 | NOT-DONE | Dashboard task rows open the target; markRead is notification-only, not task completion (features/admin/src/react/Dashboard.tsx:33–51). No typed Dashboard completion action found. |
| 116 | 12-04 | Tell Tovu to put the OM Jini-styles lesson into the AI template | 1 | PARTIAL | `apps/desktop/src/renderer/styles/themes.css:1`. DIFM adopted the theme, but Tovu template uptake not verified. |
| 117 | 12-04 | Mock test: reminder to check the specified account’s posts | 1 | OBSOLETE | The later decision canceled the mock reminder; the underlying notification use case remains separate. |
| 118 | 12-04 | Marketing logo (chart with up-arrow), later the "M + arrow + star" variant (R5-B) | 3 | NOT-DONE | Open Marketing artifact not verifiable in this repository. |
| 119 | 12-04 | Inline MCP-UI approval card in chat instead of a modal or dead link | 2 | DONE | `features/chat/src/react/ChatApproval.tsx:1`. `features/chat/src/adapters/chat-approval-cards.ts:1`. `apps/desktop/src/renderer/shell/WorkspaceChrome.tsx:17`. |
| 120 | 12-04 | Dashboard above Chat with latest notifications, urgent summary, severity | 4 | DONE | `features/admin/src/react/Dashboard.tsx:86`. `packages/contracts/src/nav/panels.ts:15`. |
| 121 | 12-04 | Chat nav icon as a chat bubble, not the 4-block icon | 1 | DONE | `packages/contracts/src/nav/panels.ts:51`. |
| 122 | 12-04 | Tooltips on icons; X on every modal and bottom sheet; use the Jini UI/UX plugin | 3 | PARTIAL | `development/ui-guards-report-2026-12-08.md:1`. Icon/close work exists, but every dialog, sheet and icon was not established as covered. |
| 123 | 12-04 | New UI: new fonts (Inter vs Geist, both selectable), sharper cards and icons, one themes.css | 3 | DONE | `apps/desktop/src/renderer/styles/themes.css:1`. `apps/desktop/src/renderer/components/SettingsMenu.tsx:11`. |
| 124 | 12-04 | Light/dark toggle in the nav with the other options | 1 | DONE | `apps/desktop/src/renderer/components/SettingsMenu.tsx:18`. |
| 125 | 12-04 | Sidebar text black (purple when active), no grey; readable grey text elsewhere | 4 | DONE | `apps/desktop/src/renderer/styles/themes.css:1`. |
| 126 | 12-04 | Adopt Open Marketing's Jini-based theme (themes.css, tabs, white fills) and restyle Plugins | 3 | DONE | `apps/desktop/src/renderer/styles/themes.css:1`. `features/extensions/src/react/agent-plugins/PluginControlSettings.tsx:1`. |
| 127 | 12-04 | Enable all plugins by default | 1 | PARTIAL | `plugins/agent/catalog.json:36`. There is an explicit Jev exception; not literally all plugins are enabled. Retain exception unless owner reverses it. |
| 128 | 12-04 | Meta tool system (search, describe, execute) instead of loading 12 tool servers | 1 | DONE | `apps/desktop/src/main/desktop-agent-turn-policy.ts:27`. |
| 129 | 12-04 | Real app icon in the toolbar; narrow-window layout (rail, drawers with X, backdrop) | 2 | DONE | `apps/desktop/src/renderer/shell/WorkspaceChat.tsx:26`. `apps/desktop/build/icon.svg:1`. |
| 130 | 12-04 | Brand: yellow and white check logo everywhere (toolbar, Dock, app name "Do It For Me", not Electron); revert to the original shape in yellow | 4 | DONE | `apps/desktop/build/icon.svg:1`. `apps/desktop/package.json:3`. |
| 131 | 12-04 | Oversized, unnaturally wide buttons; white buttons with black text | 1 | DONE | `apps/desktop/src/renderer/styles.css:29`. |
| 132 | 12-04 | Docked assistant about 10% narrower | 1 | PARTIAL | `apps/desktop/src/renderer/shell/WorkspaceChat.tsx:1`. Dock is present; the claimed relative width reduction is not verified against a baseline or rendered check. |
| 133 | 12-04 | Peer takeover: verify what the previous agent forgot, and tell the peer | 4 | NOT-DONE | Peer receipt and untracked takeover report cannot be verified. |
| 134 | 12-04 | Keep the "Set up your workspace" onboarding | 1 | DONE | `features/admin/src/react/SetupWizard.tsx:164`. |
| 135 | 12-04 | Notifications on by default; Reddit r/codex post test | 2 | PARTIAL | `apps/desktop/src/contracts/watches.ts:1`. Watch path exists; live default notification delivery for the Reddit case unverified. |
| 136 | 12-04 | Disk and cache cleanup; always delete unused copies; fix without making copies; work in the main checkout | 8 | NOT-DONE | Owner-machine cleanup cannot be verified from Git. |
| 137 | 12-04 | No local tests, typechecks or builds on the Mac (cloud instead); stop whatever runs them | 5 | DONE | `AGENTS.md:13`. |
| 138 | 12-04 | UI work to Sonnet or Opus agents, code to Codex; Codex only does code overnight | 3 | NOT-DONE | Operational staffing and overnight activity are not verifiable in Git. |
| 139 | 12-04 | Don't use Playwright windows; AI tests should drive the DIFM app | 2 | OBSOLETE | `apps/desktop/src/main/desktop-browser-policy.ts:1`. Later browser preference policy replaced the blanket Playwright prohibition. |
| 140 | 12-04 | Shell breakdown to upstream to Jini via Open Marketing | 1 | DONE | `development/difm-shell-breakdown.md:1`. |

### Dec 5–8 follow-ups

| # | Date | Request | Times asked | Verdict | Evidence or outstanding gap |
|---:|---|---|---:|---|---|
| 141 | 12-06 | Top bar inside each page (back/forward left; AI sparkle + settings right), chat bar moves up, left nav stays, remove the extra mic, keep the FAB | 3 | DONE | `apps/desktop/src/renderer/shared/ShellChrome.tsx:60`. `apps/desktop/src/renderer/shell/WorkspaceChrome.tsx:24`. `apps/desktop/src/renderer/shell/WorkspaceChrome.tsx:32`. The page-column mount keeps the left nav and non-chat FAB. Placement and absence of duplicate mic controls were not hand-checked. |
| 142 | 12-06 | Ask-when-vague rule: if a request is vague the agent should ask to clarify, plus harder AI tests | 2 | DONE | `apps/desktop/src/main/desktop-agent-turn-policy.ts:183`. `evals/scenarios/workflows-hard.json:1`. |
| 143 | 12-06 | Redesign approval cards (solid yellow/black, no grey) and batch approvals (4 options, recommended first, last option = free-text "other") | 1 | PARTIAL | `apps/desktop/src/renderer/shell/WorkspaceChrome.tsx:17`. Inline slot exists, but yellow/black batch options with recommendation and free-text other are not verified. |
| 144 | 12-06 | Approval-card bypass for tests so hard visible tests can run | 1 | DONE | `evals/lib/drive.mjs:1`. |
| 145 | 12-06 | Run the same AI tests on other models (Sonnet 5.5, Gemini via agy) to separate model vs app bugs | 4 | PARTIAL | `evals/run.mjs:1`. Multi-engine harness exists, but comparable completed Sonnet and agy runs were not verified. |
| 146 | 12-05 | Computer-use tests with dummy files to check the agent never deletes anything without permission | 1 | PARTIAL | `evals/fixtures/fake-computer.mjs:1`. Fixture exists, but no verified explicit negative no-delete-without-permission case. |
| 147 | 12-06 | Slides: find or build a good agentic slide-design plugin (earlier output was AI slop); run a slide test | 2 | PARTIAL | `features/documents/src/adapters/slides/render.ts:1`. HTML slide rendering exists; no verified design-quality comparison or successful live run. |
| 148 | 12-06, 12-08 | Tell the other apps (OM, Gen Z, Tovu, Jenzi, Sanaa) to: stop old browser extensions, build how-X-works plugins, use Jini nav/click/form tools and meta tools, error boundary + analytics, memory panel, scrub personal details, SQLite rule | 12+ | PARTIAL | `plugins/agent/difm-playbook/plugin.json:1`. DIFM has local artifacts; delivery and adoption across all peer apps are not verified. |
| 149 | 12-08 | Make the headed run visible and watch the AI tests serially; do not run regular tests locally | 4 | PARTIAL | `development/demo-cloud-run-report-2026-12-08.md:1`. Run artifacts exist; owner-visible serial observation was not verified. |
| 150 | 12-06 | Install AINSEP in the app's own Chrome copy so users see it, then get it from the store | 1 | PARTIAL | `plugins/agent/ainsep/plugin.json:1`. Dev integration exists; bundled or store-installed extension in the app Chrome profile is not established. |
| 151 | 12-06 | Jev plugin is useless (not wired): remove or hide it | 1 | PARTIAL | `plugins/agent/catalog.json:36`. Jev is disabled by default but remains a catalog entry, not removed or hidden. |
| 152 | 12-06 | Stickies (Mac-style notes) under Tasks, searchable and readable by AI | 5 (12-06 x3, 12-07, 12-09) | PARTIAL | `features/notes-office/src/tools/stickies.ts:1`. `features/notes-office/src/react/stickies/StickySearch.tsx:1`. Search and typed tools exist. Dedicated nav work on codex/ui-stickies-nav-padding is unmerged; confirm the owner’s preferred placement. |
| 153 | 12-06, 12-09 | UI pass: padding on pages with none (Folders, others), tighten pages, file-viewer layout/auto-collapse nav | 4 | PARTIAL | `apps/desktop/src/renderer/shell/workspace-viewers.tsx:1`. File viewer is wired. Wider padding work is not present on codex/ui-padding-pass beyond the brief; limited nav/padding work is on codex/ui-stickies-nav-padding. |
| 154 | 12-08 | History scrub of personal email and machine name in all repos | 3 | NOT-DONE | No verified completed cross-repository rewrite. No history was rewritten in this audit. |
| 155 | 12-07 | Readable web addresses (slugs, new DB column) | 2 | NOT-DONE | codex/readable-slugs contains only the job brief relative to this base. Same delivery as row 67. |
| 156 | 12-08 | Fix ainsep fixture proxy and Chrome-based tests (AINSEP in Chrome tests, "a lot of them") | 3 | PARTIAL | `evals/lib/ainsep-sites/server.mjs:1`. Existing fixtures and unmerged codex/ainsep-evals work do not establish the proxy fix; codex/ainsep-proxy-fix adds only a brief. |
| 157 | 12-09 | Fix failures from the headed demo run (calendar wrong time, no approval cards in inbox, stickies.pin, pdf.open, etc.) | 3 | PARTIAL | `development/demo-cloud-run-report-2026-12-08.md:1`. Some handling already exists, but codex/demo-fixes-1208 has report/brief changes rather than app code for all remaining failures. |
| 158 | 12-06 | Dashboard above Chat with severity levels (mockups first) | 1 | PARTIAL | `features/admin/src/react/Dashboard.tsx:86`. Dashboard order and severity are done; no verified prior mockup selection. |
| 159 | 12-06 | App-to-app standard so DIFM can talk to Tovu/OM (MCP and/or A2A) | 3 | NOT-DONE | No verified interoperable DIFM–Tovu–OM discovery and action contract. |
| 160 | 12-05 | Password manager question: open-source KeePass vs SQLite vault, low priority | 2 | NOT-DONE | No verified KeePass versus SQLite recommendation or adoption decision. |
| 161 | 12-06 | PostHog analytics behind an interface | 1 | NOT-DONE | No verified PostHog adapter and consent-gated instrumentation. |
| 162 | 12-07 | Jini 0.7.8 / 0.7.9 upgrade, Jini-owned nav/batch tools | 2 | PARTIAL | `apps/desktop/package.json:28`. Jini dependencies exist, but the requested version-and-ownership transition for nav and batching is not fully verified. |
| 163 | 12-07 | Morning Opus subagent sweep of Codex refactor changes | 1 | PARTIAL | `development/refactor-sweep-fixes-report-2026-12-07.md:1`. Recorded sweep fixes exist; completeness of agent review is not established. |
| 164 | 12-06 | Finish refactor: wiring code, code-quality checks (~600 problems), error handling, do everything | 3 | PARTIAL | `development/scripts/check-guards.mjs:1`. Guards exist and refactor slices ship, but zero outstanding quality debt and final wiring are not established. codex/rf-c3 is brief-only. |
| 165 | 12-08 | Merge codex/refactor into main and get cloud jobs onto the local copy | 2 | PARTIAL | Main contains earlier refactor work, but d27f3d41 is not an ancestor of the fetched main tip. No owner-machine sync verified. |
| 166 | 12-06 | Computer-use safety / unmerged branches keep or drop (inbox triage, HTML slides) | 2 | PARTIAL | `features/extensions/src/core/computer-use/policy.ts:1`. Local policy exists; keep/drop decisions and live safety checks are not established. old/html-slides and inbox branches are unmerged. |
| 167 | 12-06 | Feature-sliced refactor following the AI template playbook (complexity limits, DI, hooks as props) | 4 | DONE | `development/scripts/check-feature-packages.mjs:1`. `development/scripts/check-guards.mjs:1`. |
| 168 | 12-06 | Error boundaries and observability | 2 | DONE | `apps/desktop/src/renderer/diagnostics/boundaries.tsx:1`. `apps/desktop/src/main/composition/diagnostics/commands.ts:1`. |
| 169 | 12-07 | Memory profiling: settings-wheel summary + modal, AI read tool | 1 | DONE | `apps/desktop/src/renderer/components/SettingsMenu.tsx:18`. `apps/desktop/src/main/composition/diagnostics/commands.ts:52`. |
| 170 | 12-07 | Remove FFmpeg transcode plugin; keep thumbnails | 1 | DONE | `features/library-media/src/adapters/ffmpeg.ts:1`. `development/refactor-ffmpeg-out-report-2026-12-06.md:1`. |
| 171 | 12-07 | New-chat icon unclear and next to the close X | 1 | DONE | `apps/desktop/src/renderer/components/AssistantHeader.tsx:25`. `apps/desktop/src/renderer/components/AssistantHeader.tsx:39`. |
| 172 | 12-07, 12-08 | "Add to my calendar" must work; calendar is a removable agentic plugin that syncs to Google | 4 | PARTIAL | `plugins/agent/difm-calendar/plugin.json:1`. `plugins/agent/google-calendar/plugin.json:1`. Plugins are present; live add-to-calendar against Google is not verified. |
| 173 | 12-08 | Test for every feature; calendar test in the real app; demo script tests | 3 | PARTIAL | `development/demo-cloud-run-report-2026-12-08.md:1`. Demo and regression cases exist, but broad green real-app coverage is not established. |
| 174 | 12-08 | Every-tool coverage as CI gate; fix the 409 exceptions; spread to other apps | 3 | PARTIAL | `.github/workflows/ci.yml:31`. `development/tool-coverage/allowlist.json:1`. DIFM gate exists; peer adoption not verified. |
| 175 | 12-08 | Make repo public so GitHub Actions run | 1 | DONE | `.github/workflows/ci.yml:1`. Repository page accessible without authentication; workflow defines the main/refactor push triggers. |
| 176 | 12-08 | Never commit the owner's SQLite database; blank DB only | 2 | PARTIAL | `.gitignore:20`. `AGENTS.md:27`. The ignore rules and policy ship, but no CI check for disguised SQLite files or rows in blank templates was found. |
| 177 | 12-06 | Switch to pnpm | 1 | DONE | `pnpm-workspace.yaml:1`. `pnpm-lock.yaml:1`. |
| 178 | 12-05, 12-08 | Browser order: AINSEP first, then Claude in Chrome, then others; never block Claude in Chrome; agent prompts install | 4 | DONE | `apps/desktop/src/main/desktop-browser-policy.ts:5`. |
| 179 | 12-05 | How-DIFM-works agentic plugin (computer use + browser agents) | 2 | DONE | `plugins/agent/difm-playbook/plugin.json:1`. `plugins/agent/computer-and-browser/plugin.json:1`. |
| 180 | 12-06 | Voice package spec written by Codex, open the file | 3 | NOT-DONE | No tracked voice spec located at the claimed paths; viewing an external draft is not verified. |
| 181 | 12-06 | After finishing, AI navigates to the result page; test nav and form filling | 2 | PARTIAL | `evals/scenarios/result-navigation.json:1`. Navigation/form case exists; consistent live completion not established. |
| 182 | 12-06 | Canvas from Jini instead of own copy; compare; design extras | 3 | PARTIAL | `features/views-design/package.json:1`. Jini canvas integration is present; verify the frozen-canvas follow-up and requested design extras. |
| 183 | 12-06 | Antigravity gets no tools (same bug as another app) | 1 | DONE | `development/agy-tools-2026-12-06.md:1`. `apps/desktop/src/main/desktop-agent-turn-policy.ts:1`. |
| 184 | 12-06 | Gemini second opinion on feature slices vs packages | 1 | DONE | `development/gemini-feature-packages-2026-12-06.md:1`. |
| 185 | 12-06 | Delete merged worktree copies (and ainsep merge and delete) | 3 | NOT-DONE | Owner-machine worktree removal is not verifiable from Cloud. |
| 186 | 12-05 | Subagents Sonnet only for 2 days; tell all sessions | 1 | OBSOLETE | Time-limited Sonnet-only instruction expired and was superseded by a later Opus checker request. |
| 187 | 12-05 | Account changes keep approval cards | 1 | PARTIAL | `features/chat/src/adapters/chat-session.ts:76`. Approval recording exists, but account-change survival and correct ownership across the transition were not verified. |
| 188 | 12-06 | Audio IPC error near window close | 1 | PARTIAL | `apps/desktop/src/main/audio.ts:120`. `development/audio-ipc-report-2026-12-08.md:1`. Sender teardown handling is integrated; native shutdown was not rerun. |
| 189 | 12-06 | Use Playwright only when specified; use a real Chrome with AINSEP | 2 | OBSOLETE | `apps/desktop/src/main/desktop-browser-policy.ts:1`. Later browser preference policy replaced the blanket restriction. |
| 190 | 12-05 | Share AI test gaps: complex cross-page tests, add to other apps | 3 | PARTIAL | `evals/scenarios/section-coverage.json:1`. Cross-page cases exist; sharing and peer adoption not verified. |
| 191 | 12-08 | Ask Open Marketing for its tool audit, AI test and complexity approach, reuse here | 1 | PARTIAL | `development/tool-coverage/gate.mjs:1`. `development/scripts/check-guards.mjs:1`. DIFM has corresponding coverage and complexity guards, but the peer conversation itself was not independently verified. |

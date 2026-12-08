# DoItForMe — session task list (2026-12-01)

Legend: [ ] todo · [~] in progress · [x] done

## CURRENT (Dec 8) — read this first
Everything from waves 1–3 is on main: command registry, AG-UI chat, key icon + keys modal, in-chat key cards, Page Builder, Office (Docs/Sheets/Slides), FAB + dock, Views, Playground tabs, Hermes memory/recall/triggers, channels (Slack/Discord/Signal/email/WhatsApp/Telegram), phone tasks, browser tab, voice, meetings, OCR, Home Assistant, setup wizard + backups, Trash, PDF signing, image/video/security plugins, computer use (Cua), browser-use + action modes, background plugin use in schedules/phone, English + Spanish.

### Running
- [x] tools job PUSHED 37ee652: 0 gaps across 331 routes; AI can change language/theme/notifications/sidebar; PDF signing stays owner-only; Codex empty-reply bug, mic moved next to Attach, sidebar groups verified.

### Next
- [x] Mac app rebuilt; packaged app crashed at startup (main imported renderer files that the renderer build deleted). Fixed build order. Launch check with throwaway data: wizard, Chat, Tasks, Docs, Sheets, Library, Schedules, Trash, Settings open, 0 page errors. dmg: DoItForMe-release/apps/desktop/release/.
- [ ] Proper fix: move modules main imports from src/renderer (routes, panels, i18n catalogs) into src/contracts or a shared folder.

### Open
- [ ] SELF-LEARNING loop like Hermes (owner, Dec 2): after-turn background review saves facts and creates/patches skills from successes and corrections, plus a curator (archive/merge, backups, report). Learned things apply AUTOMATICALLY (user does no work), but a sidebar "Learning" page shows the live feed with source chat, diff, edit and undo, so a wrong lesson can be fixed. Design of the review/correct UX still TBD: figure out later.
- [ ] LIVE browser/computer use: decided Chrome tab (default) + browser-use 0.11.13 (isolated, optional) and Cua Driver 0.71.1 behind ComputerUseProvider (UI-TARS stub). Code and install prompts shipped, but nothing has been downloaded or run for real yet. Needs a live install + real task, and macOS Accessibility/Screen Recording grants from the owner.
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
- [ ] Stray dev server PID 9536 on port 5190 (owner can `kill 9536`).

### Tool behavior coverage debt

- [ ] Replace each exact exception in `development/tool-coverage/allowlist.json` with a passing assertion of its real result or durable receipt. Remove the corresponding entry in the same change. Prioritize the demo flow gaps, then shared tool and plugin paths.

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

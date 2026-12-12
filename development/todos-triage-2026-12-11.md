# To-do triage · 2026-12-11

**140 items reviewed** · 54 open (20 outside the listed branches, 34 overlapping) · 50 done · 21 stale · 15 duplicates

Start with [the ranked briefs](#ranked-briefs) for independent work. Skip DONE rows even if the checkbox or a branch description still requests the fix. For example, L27, L50, L82 and L83 already have header, font, task search and active-document changes. L131 has no remaining allowlist entries.

## Reading the audit

Each L number points to [the original checklist at 386a4552](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md). This freezes line numbers before any coordinator edits. Rows follow source order. Mixed items stay OPEN for a specific remaining outcome, including an explicitly requested check. DONE means implementation or the requested check is evidenced. STALE marks superseded directions or work outside this tree. DUPLICATE points to the canonical rows.

Sizes estimate remaining effort. **S** is a bounded check or narrow fix, **M** spans several paths or states, and **L** requires design or cross-system work. File paths identify starting points. Directory references denote a whole subsystem. Overlap includes shared files and the stated scope even if the branch has yet to implement it. None means no identified conflict for the stated work. Recheck before dispatch.

| Branch | Compared scope | Tip |
|---|---|---|
| n1-signing | PDF setup, dates, revision handling | `5e37a564` |
| n2-chatui | Chat controls, picker, font, expiry, goals, learning | `6750524a` |
| n3-aitools | Doc and task reads, startup gate, tool guidance | `e037aaa4` |
| n4-agentneedsperson | Initiator and delegated approval checks | `124fc061` |
| n5-ui-pass | Page width, gutters, shared styles | `6ddcda53` |
| n6-usage-notes | Catalog notes, discovery and examples | `bbe31587` |
| n7-schedule-browser | Saved grants and scheduled Chrome | `0439fdb2` |
| n8-coverage-debt | Behavior exceptions and inventory | `fb6f881d` |
| n9-rolling-backups | Backup retention, startup, scheduling and settings | `8994af4a` |
| n10-coverage-baseline | Coverage baseline | Scope only, no matching remote ref |

All branch names use the `codex/` prefix. The audit compared the source tree with reachable history, checked 27 merged PRs targeting main and compared published branch changes from their merge bases. Unmerged changes do not close a row. PR numbers refer to this repository. Older direct integrations have commit references instead.

## Checklist

| Line | Item | Status | Size | Overlap | Evidence or remaining work |
|---|---|---|---|---|---|
| [L9](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L9) | Use available detail width | **OPEN** | M | n5 | Detail layouts still inherit page width limits. n5 removes them and bounds prose separately.<br>`apps/desktop/src/renderer/pages/pages.css`, `features/tasks/src/react/board/tasks.css` |
| [L10](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L10) | Consistent page padding | **OPEN** | M | n5 | `81f580c9` installed tokens. Page gutters and card insets still vary across feature sheets.<br>`apps/desktop/src/renderer/styles/themes.css`, `apps/desktop/src/renderer/styles.css`, `features/notes-office/src/react/office.css` |
| [L11](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L11) | Verify merged layout | **OPEN** | S | n5 | Older screenshots predate the n5 width change. Compare the same detail route and viewport on the integrated build.<br>`apps/desktop/src/renderer/pages/pages.css`, `development/ui-padding-pass-report-2026-12-08.md` |
| [L14](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L14) | Demo reliability | **OPEN** | M | n3, n6, n8, n10 | Skip scenario creation and outcome scoring (#35). Assign repeat runs and close remaining failed outcomes. A runner and passing deterministic coverage cannot establish live reliability.<br>`evals/scenarios/demo-script-02-office.json`, `evals/lib/efficiency.mjs`, `development/demo-audit-2026-12-08.md` |
| [L15](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L15) | Inter-app access | **OPEN** | L | n3, n4, n6 | The chat host and scoped command surface exist. No agreed, documented discovery and consent contract for peer apps was found.<br>`apps/desktop/src/main/composition/transport/`, `apps/desktop/src/web-host/chat-http.ts`, `apps/desktop/src/main/commands/mcp.ts` |
| [L25](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L25) | Tool ranking | **DONE** | — | — | `57d3c957` and #24. `apps/desktop/src/main/commands/search-store.ts` now uses the published SQLite factory. `fd3428f6` compares rankers on equal scopes. |
| [L27](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L27) | New chat and close controls | **DONE** | — | — | `a0cc5d89` separated targets and added a translated bubble-plus. `development/refactor-owner-fixes-report-2026-12-07.md` records hits at 1160 px. Skip this part of n2. |
| [L28](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L28) | Calendar from plain chat | **OPEN** | S | None | `2789b931` repaired discovery and cold grants. `853ae806` made events local and #31–32 test local results. Verify a real chat saves the intended local time after reload. The original trace and live connection were not established by fixture runs.<br>`evals/scenarios/calendar-plain-chat.json`, `evals/scenarios/calendar.json`, `plugins/agent/difm-calendar/src/react/calendar-page.tsx` |
| [L34](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L34) | Audio errors at close | **DONE** | — | — | `3e1e34d7` cancels pending requests with the window lifetime. `2cf56894` records reproduction and genuine failure handling. |
| [L35](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L35) | Dashboard above chat | **DONE** | — | — | `a6125f9f` and `features/admin/src/react/Dashboard.tsx` show urgent notifications, severity and waiting approvals. `apps/desktop/src/renderer/nav/nav-model.test.ts` orders it first. Mockups are superseded. |
| [L39](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L39) | Live development reload | **DONE** | — | — | `86764422` includes conditional HMR in `apps/desktop/src/web-host/vite-renderer.ts` and main restart via `apps/desktop/scripts/dev-restart.ts`. |
| [L40](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L40) | Four UI guards | **DONE** | — | — | `69dfdc91` and `development/ui-guards-report-2026-12-08.md` cover translated icons, dialog close controls, MIME and literal colors with ratchet fixtures. |
| [L41](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L41) | Independent daily checks | **OPEN** | L | None | Scripted journeys exist. Separate protected checking, daily reporting and authorization remain outstanding. Keep automation off pending approval.<br>`journeys/run.mjs`, `.github/workflows/`, `AGENTS.md` |
| [L42](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L42) | Remaining theme migration | **OPEN** | M | n5 | `cfc15a25` updated the style guide. Complete the cross-page control and token review including Sheets, extensions, secrets and Trash.<br>`features/documents/src/react/slides/slides.css`, `features/notes-office/src/react/office.css`, `features/library-media/src/react/files/files.css`, `features/messaging-notify/src/react/notifications/notifications.css` |
| [L43](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L43) | Floating sticky windows | **OPEN** | S | None | Only the native pin and floating checks remain. `71618512` fixed both Library summaries and `a0cc5d89` fixed the history target.<br>`apps/desktop/src/main/stickies/windows.ts`, `features/notes-office/src/react/stickies/StickyWindow.tsx`, `development/stickies-handcheck-2026-12-06.md` |
| [L48](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L48) | Switchable design systems | **OPEN** | L | n2, n5 | The installed theme and mode choices do not provide selectable theme packs, upload and accent persistence.<br>`apps/desktop/src/renderer/theme/difm-theme.ts`, `apps/desktop/src/renderer/components/ThemePicker.tsx`, `features/admin/src/react/Settings.tsx` |
| [L49](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L49) | Light and dark sweep | **OPEN** | M | n5 | The accent changed in `13af803f`. Token checks still allow legacy sites and cannot verify contrast across all pages.<br>`apps/desktop/src/renderer/styles/themes.css`, `development/ui-guards-report-2026-12-08.md` |
| [L50](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L50) | Persist interface font | **DONE** | — | — | `cfc15a25` and `apps/desktop/src/renderer/hooks/use-interface-preferences.ts` load display.font and save changes. Session storage seeds legacy values only. Skip the original request in n2. |
| [L51](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L51) | Other product logo | **STALE** | — | — | Brand direction belongs to a separate product. No change here. |
| [L52](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L52) | Native confirmation fallbacks | **OPEN** | M | n4, n7 | Native prompts remain. Trace an interactive call and a missing or expired chat per surface to exclude duplicate prompts. The old router path moved.<br>`apps/desktop/src/main/browser-tab/wiring.ts`, `apps/desktop/src/main/external-mcp-confirmation.ts`, `apps/desktop/src/main/computer-use/native-controls.ts` |
| [L53](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L53) | Review decisions and desktop checks | **OPEN** | S | n8, n10 | Dashboard shipped at L35. Confirm coverage-map ownership and finish native checks beyond browser evidence.<br>`development/refactor-finish-plan-2026-12-07.md`, `development/refactor-owner-fixes-report-2026-12-07.md` |
| [L57](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L57) | Local branch cleanup | **STALE** | — | — | The decision concerns unpushed local refs outside this checkout. A missing remote cannot establish safe deletion. |
| [L60](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L60) | Recovery and reporting | **DONE** | — | — | `apps/desktop/src/renderer/diagnostics/boundaries.tsx` and `apps/desktop/src/main/composition/diagnostics/commands.ts` implement recovery, lookup and test incidents. See `development/refactor-observability-report-2026-12-06.md` and #29. |
| [L68](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L68) | Memory breakdown | **DONE** | — | — | `3cd7606c` added process sampling, `features/admin/src/react/MemoryUsage.tsx` and diagnostics.memory.get in `apps/desktop/src/main/composition/diagnostics/commands.ts`. |
| [L75](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L75) | Optional analytics provider | **OPEN** | M | None | #29 added local traces only. Consent policy is pending. Keep third-party collection disabled and provider code outside core.<br>`apps/desktop/src/main/composition/diagnostics/reporter.ts`, `plugins/agent/catalog.json` |
| [L76](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L76) | Main imports of UI code | **DONE** | — | — | `apps/desktop/src/main/route-addresses.ts` uses shared contracts. The main and web-host production trees have no remaining direct renderer imports in this scan. `apps/desktop/src/main/chat-surfaces.test.ts` is test-only. |
| [L79](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L79) | Learning and curation | **OPEN** | L | n2 | #28 delivers reviewed memory and editable history. Finish coordinated skill patching, curation, recovery and reporting without duplicating Undo.<br>`features/learning/src/adapters/service.ts`, `features/extensions/src/adapters/plugins/skill-learning.ts`, `development/learning-report-2026-12-10.md` |
| [L80](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L80) | Native control smoke check | **OPEN** | M | None | `6565e82f` shipped adapters. Prior checks used placeholders. Verify optional installs, native permissions, real isolated operation and Stop on a consenting desktop.<br>`apps/desktop/src/main/action-modes/runtimes.ts`, `apps/desktop/src/main/computer-use/native-controls.ts`, `development/actmodes-2026-12-08.md` |
| [L81](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L81) | Cited research documents | **OPEN** | M | None | `b663afad` supports cited Docs. Verify link coverage, weak-source warnings and that the judge sees Sources. Preserve the pending-review safeguard in `features/notes-office/src/tools/document.ts`.<br>`evals/scenarios/research-doc.json`, `evals/lib/judge.mjs`, `packages/editor/src/document.tsx` |
| [L82](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L82) | Action Items and phone review | **OPEN** | M | n3, n7 | Skip query, total, CSV and refresh hints (`cfc15a25`). Recheck same-chat source eligibility, weekly input and phone stop, approve and deny. Coordinate task and background checks.<br>`features/tasks/src/tools/action-sources.ts`, `features/tasks/src/tools/records.ts`, `features/chat/src/adapters/phone-reviews.ts` |
| [L83](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L83) | Slides export from chat | **OPEN** | M | None | Skip n3’s same-run Doc issue (`cfc15a25`). A draft disables export. The check needed a return to Chat after deck navigation. Explain the lock and verify export without leaving chat.<br>`features/documents/src/react/slides/DeckEditor.tsx`, `features/documents/src/react/slides/chat-deck.ts`, `evals/scenarios/slides.json` |
| [L84](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L84) | Priority and Doc first calls | **DONE** | — | — | `features/tasks/src/tools/records.ts` supports priority. `cfc15a25` fixed active reads. `features/notes-office/src/tools/document.ts` permits explicit same-turn saves and intentionally requires review of older suggestions. |
| [L85](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L85) | Calendar editor polish | **OPEN** | M | n5 | The local plugin replaced the old provider. Recheck docked clipping, notice persistence, all-day round trips and editor navigation on the new UI.<br>`plugins/agent/difm-calendar/src/react/editor.tsx`, `plugins/agent/difm-calendar/src/react/calendar.css`, `plugins/agent/difm-calendar/src/react/grid.tsx` |
| [L86](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L86) | Office export check | **DONE** | — | — | `d3a3026f` and `development/office-export-2026-12-02.md` record gates, file inspection and both engines in main and dock. The documented residuals are at L83. |
| [L87](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L87) | Sidebar mutation during review | **OPEN** | M | n2, n4, n5 | `6729bfbb` scoped approval revisions to the target. Investigate the unexplained sidebar move separately using input-event evidence. PDF layout moved to a sheet at L171.<br>`apps/desktop/src/main/commands/sidebar.ts`, `packages/commands/src/index.ts`, `apps/desktop/src/renderer/hooks/use-interface-preferences.ts` |
| [L88](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L88) | New-match alerts to phone | **OPEN** | L | n7 | #6 deduplicates feed IDs. Verify authenticated social reads, durable match history and one delivery per new match across restart.<br>`features/tasks/src/tools/watch.ts`, `features/tasks/src/tools/schedules.ts`, `features/messaging-notify/src/adapters/messaging-notifications.ts` |
| [L90](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L90) | Unsettled policy choices | **OPEN** | S | n2, n7 | Dashboard and #35 scoring supersede part of the list. Confirm smoke scope, provider and account choices. Local cleanup needs separate context.<br>`evals/lib/efficiency.mjs`, `plugins/agent/image-gen/plugin.json`, `development/demo-audit-2026-12-08.md` |
| [L91](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L91) | Historical staffing sequence | **STALE** | — | — | This is coordination guidance for a past batch. AGENTS.md now records who may start live evaluations. |
| [L92](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L92) | Approval on direct actions | **DONE** | — | — | `6729bfbb` and `packages/commands/src/index.ts` skip ordinary renderer calls unless explicitly reviewable. `features/documents/src/tools/pdf/signing-commands.ts` exposes removal. n4 concerns delegated person checks. |
| [L93](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L93) | Feature migration | **DONE** | — | — | `88093ad5` integrates the sliced app. `features/README.md` and `apps/desktop/src/main/composition/slices/` describe and assemble the resulting boundaries. |
| [L94](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L94) | PDF OCR and page operations | **DONE** | — | — | #26 (`6b3ce883`) adds OCR fallback, page images, rotate and reorder. Compression, redaction and annotation were conditional future requests. |
| [L95](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L95) | Automatic plugin exclusions | **OPEN** | M | None | `bbedc570` addressed irrelevant activation. #20 retired Design. Check first-load exclusion and the restored Using strip, preserving explicitly disabled plugins.<br>`features/chat/src/react/use-agent-plugin-exclusions.ts`, `features/extensions/src/adapters/plugins/auto-plugin-runs.ts`, `evals/scenarios/agent-plugins.json` |
| [L96](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L96) | Idle display traffic | **DONE** | — | — | `a96f975a` stopped repeated sidebar reads. `apps/desktop/src/renderer/hooks/use-interface-preferences.ts` memoizes the order port and refreshes on display change. |
| [L97](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L97) | Signing controls and assistant access | **DONE** | — | — | #13 and #14 ship a single sheet, signer and field updates, blank lookup and reviewed batch signing. `development/handchecks/owner-bugs-1-2026-12-09.md` records real forms. Remaining journey coverage is L168. |
| [L98](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L98) | Feature folders | **DUPLICATE** | — | — | See L93. |
| [L99](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L99) | Registry gap follow-through | **OPEN** | M | n2, n3, n4, n6, n8, n10 | `0c3a591f` shipped the gate and #30 improved input feedback. Reconcile remaining human-only and UI-only gaps with executable outcomes before closing the audit.<br>`development/ai-tool-gap-findings.md`, `development/parity/route-tool-parity.json`, `apps/desktop/src/main/commands/mcp.ts` |
| [L100](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L100) | Sign with a saved mark | **DONE** | — | — | #13 and `features/documents/src/tools/pdf/signing-batch-commands.ts` deliver placement review, one approval and a separate signed copy via pdf.fill_and_sign. Certificate behavior follows L161. |
| [L101](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L101) | Earlier eval failures | **OPEN** | L | n3, n6, n8 | Skip skill creation (`4033b2b0`), rename (`591996fa`), exports (`e457f725`) and relative task filters. Recheck fresh-profile evidence, scoped files, login setup, international weather, bindings and split replies.<br>`evals/scenarios/first-call.json`, `evals/scenarios/views.json`, `evals/scenarios/secrets.json`, `plugins/agent/weather/plugin.json` |
| [L102](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L102) | Dialog parity and prefill | **OPEN** | L | n2, n3, n4, n7, n8 | Route classification does not inventory each dialog field. No general ui.open prefill contract or complete modal-to-command guard was found.<br>`development/parity/route-tool-parity.json`, `apps/desktop/src/main/commands/page-controls.ts`, `apps/desktop/src/renderer/components/CommandPrompts.tsx` |
| [L104](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L104) | Old architecture measurements | **STALE** | — | — | The flat root, test counts and missing ledger predate the split at L93, `apps/desktop/src/main/app-storage-migrations.ts` and the refactor guards. Recount before opening new debt. |
| [L105](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L105) | Placement guidance | **STALE** | — | — | This sets boundaries for future plugins and music storage. It requests no current implementation. |
| [L106](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L106) | Portable Docs editing | **OPEN** | L | None | `78ef9e4a` and current extensions cover many formatting controls. Audit the remaining URL image, video and mention gaps with export fallbacks.<br>`packages/editor/src/document.tsx`, `packages/editor/src/toolbar.tsx`, `packages/editor/src/images.tsx` |
| [L107](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L107) | Stress follow-ups | **OPEN** | L | n2, n3, n4 | `ba9a2508` instruments startup. `5f7ed138` exposes history. Skip Office exports and rename. Measure cold starts and recheck generated bindings, image edits, login discovery, candidate badges and expiry feedback. See L87 for reorder.<br>`evals/scenarios/codex-startup.json`, `evals/scenarios/views.json`, `evals/scenarios/media.json`, `evals/scenarios/approval-bugs.json` |
| [L108](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L108) | Design markup and canvas | **STALE** | — | — | #20 removed the Design page. Its old drawing defects no longer have a surface here. |
| [L109](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L109) | Remeasure tool loops | **OPEN** | S | None | The report ends before the final four reruns. A compact plugin.list exists but the recorded large call count predates it.<br>`development/tool-errors-2026-12-02.md`, `evals/scenarios/agent-plugins.json`, `evals/lib/invoke-metrics.mjs` |
| [L111](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L111) | Readable path routing | **OPEN** | L | None | Slug lookup shipped. Hash translation remains. Browser deep refresh, desktop protocol handling and old-link compatibility still need a coordinated migration.<br>`apps/desktop/src/main/route-addresses.ts`, `apps/desktop/src/main/window.ts`, `apps/desktop/src/web-host/http-server.ts`, `apps/desktop/src/renderer/page-history.ts` |
| [L112](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L112) | Upgrade to 0.7.5 | **STALE** | — | — | #24 already pins 0.7.12. The earlier version target is obsolete. |
| [L113](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L113) | Data-driven stress harness | **DONE** | — | — | `4777d762`, `9eecc266` and #35 provide seeded cases, wrong-page and Files scenarios, outcome and efficiency checks. See `evals/run.mjs` and `evals/lib/report.mjs`. |
| [L114](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L114) | Dependency adoption review | **OPEN** | L | n1, n3, n5, n7 | `81f580c9` adopted shared styling. The proposed editor, scheduling and rendering dependency list exceeds current manifests. Check licenses, need and footprint before individual migrations.<br>`package.json`, `packages/editor/package.json`, `packages/pdf/package.json`, `features/tasks/package.json` |
| [L115](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L115) | Live computer driver install | **DUPLICATE** | — | — | See L80. |
| [L116](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L116) | Media provider sign-in | **OPEN** | S | None | `7d114ed4` added OAuth. A completed live connect and reconnect check is still undocumented.<br>`plugins/agent/higgsfield/plugin.json`, `plugins/agent/higgsfield/server.mjs`, `features/extensions/src/adapters/plugins/setup-status.ts` |
| [L118](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L118) | Remaining locales | **DUPLICATE** | — | — | See L134. |
| [L119](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L119) | Request run-scoped engine tools | **STALE** | — | — | `development/agy-tools-2026-12-06.md` documents the scoped bridge. `apps/desktop/src/main/desktop-agent-turn-policy.ts` still restricts profiles. Schedule capability verification belongs at L139. |
| [L120](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L120) | Packaged desktop smoke | **OPEN** | M | n9 | L80 covers optional runtimes. A packaged launch and persistence check is distinct from the dev-host integration in `2fb94e9a`.<br>`apps/desktop/package.json`, `apps/desktop/src/main/window.ts`, `apps/desktop/src/main/index.ts` |
| [L121](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L121) | Chat history and picker rollup | **DUPLICATE** | — | — | See L148, L149, L151. |
| [L122](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L122) | UI polish rollup | **DUPLICATE** | — | — | See L187, L188, L190, L10, L42, L49. |
| [L123](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L123) | Use-case coverage rollup | **DUPLICATE** | — | — | See L142, L202. |
| [L124](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L124) | Plugin maintenance rollup | **DUPLICATE** | — | — | See L203, L204, L214. |
| [L125](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L125) | Real-task run | **DUPLICATE** | — | — | See L182. |
| [L126](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L126) | Decision rollup | **DUPLICATE** | — | — | See L194, L195, L196, L197. |
| [L127](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L127) | Observability backlog | **DUPLICATE** | — | — | See L200. |
| [L131](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L131) | Behavior exceptions | **DONE** | — | — | `development/tool-coverage/allowlist.json` is empty at main. `a1e0c5b8` records the inventory closeout. Skip implementation. n8 tracks the checklist. |
| [L133](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L133) | Deferred batch | **DUPLICATE** | — | — | See L134, L137, L138, L139. |
| [L134](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L134) | Twenty remaining translations | **OPEN** | L | n2 | Only English and Spanish are exposed on main. Reconcile the saved translation work, catalog drift and right-to-left support before enabling each locale.<br>`apps/desktop/src/renderer/i18n/locales.ts`, `apps/desktop/src/renderer/i18n/dictionaries.ts`, `apps/desktop/src/contracts/app-data.ts` |
| [L135](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L135) | Old dev process | **STALE** | — | — | A historical PID is machine-specific and recyclable. It identifies no current repo work. |
| [L136](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L136) | Local branch recovery | **STALE** | — | — | The item itself records backup and reset as completed. Local refs are outside the public tree. |
| [L137](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L137) | Action modes | **DONE** | — | — | `6565e82f` and `development/actmodes-2026-12-08.md` cover optional installs, routing order, settings, banners and Stop. Live checks are L80. |
| [L138](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L138) | Isolated browser provider | **DONE** | — | — | `6565e82f` added the provider and `apps/desktop/src/main/action-modes/runtimes.ts` supplies optional runtime support. L80 tracks installation evidence. |
| [L139](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L139) | Background plugin matrix | **OPEN** | M | n1, n7 | `8f6d6eb9` added schedule controls. Profile-specific permissions still need a scheduled and phone capability matrix with safe denied cases.<br>`apps/desktop/src/main/desktop-agent-turn-policy.ts`, `features/tasks/src/tools/schedules.ts`, `features/chat/src/adapters/phone-chat.ts`, `development/hermes-wave1-cloud-2026-12-01.md` |
| [L140](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L140) | Translation job | **DUPLICATE** | — | — | See L134. |
| [L141](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L141) | Always-on phone service | **OPEN** | L | None | `c719d12c` and `d68ff69a` shipped channels and paired results. Desktop residency alone cannot receive work while the computer is off. Scope an opt-in remote host.<br>`features/chat/src/adapters/phone-run-store.ts`, `features/chat/src/adapters/phone-chat.ts`, `features/messaging-notify/src/adapters/messaging-webhook.ts`, `apps/desktop/src/main/background-residency.ts` |
| [L142](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L142) | Use-case coverage index | **OPEN** | M | None | #34 supplies verified source files. No complete mapping of the research set to jobs, results and owners by role was found.<br>`development/ai-tool-coverage.md`, `development/test-library/`, `development/hermes-wave1-cloud-2026-12-01.md` |
| [L143](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L143) | Prefer cloud work | **STALE** | — | — | AGENTS.md already distinguishes cloud checks and host-only exceptions. This is a scheduling preference. |
| [L145](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L145) | Messaging gateways and approved send | **DONE** | — | — | `2c9db06f` added WhatsApp and reviewed sends. `d22b2507` added incoming paired tasks. |
| [L148](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L148) | Clipped history drawer | **DONE** | — | — | `d3833a91` made history responsive. `a0cc5d89` and the owner-fixes report verify independent close and creation targets. |
| [L149](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L149) | Persistent, searchable chats | **DONE** | — | — | `features/chat/src/adapters/chat-database.ts` opens stored conversations and binds search. `features/chat/src/react/PastChats.tsx` renders history and matching messages. Pinning can affect order. |
| [L150](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L150) | Retired engine model default | **STALE** | — | — | AGENTS.md excludes that engine. n2 changes the picker. Do not revive an unsupported default from this request. |
| [L151](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L151) | Supported engine picker | **OPEN** | M | n2 | Check filtering in both pickers against AGENTS.md and verify a live agy turn. Resolve n2’s extra provider option before merge.<br>`features/chat/src/react/use-agent-picker.ts`, `features/chat/src/adapters/desktop-agent-inventory.ts`, `apps/desktop/src/main/commands/gemini-tools.ts` |
| [L152](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L152) | Retired engine latency | **STALE** | — | — | The engine is outside the allowed set in AGENTS.md. Current startup checks belong at L107. |
| [L155](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L155) | Delete a placed field | **DONE** | — | — | `2d9512d7` added direct removal and undo. `features/documents/src/tools/pdf/signing-autofill.test.ts` checks exact restoration and newer revisions. |
| [L156](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L156) | Find completed downloads | **DONE** | — | — | #14 centralizes default destination, reveal and folder action in `apps/desktop/src/main/downloads.ts`. `apps/desktop/src/main/downloads.test.ts` verifies collision-safe saves and reveal. |
| [L157](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L157) | Double download confirmation | **DONE** | — | — | `2d9512d7` and `apps/desktop/src/main/downloads.test.ts` count exactly one chat approval. `development/codex-jobs/owner-bugs-1-1209-report.md` explains the second prompt. Expired cards are a separate retry issue. |
| [L158](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L158) | Actionable signing errors | **OPEN** | M | n1 | #14 replaced opaque incidents and `e8a20c77` distinguishes finalized drafts. Close the remaining invalid-date versus stale-revision precedence and corrected retry case from #17.<br>`features/documents/src/tools/pdf/signing-batch-commands.ts`, `features/documents/src/tools/pdf/signing-autofill.test.ts` |
| [L159](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L159) | Flexible signing dates | **DONE** | — | — | `2d9512d7` and `features/documents/src/tools/pdf/signing-autofill.test.ts` cover clear formats, impossible dates and locale fallback. L158 covers error ordering. |
| [L160](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L160) | Text on printed blanks | **DONE** | — | — | #14 introduced blank IDs. `features/documents/src/tools/pdf/signing-autofill.test.ts` checks a 1–2 point baseline offset and #16 avoids printed labels. |
| [L161](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L161) | Optional certificate | **DONE** | — | — | #14 and `features/documents/src/tools/pdf/signing-schemas.ts` make the page opt-in. The owner-bugs-1 hand-check confirms unchanged page count by default. |
| [L162](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L162) | Scheduled browser policy | **OPEN** | M | n1, n7 | `80ddae64` added saved modes. Finish enforcement for scheduled Chrome calls and fallback across providers, especially read-only tab ownership and denied actions.<br>`features/tasks/src/react/schedule/BrowserAccessField.tsx`, `apps/desktop/src/main/background-browser.ts`, `apps/desktop/src/main/desktop-agent-turn-policy.ts` |
| [L163](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L163) | Batch approval card | **DONE** | — | — | `80ddae64` implements selection and chat grants in `features/chat/src/adapters/chat-approval-cards.ts` and `features/chat/src/adapters/chat-approval-grants.ts`. `plugins/agent/ainsep/catalog.mts` exempts reads. |
| [L164](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L164) | Complete flat and native forms | **OPEN** | M | n1 | #14 supports placements and form values. #16 improves labels. Verify first-time signature setup, then non-signature completion in one reviewed pass without asking for manual transcription.<br>`features/documents/src/tools/pdf/signing-batch-commands.ts`, `features/documents/src/tools/pdf/signing-questions.ts`, `development/pdf-tests/run.mjs` |
| [L165](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L165) | Return to viewer origin | **DONE** | — | — | #14 fixed return behavior. `b6faa486` removed the redundant arrow and `34e5dddf` added history navigation. |
| [L168](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L168) | Paired signing test sets | **OPEN** | M | n1 | #17 adds geometry checks and the eval checks hashes. Complete the manual move, resize, delete and reopen assertions against the same blank fixtures. Use synthetic values only.<br>`evals/scenarios/pdf-signing-autofill.json`, `journeys/sections.mjs`, `development/pdf-tests/run.mjs` |
| [L171](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L171) | Viewer at high zoom | **OPEN** | S | n1, n5 | #13 replaced the width-consuming panel with a sheet. Missing paired 125% and 150% captures and explicit right-edge scroll verification.<br>`features/documents/src/react/pdf/pdf.css`, `features/documents/src/react/pdf/PdfViewer.tsx`, `development/codex-jobs/pdf-autofill-1209-report.md` |
| [L172](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L172) | Fill placed text and dates | **DONE** | — | — | #13 adds reviewed pdf.fill_fields. `features/documents/src/tools/pdf/signing-autofill.test.ts` checks normalized values, atomic writes and undo. |
| [L173](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L173) | Continuous PDF pages | **DONE** | — | — | `6022fc9b` and `features/documents/src/react/pdf/scroll-pages.ts` implement continuous page tracking with viewport rendering. |
| [L174](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L174) | Readable fields and one panel | **DONE** | — | — | #13 consolidates the sheet. `9d715b96` adds readable review labels for native fields. |
| [L175](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L175) | Signing gestures and live fields | **DONE** | — | — | `6022fc9b` separates drag grips and renders native widgets. `features/documents/src/tools/pdf/signing-autofill.test.ts` checks returned revisions after movement and resizing. |
| [L176](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L176) | Remove schema workaround | **DONE** | — | — | `d735424a` deleted the fallback module and test and removed its service use in `apps/desktop/src/main/ainsep/service.ts`. |
| [L177](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L177) | Unavailable tools at startup | **OPEN** | M | n3, n4, n6, n7 | #24 supplies the library API. Main has no listUnavailableTools call for a visible report and failing gate.<br>`apps/desktop/src/main/commands/mcp.ts`, `apps/desktop/src/main/desktop-chat-main.ts`, `features/admin/src/adapters/tool-activity.ts` |
| [L178](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L178) | Reopen signed output | **OPEN** | S | n1, n3 | `4eededa6` accepts ID aliases. Signing tests read signed state but do not prove pdf.open using the returned copy ID under the same chat scope. Reproduce before changing access.<br>`features/documents/src/tools/pdf/page-commands.ts`, `features/documents/src/tools/pdf/signing-autofill.test.ts`, `apps/desktop/src/main/commands/aliases.ts` |
| [L181](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L181) | Browser integration | **DONE** | — | — | `2fb94e9a` merged browser mode and fixes. `apps/desktop/src/web-host/http-server.ts` is the current host. |
| [L182](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L182) | Visible real-work stress check | **DONE** | — | — | `a19ddc46` and `development/real-tasks-2026-12-01.md` record 29 browser cases and three desktop checks, including failures. |
| [L183](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L183) | Push old integration branch | **STALE** | — | — | The pre-integration target is superseded by `2fb94e9a` and `a1e0c5b8`. CI now owns the suite in `.github/workflows/ci.yml`. No old branch push needed. |
| [L186](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L186) | Icon and localization review | **DONE** | — | — | `development/ui-audit-2026-12-01.md` and `development/ui-polish-2026-12-01.md` record the review and implementation. See L134 for additional languages. |
| [L187](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L187) | Remove dedicated file routes | **STALE** | — | — | `62e0869a` unified browsing. `apps/desktop/src/renderer/nav/nav-model.test.ts` deliberately keeps PDFs, Sheets, Folders and Library as destinations. The original consolidation conflicts with that later layout. |
| [L188](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L188) | Trim header | **DONE** | — | — | `f7d40250` put controls in the page column and recording in the composer. `34e5dddf` adds browser navigation. |
| [L189](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L189) | Grouped note toolbar | **DONE** | — | — | `development/ui-polish-2026-12-01.md` records icon groups. `features/notes-office/src/react/NoteEditor.tsx` uses the shared editor. |
| [L190](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L190) | Assistant button placement | **DONE** | — | — | `apps/desktop/src/renderer/components/AssistantLauncher.tsx` provides persisted corner movement via assistant.move. `apps/desktop/src/renderer/hooks/use-interface-preferences.ts` defaults to hidden. |
| [L191](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L191) | General visual pass | **DUPLICATE** | — | — | See L10, L42, L49. |
| [L194](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L194) | Clarify tag request | **OPEN** | S | n6, n8 | No target entity or expected action is specified. Decide whether this means a record label or a release before assigning work.<br>`todos.md`, `apps/desktop/src/main/commands/catalog.ts` |
| [L195](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L195) | Work versus Tasks navigation | **STALE** | — | — | #21 and `apps/desktop/src/renderer/nav/nav-model.test.ts` establish Tasks with Needs you, Inbox and separate Scheduled jobs. The old binary choice predates this structure. |
| [L196](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L196) | Contributor guide decision | **OPEN** | S | None | The repository has contributor rules but no recorded decision to add the proposed external workflow. Confirm scope before changing guidance.<br>`AGENTS.md` |
| [L197](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L197) | Build a different desktop product | **STALE** | — | — | External local build request with no target in this workspace or deliverable for this app. |
| [L200](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L200) | Diagnostics export and incident view | **OPEN** | M | None | L60 and #29 supply redacted lookup and local traces. A user-facing incident browser and reviewed export remain deferred. Optional analytics is L75.<br>`apps/desktop/src/main/composition/diagnostics/commands.ts`, `apps/desktop/src/main/composition/diagnostics/local-log.ts`, `features/admin/src/react/Settings.tsx` |
| [L201](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L201) | Assistant parity across pages | **DUPLICATE** | — | — | See L99, L102. |
| [L202](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L202) | Prioritize missing workflows | **OPEN** | L | None | #34 and existing inbox scenarios cover pieces. Reconcile the original 20 gaps with runnable outcomes, starting with inbox triage.<br>`development/test-library/`, `evals/scenarios/inbox.json`, `evals/scenarios/action-items.json` |
| [L203](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L203) | Durable plugin overlays | **DONE** | — | — | `04af9009` introduced persistent layers. `features/extensions/src/adapters/plugins/layers.ts` and `features/extensions/src/react/PluginLayerViews.tsx` handle improvements and conflicts. |
| [L204](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L204) | Installed plugin credentials | **OPEN** | M | None | Skip plugin.remove in `features/extensions/src/tools/plugins/packages.ts` and retired transcode at L214. Verify GitHub connection cards and Tavily key discovery for imported manifests, including missing-key recovery.<br>`features/extensions/src/adapters/plugins/setup-status.ts`, `features/extensions/src/adapters/plugins/credential-declarations.ts`, `features/extensions/src/react/PackageInspector.tsx` |
| [L205](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L205) | Incremental Codex replies | **OPEN** | M | None | `b56b2339` introduced progress. Appending preview deltas does not establish that Codex delivers text before completion. Measure provider timing. Skip the retired engine.<br>`features/chat/src/adapters/chat-reply-stream.ts`, `features/chat/src/adapters/chat-run-stream.ts`, `features/chat/src/adapters/chat-event-pump.ts` |
| [L206](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L206) | Localization foundation | **DONE** | — | — | `apps/desktop/src/renderer/i18n/index.ts` and `apps/desktop/src/renderer/i18n/locales.ts` implement locale selection and fallback. Remaining translations are L134. |
| [L207](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L207) | Old upstream handoff | **STALE** | — | — | Version-specific overnight requests predate #24 and the current PDF implementation at #26. External delivery is unverifiable here. Refile only reproducible gaps. |
| [L208](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L208) | Separate private companion | **STALE** | — | — | Paused external-repository work has no public patch here. The local integration uses `plugins/agent/ainsep/catalog.mts`. |
| [L209](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L209) | Login storage decision | **OPEN** | M | None | The draft favors the existing vault and website logins exist. Document residual risk, recovery and consent for account changes before reconsidering storage.<br>`development/jini-site-login-vault-spec.md`, `features/secrets-vault/src/adapters/website-logins.ts`, `features/secrets-vault/src/adapters/desktop-vault.ts` |
| [L210](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L210) | Overnight feature refactor | **DUPLICATE** | — | — | See L93. |
| [L211](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L211) | Check for refactor helper | **STALE** | — | — | The timed prerequisite expired and the refactor landed at L93. No present dependency on that helper. |
| [L214](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L214) | Retire transcode plugin | **DONE** | — | — | `acd9c778` removed the agent plugin while preserving `features/library-media/src/adapters/ffmpeg.ts` for thumbnails. |
| [L215](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L215) | Upgrade to 0.7.8 | **STALE** | — | — | #24 supersedes the requested version and the install caveats were version-specific. |
| [L216](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L216) | Post-refactor sweep | **DONE** | — | — | `f4af49cb` and `2ca696f3` document findings and fixes in `development/refactor-sweep-fixes-report-2026-12-07.md`. |
| [L219](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L219) | Five missing keyword sets | **DONE** | — | — | `d735424a` added all five entries in `apps/desktop/src/main/commands/mcp.ts` lines 150–154. |
| [L220](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L220) | Authored usage notes | **OPEN** | M | n4, n6 | exampleUsage still generates generic illustrative guidance. Inventory current fallbacks before replacing them. The old count may have changed.<br>`apps/desktop/src/main/commands/mcp.ts`, `apps/desktop/src/main/commands/command-surface.test.ts` |
| [L221](https://github.com/AINSEP/DoItForMe/blob/386a455273104cf64a06507bc84a9437889e587a/todos.md#L221) | Folder move vocabulary | **DONE** | — | — | `d735424a` sharpened files.folder.move in `apps/desktop/src/main/commands/mcp.ts` line 155. `development/tool-coverage/behavior-search-ranking.test.mjs` includes the exact phrase. Individual top rank was not rerun. |

## Ranked briefs

Ranked by risk of an incorrect or lost result, frequency of use and reach, with a preference for work that can be verified now. These are judgment calls without telemetry. Explicit holds and unresolved product choices are excluded from implementation. Hypotheses are starting points for investigation.

For each brief, check current main first and skip a resolved issue with evidence. Keep the patch public-safe and app-owned. Preserve rationale and guardrails. Give each new user action a registry command and parity entry, use translated copy and icon tooltips, and inject hooks with real defaults. Add focused unit tests for changed behavior and run only relevant checks. Keep live engine, account and native checks on authorized machines with disposable data. Record five whys and a Root line per item. Do not edit Jini packages.

### 1. Keep a plain-language event at the requested local time · L28 · S

**Goal** — From Chat, add an event for tomorrow at 3 pm with a disposable local calendar. Verify the saved event after a reopen. Record the selected command and timezone. Never fall back to a remote calendar without an explicit request.

**Files** — `evals/scenarios/calendar-plain-chat.json`, `evals/scenarios/calendar.json`, `plugins/agent/difm-calendar/src/react/calendar-page.tsx`

**Tests** — Extend the plain-chat fixture to assert the exact local start and a single saved row across reload. Check a date spanning a daylight-saving change. Reserve the live turn for an authorized local check.

**Root hypothesis** — The existing title and count check can pass when the stored time is wrong. Earlier discovery and provider failures are already addressed.

### 2. Respect excluded plugins from the first turn · L95 · M

**Goal** — Exclude an enabled plugin before its first use, reload the conversation and prove that its content stays out of the next prompt and the Using strip. Keep exclusions local to that conversation.

**Files** — `features/chat/src/react/use-agent-plugin-exclusions.ts`, `features/extensions/src/adapters/plugins/auto-plugin-runs.ts`, `evals/scenarios/agent-plugins.json`

**Tests** — Test initial state, reload, a second chat and re-enable. Assert both the injected plugin IDs and displayed IDs. Test a greeting with no matching plugin.

**Root hypothesis** — The strip reconstructs state from past messages. Before the first usage event that history can be empty even when the stored choice exists.

### 3. Make saved research verifiable · L81 · M

**Goal** — Require real links for cited claims and a matching Sources list in the saved document. Flag thin evidence. Ensure the judge can inspect the end of a long document without changing save permissions.

**Files** — `evals/scenarios/research-doc.json`, `evals/lib/judge.mjs`, `packages/editor/src/document.tsx`

**Tests** — Use two synthetic URLs, one duplicated citation and an unsupported claim. Check persisted links after reopen, an omitted source failure and a multi-page capture that includes Sources.

**Root hypothesis** — A screenshot of the first viewport and a prose rubric can miss unlinked labels and missing references below the fold.

### 4. Keep Slides exports in the conversation · L83 · M

**Goal** — Export a saved deck by ID without opening its editor unless the user requests it. Explain why export is disabled during edits and how to save. Preserve the active chat and return a usable artifact link.

**Files** — `features/documents/src/react/slides/DeckEditor.tsx`, `features/documents/src/react/slides/chat-deck.ts`, `evals/scenarios/slides.json`

**Tests** — Exercise a dirty slide, save and retry, then export a clean deck from main and dock. Assert the original route, saved revision and file contents without a navigation workaround.

**Root hypothesis** — The toolbar collapses draft and busy state into one disabled flag. The earlier check forced navigation back to Chat, hiding an unnecessary editor open.

### 5. Show Codex replies as they arrive · L205 · M

**Goal** — Measure first provider text, first safe visible text and final completion with synthetic event timing. Fix app buffering only if the adapter receives incremental text. Record an upstream reproduction if delivery is terminal-only.

**Files** — `features/chat/src/adapters/chat-reply-stream.ts`, `features/chat/src/adapters/chat-run-stream.ts`, `features/chat/src/adapters/chat-event-pump.ts`

**Tests** — Feed cumulative, repeated and split chunks around a tool boundary. Check early safe output, correct final text, cancellation and redaction of a secret split across chunks.

**Root hypothesis** — The prefix check only appends monotonic previews. Provider batching or changing partial text can delay output even when progress events arrive.

### 6. Explain how to connect imported plugins · L204 · M

**Goal** — Import synthetic manifests representing GitHub and Tavily. Show one actionable connection or missing-key state per requirement and clear it once a valid reference is saved. Keep vendor logic in plugins.

**Files** — `features/extensions/src/adapters/plugins/setup-status.ts`, `features/extensions/src/adapters/plugins/credential-declarations.ts`, `features/extensions/src/react/PackageInspector.tsx`

**Tests** — Cover missing, malformed, saved, disconnected and revoked references with fixture credentials. Check the UI and registry status agree and no raw value appears in either response.

**Root hypothesis** — The setup summary filters optional credentials and local entries. A manifest requirement may disappear between declaration parsing and status projection.

### 7. Turn inbox triage into a tested workflow · L202 · L

**Goal** — Start with a synthetic inbox containing requests, duplicates and informational messages. Produce a reviewable plan linked to sources. Map the remaining research gaps to evidence and identify entries whose original wording needs recovery.

**Files** — `development/test-library/`, `evals/scenarios/inbox.json`, `evals/scenarios/action-items.json`

**Tests** — Check no writes before authorization, correct proposed tasks, source links, duplicate suppression, denial and repeat runs. Mark missing evidence explicitly in the mapping.

**Root hypothesis** — Separate inbox and extraction scenarios can pass without verifying the transition from a message to a reviewed task.

### 8. Check whether plugin discovery still loops · L109 · S

**Goal** — Replay the four recorded prompts for tasks, notes, plugins and secrets using the current compact listing. Report command counts, retries and final outcomes against the historical run. Use synthetic secrets only.

**Files** — `development/tool-errors-2026-12-02.md`, `evals/scenarios/agent-plugins.json`, `evals/lib/invoke-metrics.mjs`

**Tests** — Test the metric on a trace with one list call and a repeated search. For authorized local reruns, require complete plugin names and statuses and no leaked values. Keep engine calls out of CI.

**Root hypothesis** — The recorded call spike predates plugin.list. A listing command helps only if discovery selects it before repeated narrow searches.

### 9. Verify optional controls on a real desktop · L80 · M

**Goal** — On a consenting test Mac, install the optional isolated browser and computer driver through the existing prompts. Perform one harmless task on a local fixture in each mode. Record permission prompts, cancellation and cleanup.

**Files** — `apps/desktop/src/main/action-modes/runtimes.ts`, `apps/desktop/src/main/computer-use/native-controls.ts`, `development/actmodes-2026-12-08.md`

**Tests** — Check a denied permission, a granted run, Stop during work and a second launch. Use a fake adapter test for any changed state transition. Leave system grants to the operator.

**Root hypothesis** — Placeholder installs exercised UI transitions without validating executable discovery, native permissions or shutdown.

### 10. Keep pinned notes across window changes · L43 · S

**Goal** — Use a disposable Electron profile to pin a sticky, float it above the workspace, edit it, close and reopen the app, then unpin. Document native behavior without repeating the fixed Library work.

**Files** — `apps/desktop/src/main/stickies/windows.ts`, `features/notes-office/src/react/stickies/StickyWindow.tsx`, `development/stickies-handcheck-2026-12-06.md`

**Tests** — Check one window per sticky, restored content, pin state, focus and no orphan after deletion. Compare the registry command with the control and add a window-port regression for any reproduced defect.

**Root hypothesis** — A browser page cannot exercise native window ownership or always-on-top state, even when the stored sticky is correct.

### 11. Define reliable phone delivery while the desktop is off · L141 · L

**Goal** — Design an opt-in host for an already paired channel. Prototype a synthetic task from inbound message through review and result receipt with the desktop absent. Keep deployment and real accounts out of scope.

**Files** — `features/chat/src/adapters/phone-run-store.ts`, `features/chat/src/adapters/phone-chat.ts`, `features/messaging-notify/src/adapters/messaging-webhook.ts`, `apps/desktop/src/main/background-residency.ts`

**Tests** — Simulate disconnect, redelivery, restart, revoked pairing and an expired approval. Require one task and one result per accepted message and no execution after revocation.

**Root hypothesis** — The current receiver shares the desktop process lifetime. Keeping the tray resident cannot handle a powered-off machine.

### 12. Preserve rich content in portable Docs · L106 · L

**Goal** — Inventory existing controls first. Close missing URL image, video-link and mention support with portable text or hyperlink fallbacks. Avoid active script embeds. Keep existing formatting and pagination intact.

**Files** — `packages/editor/src/document.tsx`, `packages/editor/src/toolbar.tsx`, `packages/editor/src/images.tsx`

**Tests** — Round-trip each missing element through save, reopen, DOCX and PDF. Verify label and destination, reject unsafe URL schemes and compare editor and registry operations.

**Root hypothesis** — The editor registers formatting extensions, but an insertion control alone cannot preserve a new node through serialization and export.

### 13. Verify sign-in and reconnect for the media plugin · L116 · S

**Goal** — Use a fresh disposable profile and a consenting test account. Verify the provider callback, status after restart and disconnect. Stop before any generation or paid action. Publish only sanitized outcomes.

**Files** — `plugins/agent/higgsfield/plugin.json`, `plugins/agent/higgsfield/server.mjs`, `features/extensions/src/adapters/plugins/setup-status.ts`

**Tests** — Exercise cancel and retry with a stub, then check the approved live connection, status refresh and revocation. Assert no token appears in chat or diagnostic output.

**Root hypothesis** — A declared OAuth flow and successful server startup leave callback completion and durable status synchronization untested.

### 14. Make saved links survive a direct reload · L111 · L

**Goal** — Keep existing slugs and add path navigation for browser mode plus an app-owned desktop protocol. Preserve old hash, ID and deep links. Resolve only known routes and keep API and static requests isolated.

**Files** — `apps/desktop/src/main/route-addresses.ts`, `apps/desktop/src/main/window.ts`, `apps/desktop/src/web-host/http-server.ts`, `apps/desktop/src/renderer/page-history.ts`

**Tests** — Test paste, hard refresh, back and forward, duplicate titles, missing records and legacy links in both hosts. Verify unknown API paths still return errors.

**Root hypothesis** — The renderer resolves slugs after loading. A direct path reaches the host before that resolver can select a record.

### 15. Document the login vault trust boundary · L209 · M

**Goal** — Compare the current vault with a separately protected store for generated site logins. Define what requires consent for account changes, what can be recovered and what remains inaccessible to chat. Deliver a decision record without migrating data.

**Files** — `development/jini-site-login-vault-spec.md`, `features/secrets-vault/src/adapters/website-logins.ts`, `features/secrets-vault/src/adapters/desktop-vault.ts`

**Tests** — Use synthetic records to check database-only and full-profile recovery assumptions, wrong-origin denial and redacted outputs. Document which claims depend on platform support.

**Root hypothesis** — The draft selects a vault but does not by itself establish the difference between exposure of a database and exposure of the whole profile.

## Verification limits

This is a static audit. It cites earlier test and hand-check reports where available. No fresh application tests, live model sessions, device checks, credentials, personal traces or private worktrees were used. An omitted result means the reviewed evidence did not establish it. It does not establish a regression. The document check matches checklist line numbers, resolves cited paths and commit IDs, follows duplicate references and checks ranked items against branch file lists.

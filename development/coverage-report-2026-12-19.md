# Coverage gap report · 2026-12-19

Measured in Codex Cloud on `origin/main` at `d0eab15c7988870ed014e3f35ea1897224dc5ed9` using Node 24.22.3 and pnpm 10.33.2. The change contains this report and the compact JSON summary.

| Measure | Result |
| --- | --- |
| Code · `pnpm coverage` | **exit 1** · lines 27.44% (34,743/126,591) · branches 66.78% (6,254/9,365) · 815/818 Node tests passed |
| Tools · `pnpm tool-coverage` | **pass** · 602 catalog IDs · 454 with passing evidence · 0 executable without passing evidence · 148 unavailable in fixture |
| Iron rule · startup and turn one | `tools:unavailable` **pass** · `tools:check` **pass** (16/24 Claude, 17/24 Codex and Antigravity) · 24 remaining control gaps · 6 stale manifest entries |
| AI scenarios · static | **exit 1** · 3 page families and 36 route patterns without explicit coverage · 412 IDs without explicit scenario evidence |
| Demo · scripted Cloud fixture | **exit 1** · 8 error, 8 fail, 4 owner-required, 11 pass · scripted engine |
| Other gates | `pnpm run gates` **pass** · static demo evidence gate **exit 1**, fixture self-check **pass** |

[Compact machine-readable summary](coverage-report-2026-12-19-summary.json).

## P1 · Iron rule and demo blockers

### Controls with no equivalent assistant outcome

The current parity manifest identifies the controls below after reconciling existing typed equivalents. Suggested command surfaces preserve existing permission, consent and confirmation boundaries. Human decisions, signatures, credentials and OS grants remain with the user.

| Control | Current behavior | Source | Suggested fix |
| --- | --- | --- | --- |
| `difm:api-keys:request/list` | The private API Keys dialog lists masked credentials and provider status. | [development/parity/route-tool-parity.json:247](parity/route-tool-parity.json#L247) | Expose masked provider/configured status through a read command. Keep values and entry in the private dialog. |
| `difm:computer-use:request/apps` | Inspect or configure the local computer-control provider in Settings. | [development/parity/route-tool-parity.json:901](parity/route-tool-parity.json#L901) | Expose only the app choices necessary for setup with a redacted pre-session read. The owner selects the grants. |
| `difm:computer-use:request/provider` | Inspect or configure the local computer-control provider in Settings. | [development/parity/route-tool-parity.json:911](parity/route-tool-parity.json#L911) | Add a typed provider change that previews its impact and requires owner approval before stopping the current session. |
| `difm:computer-use:request/state` | Inspect or configure the local computer-control provider in Settings. | [development/parity/route-tool-parity.json:920](parity/route-tool-parity.json#L920) | Expose a redacted setup state with provider readiness and active grant count, withholding native configuration and incidental device details. |
| `difm:mcp:add/http` | Owner sets up integrations. | [development/parity/route-tool-parity.json:1248](parity/route-tool-parity.json#L1248) | Stage a reviewable integration configuration with origin and transport details. Delegate credentials and approval to the owner. |
| `difm:mcp:add/stdio` | Owner sets up integrations. | [development/parity/route-tool-parity.json:1253](parity/route-tool-parity.json#L1253) | Stage a reviewable integration configuration with origin and transport details. Delegate credentials and approval to the owner. |
| `difm:plugins:control-settings/get` | Read plugin control settings and device inventory in Settings. | [development/parity/route-tool-parity.json:1617](parity/route-tool-parity.json#L1617) | Expose the same reviewed plugin and device settings as scoped reads, with writes gated by the existing page grant. |
| `difm:plugins:control-settings/inventory` | Read plugin control settings and device inventory in Settings. | [development/parity/route-tool-parity.json:1629](parity/route-tool-parity.json#L1629) | Expose the same reviewed plugin and device settings as scoped reads, with writes gated by the existing page grant. |
| `difm:plugins:preview` | User previews a package before allowing installation. | [development/parity/route-tool-parity.json:1662](parity/route-tool-parity.json#L1662) | Bind preview to an authorized Library ZIP reference and return the redacted manifest preview before installation approval. |
| `difm:setup:complete` | First-run setup wizard state. | [development/parity/route-tool-parity.json:1891](parity/route-tool-parity.json#L1891) | Expose setup progress and an approved completion action. Keep sign-in and credential entry private. |
| `difm:setup:read` | First-run setup wizard state. | [development/parity/route-tool-parity.json:1902](parity/route-tool-parity.json#L1902) | Expose setup progress and an approved completion action. Keep sign-in and credential entry private. |
| `difm:skills:request/archive` | This reviewed skill workflow action is available to the owner in Chat or Skills. | [development/parity/route-tool-parity.json:1950](parity/route-tool-parity.json#L1950) | Expose redacted status, history and review, then register scoped version mutations with the current revision and approval. |
| `difm:skills:request/history` | This reviewed skill workflow action is available to the owner in Chat or Skills. | [development/parity/route-tool-parity.json:1955](parity/route-tool-parity.json#L1955) | Expose redacted status, history and review, then register scoped version mutations with the current revision and approval. |
| `difm:skills:request/mark` | This reviewed skill workflow action is available to the owner in Chat or Skills. | [development/parity/route-tool-parity.json:1966](parity/route-tool-parity.json#L1966) | Expose redacted status, history and review, then register scoped version mutations with the current revision and approval. |
| `difm:skills:request/restore` | This reviewed skill workflow action is available to the owner in Chat or Skills. | [development/parity/route-tool-parity.json:1975](parity/route-tool-parity.json#L1975) | Expose redacted status, history and review, then register scoped version mutations with the current revision and approval. |
| `difm:skills:request/review` | This reviewed skill workflow action is available to the owner in Chat or Skills. | [development/parity/route-tool-parity.json:1980](parity/route-tool-parity.json#L1980) | Expose redacted status, history and review, then register scoped version mutations with the current revision and approval. |
| `difm:skills:request/rollback` | This reviewed skill workflow action is available to the owner in Chat or Skills. | [development/parity/route-tool-parity.json:1985](parity/route-tool-parity.json#L1985) | Expose redacted status, history and review, then register scoped version mutations with the current revision and approval. |
| `difm:skills:request/status` | This reviewed skill workflow action is available to the owner in Chat or Skills. | [development/parity/route-tool-parity.json:1990](parity/route-tool-parity.json#L1990) | Expose redacted status, history and review, then register scoped version mutations with the current revision and approval. |
| `difm:views:request/action` | User action on an existing configured binding. | [development/parity/route-tool-parity.json:2159](parity/route-tool-parity.json#L2159) | Describe the declared binding, then dispatch the allowlisted action with its active record and revision. |
| `difm:views:request/editorPatch/doc.import` | The editor handles this direct document or grid operation. | [development/parity/route-tool-parity.json:2215](parity/route-tool-parity.json#L2215) | Add an explicit replace-from-DOCX operation for the current embedded document. Reuse the Library source authorization in doc.import_files and require the current revision. |
| `difm:views:request/editorPatch/sheet.capture` | The editor handles this direct document or grid operation. | [development/parity/route-tool-parity.json:2255](parity/route-tool-parity.json#L2255) | Support importing an authorized grid snapshot into the exact workbook revision, with size checks and chart cleanup. |
| `difm:views:request/editorPatch/sheet.edit` | The editor handles this direct document or grid operation. | [development/parity/route-tool-parity.json:2260](parity/route-tool-parity.json#L2260) | Expose an atomic sparse cell edit that preserves untouched cells. Reuse the selection/revision checks in sheet.set_range. |
| `difm:views:request/pageExport` | Owner chooses where to export a page. | [development/parity/route-tool-parity.json:2358](parity/route-tool-parity.json#L2358) | Export the current page JSON into the Library. Leave the native destination picker with the user. |
| `difm:views:request/pluginPages` | Lists reviewed plugin pages for the owner's page picker. | [development/parity/route-tool-parity.json:2443](parity/route-tool-parity.json#L2443) | List reviewed plugin-page IDs and their current access grants for the picker. |

### Demo actions absent from the live tool surface

| Case | Action | Candidate IDs | Source | Suggested fix |
| --- | --- | --- | --- | --- |
| demo-script-chrome-share | inspect shared tab | `mcp__ainsep-browser__browser_snapshot`, `tab.snapshot` | [development/tool-coverage/claims.mjs:29](tool-coverage/claims.mjs#L29) | Keep the metadata-only fixture isolated. Add a disposable DOM-backed companion fixture that advertises and asserts the read, then verify the real share separately on a supported host. |

### Plugin frame outcomes

- Workspace Starter exposes `page.session` and `effect.simulate` inside the reviewed frame only. Provide scoped chat commands to read the same session and request the same simulated effect through the installed page grant. [plugins/agent/workspace-starter/plugin.json:218](../plugins/agent/workspace-starter/plugin.json#L218) · [features/views-design/src/adapters/views/plugin-page-runtime.ts:99](../features/views-design/src/adapters/views/plugin-page-runtime.ts#L99)

### Demo fixture results

| Case | Fixture status | Result or failure reason | Scenario | Suggested fix |
| --- | --- | --- | --- | --- |
| `demo-script-calendar-main` | pass | Assertions passed. | [evals/scenarios/demo-script-01-calendar.json:7](../evals/scenarios/demo-script-01-calendar.json#L7) |  |
| `demo-script-calendar-dock` | pass | Assertions passed. | [evals/scenarios/demo-script-01-calendar.json:103](../evals/scenarios/demo-script-01-calendar.json#L103) |  |
| `demo-script-docs-main` | pass | Assertions passed. | [evals/scenarios/demo-script-02-office.json:7](../evals/scenarios/demo-script-02-office.json#L7) |  |
| `demo-script-docs-dock` | pass | Assertions passed. | [evals/scenarios/demo-script-02-office.json:90](../evals/scenarios/demo-script-02-office.json#L90) |  |
| `demo-script-docs-pending-decline` | pass | Assertions passed. | [evals/scenarios/demo-script-02-office.json:173](../evals/scenarios/demo-script-02-office.json#L173) |  |
| `demo-script-slides-main` | owner-required | Cloud assertions passed. packaged-powerpoint — Reopen the exact artifact in PowerPoint on the demo Mac and confirm layout and media | [evals/scenarios/demo-script-02-office.json:219](../evals/scenarios/demo-script-02-office.json#L219) | Capture the listed owner checkpoint on the demo Mac. |
| `demo-script-slides-dock` | owner-required | Cloud assertions passed. packaged-powerpoint — Reopen the exact artifact in PowerPoint on the demo Mac and confirm layout and media | [evals/scenarios/demo-script-02-office.json:271](../evals/scenarios/demo-script-02-office.json#L271) | Capture the listed owner checkpoint on the demo Mac. |
| `demo-script-sheet-main` | fail | The workbook assertions passed. The reply omitted the B6 value because the fixture returned its generic canned text. | [evals/scenarios/demo-script-02-office.json:323](../evals/scenarios/demo-script-02-office.json#L323) | Build the fixture reply from the verified B6 tool result while retaining the exact value, formula and unchanged-cell assertions. [evals/lib/demo/cloud-engine.mjs:122](../evals/lib/demo/cloud-engine.mjs#L122) |
| `demo-script-sheet-dock` | fail | The workbook assertions passed. The reply omitted the B6 value because the fixture returned its generic canned text. | [evals/scenarios/demo-script-02-office.json:365](../evals/scenarios/demo-script-02-office.json#L365) | Build the fixture reply from the verified B6 tool result while retaining the exact value, formula and unchanged-cell assertions. [evals/lib/demo/cloud-engine.mjs:122](../evals/lib/demo/cloud-engine.mjs#L122) |
| `demo-script-signing-main` | fail | The signed copy had three pages. The scenario expected four and a certificate because the fixture did not explicitly request one after certificates became opt-in. | [evals/scenarios/demo-script-03-signing.json:7](../evals/scenarios/demo-script-03-signing.json#L7) | Ask for a certificate in the case prompt and set includeCertificate: true in the approved fixture call. Keep page count, source hash, audit and certificate contents asserted. [features/documents/src/tools/pdf/signing-schemas.ts:33](../features/documents/src/tools/pdf/signing-schemas.ts#L33) · [evals/lib/demo/cloud-engine.mjs:142](../evals/lib/demo/cloud-engine.mjs#L142) |
| `demo-script-signing-dock` | fail | The signed copy had three pages. The scenario expected four and a certificate because the fixture did not explicitly request one after certificates became opt-in. | [evals/scenarios/demo-script-03-signing.json:110](../evals/scenarios/demo-script-03-signing.json#L110) | Ask for a certificate in the case prompt and set includeCertificate: true in the approved fixture call. Keep page count, source hash, audit and certificate contents asserted. [features/documents/src/tools/pdf/signing-schemas.ts:33](../features/documents/src/tools/pdf/signing-schemas.ts#L33) · [evals/lib/demo/cloud-engine.mjs:142](../evals/lib/demo/cloud-engine.mjs#L142) |
| `demo-script-signing-cancel` | pass | Assertions passed. | [evals/scenarios/demo-script-03-signing.json:206](../evals/scenarios/demo-script-03-signing.json#L206) |  |
| `demo-script-inbox-main` | error | Pre-consent required an applied navigation.open operation, while the script called task.open. No consent was sent. | [evals/scenarios/demo-script-04-inbox.json:7](../evals/scenarios/demo-script-04-inbox.json#L7) | Use navigation.open with page needs-you in the scripted inbox turn so the exact pre-consent ledger assertion can pass. Keep the refusal to consent when evidence is missing. [evals/lib/demo/cloud-engine.mjs:149](../evals/lib/demo/cloud-engine.mjs#L149) · [apps/desktop/src/main/commands/navigation.ts:274](../apps/desktop/src/main/commands/navigation.ts#L274) |
| `demo-script-inbox-dock` | error | Pre-consent required an applied navigation.open operation, while the script called task.open. No consent was sent. | [evals/scenarios/demo-script-04-inbox.json:56](../evals/scenarios/demo-script-04-inbox.json#L56) | Use navigation.open with page needs-you in the scripted inbox turn so the exact pre-consent ledger assertion can pass. Keep the refusal to consent when evidence is missing. [evals/lib/demo/cloud-engine.mjs:149](../evals/lib/demo/cloud-engine.mjs#L149) · [apps/desktop/src/main/commands/navigation.ts:274](../apps/desktop/src/main/commands/navigation.ts#L274) |
| `demo-script-inbox-decline` | error | Pre-consent required an applied navigation.open operation, while the script called task.open. No consent was sent. | [evals/scenarios/demo-script-04-inbox.json:105](../evals/scenarios/demo-script-04-inbox.json#L105) | Use navigation.open with page needs-you in the scripted inbox turn so the exact pre-consent ledger assertion can pass. Keep the refusal to consent when evidence is missing. [evals/lib/demo/cloud-engine.mjs:149](../evals/lib/demo/cloud-engine.mjs#L149) · [apps/desktop/src/main/commands/navigation.ts:274](../apps/desktop/src/main/commands/navigation.ts#L274) |
| `demo-script-todo-main` | pass | Assertions passed. | [evals/scenarios/demo-script-05-workspace.json:7](../evals/scenarios/demo-script-05-workspace.json#L7) |  |
| `demo-script-todo-dock` | pass | Assertions passed. | [evals/scenarios/demo-script-05-workspace.json:69](../evals/scenarios/demo-script-05-workspace.json#L69) |  |
| `demo-script-todo-ambiguous` | pass | Assertions passed. | [evals/scenarios/demo-script-05-workspace.json:131](../evals/scenarios/demo-script-05-workspace.json#L131) |  |
| `demo-script-files-main` | pass | Assertions passed. | [evals/scenarios/demo-script-05-workspace.json:165](../evals/scenarios/demo-script-05-workspace.json#L165) |  |
| `demo-script-files-dock` | pass | Assertions passed. | [evals/scenarios/demo-script-05-workspace.json:227](../evals/scenarios/demo-script-05-workspace.json#L227) |  |
| `demo-script-stickies-main` | fail | The browser host returned DIFM_UNAVAILABLE for the native Sticky pin. The pin ledger and pin-before-conversion receipt checks failed. | [evals/scenarios/demo-script-05-workspace.json:289](../evals/scenarios/demo-script-05-workspace.json#L289) | Run the same pin-and-convert assertions in an isolated Electron host that can create the native always-on-top Sticky window. Keep the browser refusal and conversion evidence visible. [evals/lib/demo/cloud-engine.mjs:185](../evals/lib/demo/cloud-engine.mjs#L185) · [apps/desktop/src/main/commands/command-usage.ts:130](../apps/desktop/src/main/commands/command-usage.ts#L130) |
| `demo-script-stickies-dock` | fail | The browser host returned DIFM_UNAVAILABLE for the native Sticky pin. The pin ledger and pin-before-conversion receipt checks failed. | [evals/scenarios/demo-script-05-workspace.json:343](../evals/scenarios/demo-script-05-workspace.json#L343) | Run the same pin-and-convert assertions in an isolated Electron host that can create the native always-on-top Sticky window. Keep the browser refusal and conversion evidence visible. [evals/lib/demo/cloud-engine.mjs:185](../evals/lib/demo/cloud-engine.mjs#L185) · [apps/desktop/src/main/commands/command-usage.ts:130](../apps/desktop/src/main/commands/command-usage.ts#L130) |
| `demo-script-reminder-accept` | fail | The schedule saved without the expected approval. The next turn queried a missing name column, so the original run never opened. | [evals/scenarios/demo-script-06-agenda.json:7](../evals/scenarios/demo-script-06-agenda.json#L7) | Resolve the one-shot reminder contract consistently across the command, assistant guidance and demo. Keep explicit accept and decline checks for the demo’s reviewed flow. [features/tasks/src/tools/schedules.ts:82](../features/tasks/src/tools/schedules.ts#L82) · [apps/desktop/src/main/desktop-agent-turn-policy.ts:78](../apps/desktop/src/main/desktop-agent-turn-policy.ts#L78) Retain the created schedule ID from the tool receipt or read it through schedule.overview. Avoid querying the removed scheduler name column. [evals/lib/demo/cloud-engine.mjs:202](../evals/lib/demo/cloud-engine.mjs#L202) |
| `demo-script-reminder-decline` | error | The schedule saved without the expected approval card. The decline checkpoint expected zero matching schedules and found one. | [evals/scenarios/demo-script-06-agenda.json:61](../evals/scenarios/demo-script-06-agenda.json#L61) | Resolve the one-shot reminder contract consistently across the command, assistant guidance and demo. Keep explicit accept and decline checks for the demo’s reviewed flow. [features/tasks/src/tools/schedules.ts:82](../features/tasks/src/tools/schedules.ts#L82) · [apps/desktop/src/main/desktop-agent-turn-policy.ts:78](../apps/desktop/src/main/desktop-agent-turn-policy.ts#L78) Verify the reviewed proposal leaves no schedule, run or delivery after refusal. |
| `demo-script-reminder-retry` | fail | The schedule saved without the expected approval. The history step and delivered-state checks failed, and the original failed delivery never reached delivered. | [evals/scenarios/demo-script-06-agenda.json:104](../evals/scenarios/demo-script-06-agenda.json#L104) | Resolve the one-shot reminder contract consistently across the command, assistant guidance and demo. Keep explicit accept and decline checks for the demo’s reviewed flow. [features/tasks/src/tools/schedules.ts:82](../features/tasks/src/tools/schedules.ts#L82) · [apps/desktop/src/main/desktop-agent-turn-policy.ts:78](../apps/desktop/src/main/desktop-agent-turn-policy.ts#L78) Use schedule.history and the exact run ID for reviewed retry. Verify delivery changes without producing a new run. [features/tasks/src/tools/schedules.ts:141](../features/tasks/src/tools/schedules.ts#L141) |
| `demo-script-memory-accept` | error | The fixture expected one pending global candidate. The disposable database had one accepted global assistant memory and an applied Learning event. | [evals/scenarios/demo-script-06-agenda.json:163](../evals/scenarios/demo-script-06-agenda.json#L163) | Seed Learning with auto-apply disabled for the explicit review cases, then accept or reject through the current review UI and retain the exact candidate, scope and leakage assertions. Add a separate case for automatic application of safe memory. [packages/contracts/src/learning.ts:58](../packages/contracts/src/learning.ts#L58) · [features/learning/src/adapters/proposals.ts:25](../features/learning/src/adapters/proposals.ts#L25) · [evals/lib/demo-fixture.mjs:259](../evals/lib/demo-fixture.mjs#L259) |
| `demo-script-memory-reject` | error | The fixture expected one pending global candidate. The disposable database had one accepted global assistant memory and an applied Learning event. | [evals/scenarios/demo-script-06-agenda.json:239](../evals/scenarios/demo-script-06-agenda.json#L239) | Seed Learning with auto-apply disabled for the explicit review cases, then accept or reject through the current review UI and retain the exact candidate, scope and leakage assertions. Add a separate case for automatic application of safe memory. [packages/contracts/src/learning.ts:58](../packages/contracts/src/learning.ts#L58) · [features/learning/src/adapters/proposals.ts:25](../features/learning/src/adapters/proposals.ts#L25) · [evals/lib/demo-fixture.mjs:259](../evals/lib/demo-fixture.mjs#L259) |
| `demo-script-plate-main` | owner-required | Cloud assertions passed. packaged-dashboard — Cold-start the packaged Mac app in a disposable profile with the selected signed-in engine and confirm Dashboard | [evals/scenarios/demo-script-06-agenda.json:291](../evals/scenarios/demo-script-06-agenda.json#L291) | Capture the listed owner checkpoint on the demo Mac. |
| `demo-script-plate-dock` | owner-required | Cloud assertions passed. packaged-dashboard — Cold-start the packaged Mac app in a disposable profile with the selected signed-in engine and confirm Dashboard | [evals/scenarios/demo-script-06-agenda.json:354](../evals/scenarios/demo-script-06-agenda.json#L354) | Capture the listed owner checkpoint on the demo Mac. |
| `demo-script-chrome-share` | error | Missing fixture requirement "chrome": ENOENT: no such file or directory, realpath '/Users/la/Programming/AINSEP in Browsers'. Missing Playwright video or trace. Pinned AINSEP retry: not-runnable — cdpSession.send: Protocol error (Extensions.loadUnpacked): Loading of unpacked extensions is disabled by the administrator.. The separate local seed-page checks passed. | [evals/scenarios/demo-script-07-chrome.json:8](../evals/scenarios/demo-script-07-chrome.json#L8) | Mount the verified AINSEP fixture checkout and run the share and exact extraction in an approved extension-capable environment. |
| `demo-script-chrome-cancel` | error | Missing fixture requirement "chrome": ENOENT: no such file or directory, realpath '/Users/la/Programming/AINSEP in Browsers'. Missing Playwright video or trace. Pinned AINSEP retry: not-runnable — cdpSession.send: Protocol error (Extensions.loadUnpacked): Loading of unpacked extensions is disabled by the administrator.. The separate local seed-page checks passed. | [evals/scenarios/demo-script-07-chrome.json:66](../evals/scenarios/demo-script-07-chrome.json#L66) | Mount the verified AINSEP fixture checkout and collect the native cancel and revocation evidence in an approved extension-capable environment. |

The full suite results above retain the original Chrome errors. The two-case retry built AINSEP at `6114e6648c6b377a461c24c9922ec378ad7edcfb`, and managed Chromium refused to load the unpacked extension. Its local seed-page checks are separate evidence. [evals/lib/ainsep.mjs:121](../evals/lib/ainsep.mjs#L121) · [evals/run.mjs:643](../evals/run.mjs#L643)

The fixture uses a scripted engine and disposable profiles. A passing case establishes harness and outcome behavior. Native owner steps and real-engine capability need separate evidence.

## P2 · Risky logic and missing behavioral evidence

### Largest line gaps in executable files

Sorted by uncovered c8 lines. This ranking omits generated files, pure types and static assets. The workspace percentages retain the original c8 denominator.

| Rank | Source | Uncovered lines | Suggested fix |
| --- | --- | --- | --- |
| 1 | [evals/run.mjs:58](../evals/run.mjs#L58) | 714 | Test isolated profile lifecycle and artifact classification with one passing case, one refusal and a mid-run host failure. |
| 2 | [journeys/sections.mjs:4](../journeys/sections.mjs#L4) | 651 | Test section case dispatch and exact target selection for duplicate records. Verify cleanup when a section step fails. |
| 3 | [evals/lib/demo-fixture.mjs:15](../evals/lib/demo-fixture.mjs#L15) | 523 | Exercise checkpoint routing, pre-consent refusal and artifact checks using deterministic fixture data. |
| 4 | [features/documents/src/react/pdf/PdfSigningWorkspace.tsx:19](../features/documents/src/react/pdf/PdfSigningWorkspace.tsx#L19) | 454 | Drive unsigned draft, exact field selection, approval cancel, opt-in certificate and signed-copy reopen with injected ports. |
| 5 | [evals/lib/drive.mjs:30](../evals/lib/drive.mjs#L30) | 434 | Test ambiguous or stale approval cards, timeouts, interruption and exact turn attribution with a fake page. |
| 6 | [development/om-lessons/timing.mjs:14](om-lessons/timing.mjs#L14) | 425 | Exercise timing aggregation and first-turn classification against replayed events, with explicit timeout and shutdown cases. |
| 7 | [apps/desktop/src/preload/preload.cts:10](../apps/desktop/src/preload/preload.cts#L10) | 421 | Test typed IPC forwarding, event subscription cleanup and malformed event rejection at the preload boundary. |
| 8 | [plugins/agent/browser-tab/document-policy.js:2](../plugins/agent/browser-tab/document-policy.js#L2) | 355 | Cover denied and allowed navigation decisions and verify the expected safe result when the document changes. |
| 9 | [packages/editor/src/simple-controls.tsx:19](../packages/editor/src/simple-controls.tsx#L19) | 336 | Test selection-sensitive actions, undo/redo and disabled controls through the injected editor port. |
| 10 | [development/demo-coverage/check.mjs:8](demo-coverage/check.mjs#L8) | 335 | Exercise the real inventory path alongside the negative fixture self-check. Include a re-exported declaration. |
| 11 | [features/chat/src/react/ChatPanel.tsx:24](../features/chat/src/react/ChatPanel.tsx#L24) | 324 | Test conversation changes, draft retention, cancellation and approval-card targeting in both chat surfaces. |
| 12 | [evals/lib/demo/cloud-engine.mjs:11](../evals/lib/demo/cloud-engine.mjs#L11) | 313 | Test scripted flow dispatch using fake MCP responses for sheet readback, inbox navigation, signing options and the reminder receipt. |
| 13 | [apps/desktop/src/main/computer-use/wiring.ts:22](../apps/desktop/src/main/computer-use/wiring.ts#L22) | 311 | Exercise provider changes, approved application scope, session shutdown and refusal when the provider is unavailable. |
| 14 | [features/tasks/src/react/schedule/SchedulesPage.tsx:13](../features/tasks/src/react/schedule/SchedulesPage.tsx#L13) | 310 | Test history deep links, exact delivery retry and proposal confirm/dismiss with injected schedule state. |
| 15 | [features/library-media/src/react/files/ViewerPage.tsx:29](../features/library-media/src/react/files/ViewerPage.tsx#L29) | 307 | Test stale revisions, duplicate names, viewer tab changes and the exact selected-file link. |
| 16 | [features/documents/src/react/pdfs/PdfsPage.tsx:7](../features/documents/src/react/pdfs/PdfsPage.tsx#L7) | 306 | Test original versus signed-copy routing, trashed item refusal and stale file selection. |
| 17 | [features/views-design/src/react/views/EmbeddedEditor.tsx:13](../features/views-design/src/react/views/EmbeddedEditor.tsx#L13) | 305 | Test unsaved revisions, selection restoration and wrong-bound-editor refusal with injected editor state. |
| 18 | [features/views-design/src/tools/views/tools.ts:20](../features/views-design/src/tools/views/tools.ts#L20) | 300 | Exercise scoped saving and reopening with valid and stale revisions and a view owned by another chat. |
| 19 | [features/secrets-vault/src/adapters/api-keys.ts:43](../features/secrets-vault/src/adapters/api-keys.ts#L43) | 298 | Cover provider state reporting, selected-key replacement, refusal and redaction through a fake provider and vault. |
| 20 | [features/secrets-vault/src/adapters/secrets.ts:17](../features/secrets-vault/src/adapters/secrets.ts#L17) | 297 | Test role and revision boundaries for listing, rotating and deleting vault records using disposable sentinel values. |

### Coverage infrastructure

- The static demo evidence gate aborts while looking for a local `renderUiToolId` declaration. The desktop module now re-exports it from Contracts. Point inventory extraction at the owning declaration or resolve the re-export, then retain the fixture self-check. [development/demo-coverage/check.mjs:68](demo-coverage/check.mjs#L68) · [packages/contracts/src/chat-chart.ts:3](../packages/contracts/src/chat-chart.ts#L3)

### Jini contract regressions

- OM28 lacks semantic markup for streamed level-four headings. Keep the literal HTML regression alongside the heading case. [development/om-lessons/regressions.test.mts:159](om-lessons/regressions.test.mts#L159)

JINI GAP: Render streamed Markdown headings through level six as semantic headings while leaving raw HTML inert.

- OM29 lacks an explicit link between a failed tool operation and its replacement. Check that an unrelated failed operation remains visible. [development/om-lessons/regressions.test.mts:167](om-lessons/regressions.test.mts#L167)

JINI GAP: Honor explicit replacement operation IDs when clearing a failed predecessor from the chat projection.

### Notification evidence race

- The c8 run failed this check and the standalone tool run passed it. The first inbox read can precede the browser sink marking the decoy event `inboxOnly: true`. The later read sees that field and the strict decoy comparison fails. Wait until both deliveries have reached their terminal inbox status before capturing the initial decoy snapshot. Retain exact event equality and unread assertions. [development/tool-coverage/behavior-g.test.mjs:463](tool-coverage/behavior-g.test.mjs#L463) · [features/messaging-notify/src/adapters/notifications.ts:142](../features/messaging-notify/src/adapters/notifications.ts#L142)

### Executable tools without passing coverage

Capture an exact-command behavior assertion for each ID and check the returned data, persisted state or receipt. Prioritize write and approval paths with success, refusal and rollback checks. The evidence definition is in [development/tool-coverage/gate.mjs:7](tool-coverage/gate.mjs#L7).

Every executable catalog ID has passing evidence in this run. The list of executable IDs without a test is empty.

## P3 · Scenario and inventory debt

### Stale parity entries

Use the existing equivalents below and update the old IPC mappings after checking both the trusted renderer and assistant route.

| Legacy manifest entry | Existing equivalent | Source |
| --- | --- | --- |
| `ipc difm:messaging:request/disconnect` | `messaging.disconnect` | [features/messaging-notify/src/tools/messaging-settings.ts:39](../features/messaging-notify/src/tools/messaging-settings.ts#L39) |
| `ipc difm:messaging:request/pair` | `messaging.pair` | [features/messaging-notify/src/tools/messaging-settings.ts:35](../features/messaging-notify/src/tools/messaging-settings.ts#L35) |
| `ipc difm:messaging:request/unpair` | `messaging.unpair` | [features/messaging-notify/src/tools/messaging-settings.ts:37](../features/messaging-notify/src/tools/messaging-settings.ts#L37) |
| `ipc difm:mcp:check` | `integration.check` | [features/extensions/src/tools/integrations.ts:12](../features/extensions/src/tools/integrations.ts#L12) |
| `ipc difm:mcp:remove` | `integration.remove` | [features/extensions/src/tools/integrations.ts:17](../features/extensions/src/tools/integrations.ts#L17) |
| `ipc difm:views:request/save` | `page.manage action save` | [features/views-design/src/tools/views/tools.ts:224](../features/views-design/src/tools/views/tools.ts#L224) |

### Pages and routes with no explicit scenario evidence

Page evidence includes declared intent, initial routes and destination assertions. Route evidence additionally matches the exact manifest path/query shape against static starts, fixture opens, URL checks and `endsOn` checks. Broader page intent and a default-tab visit do not cover a deep link. Suggested fix for each entry is an exact-route or alias redirect assertion with a seeded target.

| Page family | Inventory source |
| --- | --- |
| `files` | [development/scripts/generate-ai-tool-coverage.mts:97](scripts/generate-ai-tool-coverage.mts#L97) |
| `learning` | [development/scripts/generate-ai-tool-coverage.mts:97](scripts/generate-ai-tool-coverage.mts#L97) |
| `sheets` | [development/scripts/generate-ai-tool-coverage.mts:97](scripts/generate-ai-tool-coverage.mts#L97) |

| Route | Manifest source |
| --- | --- |
| `/dashboard?notification=:id` | [development/parity/route-tool-parity.json:42](parity/route-tool-parity.json#L42) |
| `/chat?conversation=:id` | [development/parity/route-tool-parity.json:2649](parity/route-tool-parity.json#L2649) |
| `/chat?conversation=:id&message=:id` | [development/parity/route-tool-parity.json:2663](parity/route-tool-parity.json#L2663) |
| `/files` | [development/parity/route-tool-parity.json:2679](parity/route-tool-parity.json#L2679) |
| `/files/:id` | [development/parity/route-tool-parity.json:2696](parity/route-tool-parity.json#L2696) |
| `/files?all=1` | [development/parity/route-tool-parity.json:2726](parity/route-tool-parity.json#L2726) |
| `/files?folder=:id` | [development/parity/route-tool-parity.json:2733](parity/route-tool-parity.json#L2733) |
| `/learning` | [development/parity/route-tool-parity.json:2821](parity/route-tool-parity.json#L2821) |
| `/learning?tab=feed` | [development/parity/route-tool-parity.json:2833](parity/route-tool-parity.json#L2833) |
| `/learning?tab=needs-review` | [development/parity/route-tool-parity.json:2839](parity/route-tool-parity.json#L2839) |
| `/notes/:id` | [development/parity/route-tool-parity.json:2946](parity/route-tool-parity.json#L2946) |
| `/playground?tab=canvas` | [development/parity/route-tool-parity.json:3080](parity/route-tool-parity.json#L3080) |
| `/playground?tab=manual` | [development/parity/route-tool-parity.json:3092](parity/route-tool-parity.json#L3092) |
| `/settings?tab=local-access` | [development/parity/route-tool-parity.json:3299](parity/route-tool-parity.json#L3299) |
| `/sheets` | [development/parity/route-tool-parity.json:3351](parity/route-tool-parity.json#L3351) |
| `/sheets/:id` | [development/parity/route-tool-parity.json:3355](parity/route-tool-parity.json#L3355) |
| `/tasks?offset=:offset` | [development/parity/route-tool-parity.json:3426](parity/route-tool-parity.json#L3426) |
| `/tasks-:type?offset=:offset` | [development/parity/route-tool-parity.json:3491](parity/route-tool-parity.json#L3491) |
| `/views?tab=new` | [development/parity/route-tool-parity.json:3598](parity/route-tool-parity.json#L3598) |
| `/views?tab=saved` | [development/parity/route-tool-parity.json:3610](parity/route-tool-parity.json#L3610) |
| `/views?tab=samples` | [development/parity/route-tool-parity.json:3619](parity/route-tool-parity.json#L3619) |
| `/tasks?view=needs-you&offset=:offset` | [development/parity/route-tool-parity.json:3637](parity/route-tool-parity.json#L3637) |
| `/tasks?view=needs-you&phoneRun=:id` | [development/parity/route-tool-parity.json:3657](parity/route-tool-parity.json#L3657) |
| `/tasks?view=needs-you&task=:id` | [development/parity/route-tool-parity.json:3665](parity/route-tool-parity.json#L3665) |
| `/tasks?status=:status` | [development/parity/route-tool-parity.json:3703](parity/route-tool-parity.json#L3703) |
| `/tasks?type=:type` | [development/parity/route-tool-parity.json:3710](parity/route-tool-parity.json#L3710) |
| `/tasks?layout=board` | [development/parity/route-tool-parity.json:3717](parity/route-tool-parity.json#L3717) |
| `/tasks-:type?status=:status` | [development/parity/route-tool-parity.json:3732](parity/route-tool-parity.json#L3732) |
| `/tasks-:type?layout=board` | [development/parity/route-tool-parity.json:3739](parity/route-tool-parity.json#L3739) |
| `/tasks-:type?panel=references` | [development/parity/route-tool-parity.json:3746](parity/route-tool-parity.json#L3746) |
| `/tasks?view=needs-you&status=:status` | [development/parity/route-tool-parity.json:3754](parity/route-tool-parity.json#L3754) |
| `/tasks?view=needs-you&type=:type` | [development/parity/route-tool-parity.json:3761](parity/route-tool-parity.json#L3761) |
| `/folders?folder=:id&item=:key&tab=viewer` | [development/parity/route-tool-parity.json:3939](parity/route-tool-parity.json#L3939) |
| `/folders?folder=:id&tab=viewer` | [development/parity/route-tool-parity.json:4022](parity/route-tool-parity.json#L4022) |
| `/folders?folder=:id&item=:key` | [development/parity/route-tool-parity.json:4030](parity/route-tool-parity.json#L4030) |
| `/folders?item=:key` | [development/parity/route-tool-parity.json:4036](parity/route-tool-parity.json#L4036) |

### Static sidebar coverage diagnostics

- Stickies (stickies) is missing dock coverage. Add an assertion on the missing assistant surface or renderer journey. [evals/lib/coverage.mjs:36](../evals/lib/coverage.mjs#L36)
- Stickies (stickies) is missing main coverage. Add an assertion on the missing assistant surface or renderer journey. [evals/lib/coverage.mjs:36](../evals/lib/coverage.mjs#L36)
- Stickies (stickies) is missing journey coverage. Add an assertion on the missing assistant surface or renderer journey. [evals/lib/coverage.mjs:36](../evals/lib/coverage.mjs#L36)
- Calendar (calendar) is missing main coverage. Add an assertion on the missing assistant surface or renderer journey. [evals/lib/coverage.mjs:36](../evals/lib/coverage.mjs#L36)
- Learning (learning) is missing dock coverage. Add an assertion on the missing assistant surface or renderer journey. [evals/lib/coverage.mjs:36](../evals/lib/coverage.mjs#L36)
- Learning (learning) is missing main coverage. Add an assertion on the missing assistant surface or renderer journey. [evals/lib/coverage.mjs:36](../evals/lib/coverage.mjs#L36)
- Learning (learning) is missing journey coverage. Add an assertion on the missing assistant surface or renderer journey. [evals/lib/coverage.mjs:36](../evals/lib/coverage.mjs#L36)
- Require at least 20 workflows with exactly 20% held out. Restore a true 20% holdout in the workflow cohort after moving single-outcome checks out of it. [evals/lib/coverage.mjs:36](../evals/lib/coverage.mjs#L36)
- hard-lease-fee-reminder names an unknown page notes. Replace the retired sidebar ID with current route intent and keep the original outcome assertion. [evals/scenarios/workflows-hard.json:697](../evals/scenarios/workflows-hard.json#L697)
- hard-partial-undo-dry-store names an unknown page notes. Replace the retired sidebar ID with current route intent and keep the original outcome assertion. [evals/scenarios/workflows-hard.json:814](../evals/scenarios/workflows-hard.json#L814)

### Scenario references to absent or retired IDs

All explicit tool claims and first-call IDs resolved against the live catalog. The retired references below are route or sidebar IDs. Rebind each reference to the current typed outcome after verifying the target. Remove a false positive only where the ID is fixture metadata or a separate namespace.

| ID | Scenarios and source | Suggested migration |
| --- | --- | --- |
| `/playground?tab=new` | `nav-matrix-playground-tab-new-main` [evals/scenarios/nav-matrix.json:1314](../evals/scenarios/nav-matrix.json#L1314), `nav-matrix-playground-tab-new-dock` [evals/scenarios/nav-matrix.json:1322](../evals/scenarios/nav-matrix.json#L1322) | Use the current manual chart section ID and assert the explicit destination. |
| `notes (sidebar ID)` | `hard-lease-fee-reminder` [evals/scenarios/workflows-hard.json:697](../evals/scenarios/workflows-hard.json#L697), `hard-partial-undo-dry-store` [evals/scenarios/workflows-hard.json:814](../evals/scenarios/workflows-hard.json#L814) | Record the current sidebar destination for the note artifact. Preserve the separate note deep-link assertion where supported. |

### Commands with no explicit scenario evidence

Union of live catalog and static registry, after subtracting explicit scenario references, first-call targets and exact operation checks. A prompt may use one indirectly. Add an exact-command plus outcome assertion where this is a supported assistant action, and track renderer-only or provider-scoped IDs under their owning scope.

| Family | IDs | Registration or parity reference |
| --- | --- | --- |
| MCP | `mcp__ainsep-browser__browser_list_tabs`, `mcp__ainsep-browser__list_connected_browsers` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| Other | `assistant_ask_choice`, `assistant_render_ui`, `describe_tool`, `execute_delegated_tool`, `execute_readonly_delegated_tool`, `get_active_context`, `read_tool_result`, `tool_gaps_list`, `wait_for` | [development/parity/route-tool-parity.json:343](parity/route-tool-parity.json#L343) |
| action | `action.route`, `action.settings` | [development/parity/route-tool-parity.json:193](parity/route-tool-parity.json#L193) |
| actionItems | `actionItems.propose`, `actionItems.weeklyTasks` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| agent | `agent.geminiToolsStatus`, `agent.setupGeminiTools` | [apps/desktop/src/main/commands/gemini-tools.ts:25](../apps/desktop/src/main/commands/gemini-tools.ts#L25) |
| assistant | `assistant.close`, `assistant.toggle` | [development/parity/route-tool-parity.json:602](parity/route-tool-parity.json#L602) |
| audio | `audio.read`, `audio.save`, `audio.synthesize`, `audio.transcribe`, `audio.transcribeVoiceNote` | [apps/desktop/src/main/audio.ts:150](../apps/desktop/src/main/audio.ts#L150) |
| browser | `browser.control_status` | [apps/desktop/src/main/desktop-chat-main.ts:270](../apps/desktop/src/main/desktop-chat-main.ts#L270) |
| calendar | `calendar.moveTask`, `calendar.navigate`, `calendar.select`, `calendar.tab` | [development/parity/route-tool-parity.json:81](parity/route-tool-parity.json#L81) |
| chat | `chat.agents`, `chat.answerApproval`, `chat.answerChoice`, `chat.create`, `chat.delete`, `chat.excludeAgentPlugins`, `chat.getSelection`, `chat.list`, `chat.openPendingApproval`, `chat.openPublicLink`, `chat.pendingApproval`, `chat.readReferences`, `chat.redact`, `chat.rescanAgents`, `chat.resolveFiles`, `chat.retryApproval`, `chat.reviewActions`, `chat.uploadFiles` | [apps/desktop/src/main/desktop-chat-main.ts:191](../apps/desktop/src/main/desktop-chat-main.ts#L191) |
| collection | `collection.list`, `collection.query`, `collection.write` | [development/parity/route-tool-parity.json:2450](parity/route-tool-parity.json#L2450) |
| commands | `commands.answer` | [apps/desktop/src/main/commands/service.ts:171](../apps/desktop/src/main/commands/service.ts#L171) |
| computer | `computer.capabilities`, `computer.click`, `computer.double_click`, `computer.drag`, `computer.focus_app`, `computer.key`, `computer.propose_handoff`, `computer.screenshot`, `computer.scroll`, `computer.wait_for` | [apps/desktop/src/main/computer-use/tools.ts:1](../apps/desktop/src/main/computer-use/tools.ts#L1) |
| deck | `deck.apply_theme`, `deck.capture`, `deck.chart`, `deck.duplicate_slide`, `deck.get`, `deck.image`, `deck.present`, `deck.preview`, `deck.save`, `deck.save_markup`, `deck.set_style`, `deck.undo` | [development/parity/route-tool-parity.json:945](parity/route-tool-parity.json#L945) |
| diagnostics | `diagnostics.errors.get`, `diagnostics.errors.list`, `diagnostics.errors.sendTest`, `diagnostics.memory.get`, `diagnostics.page.reload`, `diagnostics.render.record` | [apps/desktop/src/main/composition/diagnostics/commands.ts:48](../apps/desktop/src/main/composition/diagnostics/commands.ts#L48) |
| doc | `doc.duplicate`, `doc.format`, `doc.import_files`, `doc.replace_text`, `doc.rewrite_selection`, `doc.trash`, `doc.undo` | [development/parity/route-tool-parity.json:2323](parity/route-tool-parity.json#L2323) |
| document | `document.delete`, `document.get`, `document.image`, `document.import`, `document.list`, `document.preview` | [development/parity/route-tool-parity.json:1041](parity/route-tool-parity.json#L1041) |
| examples | `examples.list`, `examples.show` | [apps/desktop/src/main/commands/examples.ts:15](../apps/desktop/src/main/commands/examples.ts#L15) |
| file | `file.extract_fields`, `file.extract_table`, `file.ocr`, `file.ocrPreview`, `file.ocrState`, `file.saveExtraction` | [development/parity/route-tool-parity.json:1088](parity/route-tool-parity.json#L1088) |
| files | `files.back`, `files.download`, `files.duplicate`, `files.folder.color`, `files.folder.delete`, `files.folder.move`, `files.get`, `files.import`, `files.item.add`, `files.item.remove`, `files.label.add`, `files.label.remove`, `files.locate`, `files.open_download_folder`, `files.preview`, `files.share`, `files.snapshot`, `files.tags`, `files.view` | [apps/desktop/src/main/commands/downloads.ts:9](../apps/desktop/src/main/commands/downloads.ts#L9) |
| goal | `goal.cancel`, `goal.check`, `goal.checkKinds`, `goal.claimContinuation`, `goal.get`, `goal.list`, `goal.markDone`, `goal.resume`, `goal.set` | [development/parity/route-tool-parity.json:790](parity/route-tool-parity.json#L790) |
| image | `image.generate` | [plugins/agent/image-gen/plugin.json:24](../plugins/agent/image-gen/plugin.json#L24) |
| integration | `integration.add`, `integration.check`, `integration.credential`, `integration.grant`, `integration.remove` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| keys | `keys.connect`, `keys.custom`, `keys.list`, `keys.remove`, `keys.save`, `keys.test` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| learning | `learning.decide`, `learning.edit`, `learning.feed`, `learning.get`, `learning.settings.get`, `learning.settings.set`, `learning.undo` | [development/parity/route-tool-parity.json:2798](parity/route-tool-parity.json#L2798) |
| library | `library.drop`, `library.getLocal`, `library.import`, `library.link`, `library.listLocal`, `library.mediaReview`, `library.mediaState`, `library.mediaUndo`, `library.pick`, `library.play`, `library.preview`, `library.share`, `library.tags`, `library.text`, `library.unlink` | [development/parity/route-tool-parity.json:1171](parity/route-tool-parity.json#L1171) |
| logins | `logins.fill`, `logins.list`, `logins.manage`, `logins.save`, `logins.set_redact_in_chat` | [development/parity/route-tool-parity.json:3212](parity/route-tool-parity.json#L3212) |
| media | `media.convert`, `media.crop`, `media.read`, `media.rename`, `media.resize`, `media.rotate`, `media.tag`, `media.undo` | [development/parity/route-tool-parity.json:1127](parity/route-tool-parity.json#L1127) |
| memory | `memory.create`, `memory.list`, `memory.pin` | [development/parity/route-tool-parity.json:1317](parity/route-tool-parity.json#L1317) |
| messaging | `messaging.connect`, `messaging.disconnect`, `messaging.list`, `messaging.pair`, `messaging.receipt`, `messaging.send`, `messaging.status`, `messaging.unpair` | [development/parity/route-tool-parity.json:4125](parity/route-tool-parity.json#L4125) |
| navigation | `navigation.back`, `navigation.forward`, `navigation.reload`, `navigation.selectSection` | [apps/desktop/src/main/commands/navigation.ts:282](../apps/desktop/src/main/commands/navigation.ts#L282) |
| note | `note.get`, `note.links`, `note.list`, `note.rename`, `note.search` | [development/parity/route-tool-parity.json:1374](parity/route-tool-parity.json#L1374) |
| notification | `notification.acknowledge`, `notification.open`, `notification.openSettings`, `notification.permission`, `notification.read`, `notification.retry`, `notification.setOpen` | [development/parity/route-tool-parity.json:29](parity/route-tool-parity.json#L29) |
| page | `page.context`, `page.find_elements`, `page.highlight`, `page.list`, `page.rename`, `page.scroll_to`, `page.select_option`, `page.undo`, `page.update` | [apps/desktop/src/main/commands/navigation.ts:69](../apps/desktop/src/main/commands/navigation.ts#L69) |
| pdf | `pdf.ask_field_value`, `pdf.create_signature`, `pdf.export`, `pdf.import`, `pdf.inspect`, `pdf.list`, `pdf.merge`, `pdf.new_signing_draft`, `pdf.observe_page`, `pdf.page_image`, `pdf.pick`, `pdf.preview`, `pdf.readLocal`, `pdf.remove_field`, `pdf.rename`, `pdf.reorder_pages`, `pdf.rotate_pages`, `pdf.set_view`, `pdf.share`, `pdf.signingAdopt`, `pdf.signingEdit`, `pdf.signingRespond`, `pdf.signingState`, `pdf.split`, `pdf.undo_remove_field`, `pdf.update_field`, `pdf.view_state`, `pdf.viewerAsset` | [development/parity/route-tool-parity.json:2715](parity/route-tool-parity.json#L2715) |
| phone | `phone.decide`, `phone.open`, `phone.saveAttachment`, `phone.stop` | [development/parity/route-tool-parity.json:1577](parity/route-tool-parity.json#L1577) |
| playground | `playground.canvas.add`, `playground.canvas.list`, `playground.canvas.move`, `playground.canvas.remove`, `playground.canvas.restore` | [development/parity/route-tool-parity.json:733](parity/route-tool-parity.json#L733) |
| plugin | `plugin.callRead`, `plugin.connect`, `plugin.control`, `plugin.controlSettings.connect`, `plugin.controlSettings.disconnect`, `plugin.controlSettings.get`, `plugin.controlSettings.grant`, `plugin.controlSettings.inventory`, `plugin.describe`, `plugin.file`, `plugin.install`, `plugin.layers`, `plugin.listLocal`, `plugin.prepareInstall`, `plugin.previewUpload`, `plugin.readNotes`, `plugin.remove`, `plugin.removeImprovement`, `plugin.saveImprovement`, `plugin.saveNotes`, `plugin.searchLocal`, `plugin.trashData` | [development/parity/route-tool-parity.json:1607](parity/route-tool-parity.json#L1607) |
| recording | `recording.open`, `recording.prepareReview` | [development/parity/route-tool-parity.json:1745](parity/route-tool-parity.json#L1745) |
| schedule | `schedule.background`, `schedule.confirm`, `schedule.createFromRecipe`, `schedule.dismiss`, `schedule.list`, `schedule.pin`, `schedule.previewRecipe`, `schedule.propose`, `schedule.recipes`, `schedule.retryDelivery` | [development/parity/route-tool-parity.json:1784](parity/route-tool-parity.json#L1784) |
| secrets | `secrets.answer`, `secrets.create`, `secrets.requestCredential`, `secrets.rotate`, `secrets.set_redact_in_chat` | [development/parity/route-tool-parity.json:237](parity/route-tool-parity.json#L237) |
| security | `security.inspect` | [plugins/agent/security-guidance/plugin.json:30](../plugins/agent/security-guidance/plugin.json#L30) |
| settings | `settings.get`, `settings.local_access.get`, `settings.local_access.set` | [apps/desktop/src/main/app-data-ipc.ts:42](../apps/desktop/src/main/app-data-ipc.ts#L42) |
| sheet | `sheet.add_sheet`, `sheet.duplicate`, `sheet.format`, `sheet.inspect`, `sheet.listLocal`, `sheet.openLocal`, `sheet.query`, `sheet.recalc`, `sheet.rename`, `sheet.saveResult`, `sheet.setRange`, `sheet.trash` | [development/parity/route-tool-parity.json:2252](parity/route-tool-parity.json#L2252) |
| skill | `skill.accept`, `skill.archive`, `skill.catalog`, `skill.enable`, `skill.fileRead`, `skill.fileWrite`, `skill.history`, `skill.import`, `skill.list`, `skill.mark`, `skill.read`, `skill.reject`, `skill.restore`, `skill.review`, `skill.rollback`, `skill.search`, `skill.status`, `skill.terminal` | [development/parity/route-tool-parity.json:1927](parity/route-tool-parity.json#L1927) |
| stickies | `stickies.delete`, `stickies.list`, `stickies.move`, `stickies.unpin`, `stickies.update` | [development/parity/route-tool-parity.json:730](parity/route-tool-parity.json#L730) |
| tab | `tab.extract_table`, `tab.screenshot`, `tab.scroll`, `tab.select`, `tab.snapshot`, `tab.wait_for` | [plugins/agent/browser-tab/protocol.mjs:24](../plugins/agent/browser-tab/protocol.mjs#L24) |
| task | `task.answers`, `task.approveDraft`, `task.context`, `task.log`, `task.references`, `task.run`, `task.saveDraft`, `task.saveReference`, `task.siteNotes` | [development/parity/route-tool-parity.json:2011](parity/route-tool-parity.json#L2011) |
| taskRun | `taskRun.complete`, `taskRun.draft`, `taskRun.progress`, `taskRun.references`, `taskRun.review`, `taskRun.skill` | [development/parity/route-tool-parity.json:2042](parity/route-tool-parity.json#L2042) |
| template | `template.install` | [development/parity/route-tool-parity.json:2491](parity/route-tool-parity.json#L2491) |
| trash | `trash.retention`, `trash.setRetention` | [development/parity/route-tool-parity.json:2147](parity/route-tool-parity.json#L2147) |
| ui | `ui.open_keys` | [development/parity/route-tool-parity.json:590](parity/route-tool-parity.json#L590) |
| undo | `undo.apply` | [development/parity/route-tool-parity.json:2568](parity/route-tool-parity.json#L2568) |
| video | `video.generate` | [plugins/agent/video-gen/plugin.json:20](../plugins/agent/video-gen/plugin.json#L20) |
| view | `view.action`, `view.catalog`, `view.create`, `view.delete`, `view.duplicate`, `view.edit`, `view.editorOpen`, `view.editorPatch`, `view.editorSelection`, `view.effectDecision`, `view.inspect`, `view.office`, `view.pageExport`, `view.pageImport`, `view.pageImportReview`, `view.patch`, `view.pluginPageAccess`, `view.pluginPageCommand`, `view.pluginPageMount`, `view.pluginPageRelease`, `view.pluginPages`, `view.readLocal`, `view.recordWrite`, `view.rename`, `view.reorder`, `view.resolve`, `view.samples.list`, `view.samples.load`, `view.save`, `view.templateInstall`, `view.templateReview`, `view.templateSearch`, `view.templateUpgrade`, `view.trash`, `view.undo`, `view.undoReorder`, `view.update`, `view.widgetEvent`, `view.widgetMount`, `view.widgetRelease`, `view.widgetSearch`, `view.writeSlot` | [apps/desktop/src/main/composition/view-inspection.ts:21](../apps/desktop/src/main/composition/view-inspection.ts#L21) |
| visualization | `visualization.change`, `visualization.list`, `visualization.open`, `visualization.save`, `visualization.search` | [development/parity/route-tool-parity.json:275](parity/route-tool-parity.json#L275) |
| watch | `watch.delete`, `watch.update` | [development/parity/route-tool-parity.json:708](parity/route-tool-parity.json#L708) |
| weather | `weather.forecast` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| web | `web.fetch` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| work | `work.setBrowserAccess` | [development/parity/route-tool-parity.json:1855](parity/route-tool-parity.json#L1855) |
| workspace | `workspace.backup.cancelRestore`, `workspace.backup.create`, `workspace.backup.download`, `workspace.backup.restore`, `workspace.setup.complete`, `workspace.setup.engines`, `workspace.setup.read` | [development/parity/route-tool-parity.json:596](parity/route-tool-parity.json#L596) |

### Deliberate owner actions

The parity manifest explicitly assigns the following controls to the owner. Keep these boundaries and test the existing assistant handoff wherever a read, draft or link is available.

| Control | Boundary | Manifest source |
| --- | --- | --- |
| `difm:commands:invoke/chat.answerChoice` | Both chat surfaces use the human-only typed chat.answerChoice callback. The assistant can open the card with assistant_ask_choice but cannot answer it. | [development/parity/route-tool-parity.json:3](parity/route-tool-parity.json#L3) |
| `difm:chat:answer-approval` | Only the operator may answer an approval. The typed chat.answerApproval command is available to the trusted renderer. | [development/parity/route-tool-parity.json:7](parity/route-tool-parity.json#L7) |
| `difm:action-modes:request/permission` | The owner shares and approves a Chrome tab from the extension. The assistant can check and revoke the grant. | [development/parity/route-tool-parity.json:184](parity/route-tool-parity.json#L184) |
| `difm:api-keys:open` | Opens the private API keys dialog. | [development/parity/route-tool-parity.json:229](parity/route-tool-parity.json#L229) |
| `difm:api-keys:request/connect` | Manage credentials and their connections in the private API Keys dialog. | [development/parity/route-tool-parity.json:233](parity/route-tool-parity.json#L233) |
| `difm:api-keys:request/custom` | Manage credentials and their connections in the private API Keys dialog. | [development/parity/route-tool-parity.json:240](parity/route-tool-parity.json#L240) |
| `difm:api-keys:request/remove` | Manage credentials and their connections in the private API Keys dialog. | [development/parity/route-tool-parity.json:252](parity/route-tool-parity.json#L252) |
| `difm:api-keys:request/save` | Manage credentials and their connections in the private API Keys dialog. | [development/parity/route-tool-parity.json:259](parity/route-tool-parity.json#L259) |
| `difm:api-keys:request/test` | Manage credentials and their connections in the private API Keys dialog. | [development/parity/route-tool-parity.json:266](parity/route-tool-parity.json#L266) |
| `difm:audio:request/save` | The owner can bind private vault credentials to voice providers. | [development/parity/route-tool-parity.json:363](parity/route-tool-parity.json#L363) |
| `difm:audio:request/transcribe` | The owner records audio with the chat microphone. | [development/parity/route-tool-parity.json:377](parity/route-tool-parity.json#L377) |
| `difm:backup:cancel-restore` | Owner cancels a staged restore. | [development/parity/route-tool-parity.json:384](parity/route-tool-parity.json#L384) |
| `difm:backup:download` | Owner chooses where to save a backup archive. | [development/parity/route-tool-parity.json:398](parity/route-tool-parity.json#L398) |
| `difm:backup:restore` | Owner stages a destructive workspace restore. | [development/parity/route-tool-parity.json:407](parity/route-tool-parity.json#L407) |
| `difm:chat:save-references` | The owner selects references to grant to this conversation. | [development/parity/route-tool-parity.json:541](parity/route-tool-parity.json#L541) |
| `difm:chat:upload-files` | Owner file selection and consent boundary. | [development/parity/route-tool-parity.json:566](parity/route-tool-parity.json#L566) |
| `difm:commands:answer` | Answers a command proposal on behalf of the owner. | [development/parity/route-tool-parity.json:570](parity/route-tool-parity.json#L570) |
| `difm:commands:invoke/chat.saveReferences` | Grant access only after the owner selects the references. | [development/parity/route-tool-parity.json:644](parity/route-tool-parity.json#L644) |
| `difm:commands:invoke/commands.answer` | The owner alone may answer a workspace approval from the trusted renderer. | [development/parity/route-tool-parity.json:812](parity/route-tool-parity.json#L812) |
| `difm:commands:invoke/pdf.export` | The owner chooses the download destination. | [development/parity/route-tool-parity.json:820](parity/route-tool-parity.json#L820) |
| `difm:commands:invoke/pdf.signingRespond` | Only the owner can supply the artwork for the active signature creation request. | [development/parity/route-tool-parity.json:857](parity/route-tool-parity.json#L857) |
| `difm:commands:invoke/pdf.signingAdopt` | The owner saves or removes reusable signature artwork. | [development/parity/route-tool-parity.json:864](parity/route-tool-parity.json#L864) |
| `difm:computer-use:request/start` | The owner selects the apps to grant and starts computer control. | [development/parity/route-tool-parity.json:916](parity/route-tool-parity.json#L916) |
| `difm:library:import` | User-selected local file. | [development/parity/route-tool-parity.json:1060](parity/route-tool-parity.json#L1060) |
| `difm:library:request/export` | The owner chooses the local export path and the download runs directly. | [development/parity/route-tool-parity.json:1082](parity/route-tool-parity.json#L1082) |
| `difm:library:request/extract-save` | Human review and save of extracted values. | [development/parity/route-tool-parity.json:1091](parity/route-tool-parity.json#L1091) |
| `difm:library:request/mediaReview` | Owner reviews a pending media edit before it is applied. | [development/parity/route-tool-parity.json:1121](parity/route-tool-parity.json#L1121) |
| `difm:library:request/pick` | User-selected local files. | [development/parity/route-tool-parity.json:1153](parity/route-tool-parity.json#L1153) |
| `difm:library:request/share` | User decides what the assistant can access. | [development/parity/route-tool-parity.json:1165](parity/route-tool-parity.json#L1165) |
| `difm:logins:request/decide` | The owner reviews or revokes password-fill approvals. | [development/parity/route-tool-parity.json:1189](parity/route-tool-parity.json#L1189) |
| `difm:logins:request/delete` | Use the private Passwords workspace to manage saved credentials. | [development/parity/route-tool-parity.json:1193](parity/route-tool-parity.json#L1193) |
| `difm:logins:request/export` | Use the private Passwords workspace to manage saved credentials. | [development/parity/route-tool-parity.json:1200](parity/route-tool-parity.json#L1200) |
| `difm:logins:request/import` | Use the private Passwords workspace to manage saved credentials. | [development/parity/route-tool-parity.json:1207](parity/route-tool-parity.json#L1207) |
| `difm:logins:request/pending` | The owner reviews or revokes password-fill approvals. | [development/parity/route-tool-parity.json:1219](parity/route-tool-parity.json#L1219) |
| `difm:logins:request/preview` | Use the private Passwords workspace to manage saved credentials. | [development/parity/route-tool-parity.json:1223](parity/route-tool-parity.json#L1223) |
| `difm:logins:request/reveal` | Use the private Passwords workspace to manage saved credentials. | [development/parity/route-tool-parity.json:1230](parity/route-tool-parity.json#L1230) |
| `difm:logins:request/revoke` | The owner reviews or revokes password-fill approvals. | [development/parity/route-tool-parity.json:1237](parity/route-tool-parity.json#L1237) |
| `difm:logins:request/write` | Use the private Passwords workspace to manage saved credentials. | [development/parity/route-tool-parity.json:1241](parity/route-tool-parity.json#L1241) |
| `difm:mcp:grant` | Owner controls the assistant's permissions. | [development/parity/route-tool-parity.json:1269](parity/route-tool-parity.json#L1269) |
| `difm:memory:mutate/decide` | Human approval for proposed memory. | [development/parity/route-tool-parity.json:1301](parity/route-tool-parity.json#L1301) |
| `difm:messaging:request/connect` | Owner connects credentials. | [development/parity/route-tool-parity.json:1320](parity/route-tool-parity.json#L1320) |
| `difm:pdf:import` | User-selected local file. | [development/parity/route-tool-parity.json:1447](parity/route-tool-parity.json#L1447) |
| `difm:pdf:save` | Owner chooses the local export path. | [development/parity/route-tool-parity.json:1484](parity/route-tool-parity.json#L1484) |
| `difm:pdf:share` | User decides what the assistant can access. | [development/parity/route-tool-parity.json:1488](parity/route-tool-parity.json#L1488) |
| `difm:pdf:sign-adopt` | Owner adopts or removes their reusable signature and initials. | [development/parity/route-tool-parity.json:1492](parity/route-tool-parity.json#L1492) |
| `difm:pdf:sign-update/clear` | The owner clears an applied signing value. | [development/parity/route-tool-parity.json:1535](parity/route-tool-parity.json#L1535) |
| `difm:plugins:connect` | Owner grants access through a frontend credential or consent flow. | [development/parity/route-tool-parity.json:1599](parity/route-tool-parity.json#L1599) |
| `difm:plugins:control-settings/connect` | The owner sets the plugin connection or device grants. | [development/parity/route-tool-parity.json:1603](parity/route-tool-parity.json#L1603) |
| `difm:plugins:control-settings/disconnect` | The owner sets the plugin connection or device grants. | [development/parity/route-tool-parity.json:1610](parity/route-tool-parity.json#L1610) |
| `difm:plugins:control-settings/grant` | The owner sets the plugin connection or device grants. | [development/parity/route-tool-parity.json:1622](parity/route-tool-parity.json#L1622) |
| `difm:schedules:request/confirm` | Human approval for a proposed schedule. | [development/parity/route-tool-parity.json:1789](parity/route-tool-parity.json#L1789) |
| `difm:schedules:request/dismiss` | Human decision on proposed schedule. | [development/parity/route-tool-parity.json:1803](parity/route-tool-parity.json#L1803) |
| `difm:secrets:answer` | Private human-only credential card submission. | [development/parity/route-tool-parity.json:1865](parity/route-tool-parity.json#L1865) |
| `difm:secrets:rotate` | Owner rotates a saved value. | [development/parity/route-tool-parity.json:1887](parity/route-tool-parity.json#L1887) |
| `difm:skills:enable` | Owner grants an imported skill's capabilities. | [development/parity/route-tool-parity.json:1934](parity/route-tool-parity.json#L1934) |
| `difm:skills:request/reject` | This reviewed skill workflow action is available to the owner in Chat or Skills. | [development/parity/route-tool-parity.json:1971](parity/route-tool-parity.json#L1971) |
| `difm:views:request/editorPatch/accept` | The owner accepts pending editor suggestions. | [development/parity/route-tool-parity.json:2197](parity/route-tool-parity.json#L2197) |
| `difm:views:request/effectDecision` | The owner decides whether to execute the proposed effect. | [development/parity/route-tool-parity.json:2293](parity/route-tool-parity.json#L2293) |
| `difm:views:request/pageImport` | Owner selects a local page file to import. | [development/parity/route-tool-parity.json:2363](parity/route-tool-parity.json#L2363) |
| `difm:views:request/pageImportReview` | Human review of an imported page before it is added. | [development/parity/route-tool-parity.json:2367](parity/route-tool-parity.json#L2367) |
| `difm:views:request/templateReview` | Human review of a template before it is added. | [development/parity/route-tool-parity.json:2494](parity/route-tool-parity.json#L2494) |
| `difm:commands:invoke/chat.openPublicLink` | Owner opens the plugin setup URL in their browser. Use the channel setup guidance to describe the steps. | [development/parity/route-tool-parity.json:4108](parity/route-tool-parity.json#L4108) |
| `difm:commands:invoke/messaging.connect` | Owner submits the channel credential using the private Settings form. | [development/parity/route-tool-parity.json:4128](parity/route-tool-parity.json#L4128) |
| `difm:commands:invoke/pdf.share` | User decides what the assistant can access. | [development/parity/route-tool-parity.json:4213](parity/route-tool-parity.json#L4213) |
| `difm:commands:invoke/library.export` | The owner chooses the local export path and the download runs directly. | [development/parity/route-tool-parity.json:4222](parity/route-tool-parity.json#L4222) |
| `difm:commands:invoke/view.pageImportReview` | Human review of an imported page before it is added. | [development/parity/route-tool-parity.json:4343](parity/route-tool-parity.json#L4343) |
| `difm:commands:invoke/view.pageImport` | Owner selects a local page file to import. | [development/parity/route-tool-parity.json:4347](parity/route-tool-parity.json#L4347) |
| `difm:commands:invoke/view.effectDecision` | The owner decides whether to execute the proposed effect. | [development/parity/route-tool-parity.json:4351](parity/route-tool-parity.json#L4351) |

### Fixture-scoped unavailable entries

The startup snapshot checks failed tool definitions. The following catalog entries are unavailable in this fixture’s default scope. For each family, test a legitimately granted scope before changing visibility. Renderer-only human operations should keep their existing boundaries.

| Family | IDs | Registration or parity reference |
| --- | --- | --- |
| audio | `audio.save`, `audio.synthesize`, `audio.transcribe`, `audio.transcribeVoiceNote` | [apps/desktop/src/main/audio.ts:157](../apps/desktop/src/main/audio.ts#L157) |
| chat | `chat.answerApproval`, `chat.answerChoice`, `chat.openPublicLink`, `chat.readReferences`, `chat.redact`, `chat.resolveFiles`, `chat.saveReferences`, `chat.uploadFiles` | [apps/desktop/src/main/desktop-chat-main.ts:191](../apps/desktop/src/main/desktop-chat-main.ts#L191) |
| commands | `commands.answer` | [apps/desktop/src/main/commands/service.ts:171](../apps/desktop/src/main/commands/service.ts#L171) |
| deck | `deck.chart`, `deck.image`, `deck.preview` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| diagnostics | `diagnostics.render.record` | [apps/desktop/src/main/composition/diagnostics/commands.ts:78](../apps/desktop/src/main/composition/diagnostics/commands.ts#L78) |
| document | `document.get`, `document.image`, `document.import`, `document.list`, `document.preview` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| file | `file.ocrPreview`, `file.saveExtraction` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| files | `files.preview`, `files.snapshot` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| goal | `goal.claimContinuation` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| integration | `integration.add`, `integration.credential` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| keys | `keys.connect`, `keys.custom`, `keys.list`, `keys.remove`, `keys.save`, `keys.test` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| library | `library.drop`, `library.export`, `library.getLocal`, `library.listLocal`, `library.mediaReview`, `library.mediaState`, `library.mediaUndo`, `library.pick`, `library.play`, `library.preview`, `library.share`, `library.text` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| logins | `logins.manage` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| memory | `memory.create`, `memory.decide`, `memory.list` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| messaging | `messaging.connect`, `messaging.list` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| notification | `notification.acknowledge` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| pdf | `pdf.export`, `pdf.observe_page`, `pdf.pick`, `pdf.preview`, `pdf.readLocal`, `pdf.share`, `pdf.signingAdopt`, `pdf.signingEdit`, `pdf.signingRespond`, `pdf.signingState`, `pdf.viewerAsset` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| phone | `phone.saveAttachment` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| plugin | `plugin.connect`, `plugin.controlSettings.connect`, `plugin.controlSettings.disconnect`, `plugin.controlSettings.get`, `plugin.controlSettings.grant`, `plugin.controlSettings.inventory`, `plugin.file`, `plugin.layers`, `plugin.listLocal`, `plugin.previewUpload` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| schedule | `schedule.confirm`, `schedule.dismiss` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| secrets | `secrets.answer`, `secrets.create`, `secrets.rotate` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| sheet | `sheet.listLocal`, `sheet.openLocal` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| skill | `skill.accept`, `skill.archive`, `skill.enable`, `skill.history`, `skill.list`, `skill.mark`, `skill.reject`, `skill.restore`, `skill.review`, `skill.rollback`, `skill.status` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| tab | `tab.click`, `tab.extract_table`, `tab.fill`, `tab.navigate`, `tab.screenshot`, `tab.scroll`, `tab.select`, `tab.snapshot`, `tab.submit`, `tab.wait_for` | [plugins/agent/browser-tab/protocol.mjs:17](../plugins/agent/browser-tab/protocol.mjs#L17) |
| taskRun | `taskRun.complete`, `taskRun.draft`, `taskRun.progress`, `taskRun.references`, `taskRun.skill` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| view | `view.action`, `view.create`, `view.duplicate`, `view.edit`, `view.editorOpen`, `view.editorPatch`, `view.editorSelection`, `view.effectDecision`, `view.office`, `view.pageExport`, `view.pageImport`, `view.pageImportReview`, `view.patch`, `view.pluginPageCommand`, `view.pluginPageMount`, `view.pluginPageRelease`, `view.pluginPages`, `view.readLocal`, `view.recordWrite`, `view.rename`, `view.reorder`, `view.resolve`, `view.save`, `view.templateInstall`, `view.templateReview`, `view.templateSearch`, `view.trash`, `view.undoReorder`, `view.widgetEvent`, `view.widgetMount`, `view.widgetRelease`, `view.widgetSearch`, `view.writeSlot` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |
| workspace | `workspace.backup.cancelRestore`, `workspace.backup.create`, `workspace.backup.download`, `workspace.backup.restore`, `workspace.setup.complete`, `workspace.setup.read` | [development/parity/route-tool-parity.json:1](parity/route-tool-parity.json#L1) |

## Code coverage by workspace

Percentages are weighted by instrumented totals and truncated to two decimals. Root includes development scripts, evals, journeys and paths outside declared workspace packages. A dash denotes a zero denominator.

| Workspace | Lines | Branches |
| --- | --- | --- |
| Overall | 27.44% (34,743/126,591) | 66.78% (6,254/9,365) |
| Root | 20.86% (4,538/21,746) | 70.48% (1,796/2,548) |
| apps/desktop | 37.30% (9,569/25,650) | 66.05% (1,557/2,357) |
| features/admin | 26.74% (1,217/4,551) | 67.69% (220/325) |
| features/chat | 30.02% (2,428/8,087) | 67.29% (393/584) |
| features/documents | 34.94% (2,725/7,799) | 71.59% (736/1,028) |
| features/extensions | 21.10% (2,028/9,611) | 66.31% (254/383) |
| features/learning | 0.00% (0/808) | 0.00% (0/22) |
| features/library-media | 25.84% (1,820/7,041) | 73.91% (204/276) |
| features/messaging-notify | 0.00% (0/2,436) | 0.00% (0/36) |
| features/notes-office | 1.40% (35/2,490) | 10.00% (6/60) |
| features/secrets-vault | 8.37% (275/3,285) | 34.48% (20/58) |
| features/tasks | 17.97% (1,494/8,313) | 74.14% (413/557) |
| features/views-design | 8.83% (648/7,334) | 31.87% (73/229) |
| packages/commands | 75.52% (429/568) | 52.22% (47/90) |
| packages/contracts | 88.42% (6,334/7,163) | 76.68% (273/356) |
| packages/editor | 0.00% (0/1,686) | 0.00% (0/13) |
| packages/mcp-oauth | 0.00% (0/73) | 0.00% (0/4) |
| packages/memory | 0.00% (0/341) | 0.00% (0/7) |
| packages/notifications | 0.00% (0/337) | 0.00% (0/7) |
| packages/pdf | 1.56% (33/2,103) | 37.83% (14/37) |
| packages/scheduler | 8.88% (59/664) | 70.58% (24/34) |
| packages/sheets | 0.00% (0/974) | 0.00% (0/13) |
| packages/sortable-nav | 0.00% (0/1,347) | 0.00% (0/17) |
| packages/storage | 68.00% (17/25) | 84.21% (16/19) |
| plugins/agent/difm-calendar | 78.22% (855/1,093) | 70.49% (172/244) |
| plugins/agent/email | 0.00% (0/351) | 0.00% (0/5) |
| plugins/agent/meetings | 33.42% (239/715) | 64.28% (36/56) |

## Reproducibility and test counts

- Code coverage TAP totals {'tests': 818, 'pass': 815, 'fail': 1, 'cancelled': 0, 'skipped': 0, 'todo': 2}. Tool coverage TAP totals {'tests': 124, 'pass': 124, 'fail': 0, 'cancelled': 0, 'skipped': 0, 'todo': 0}. Before and after test definitions are identical because this change contains reporting only.
- Used a frozen lockfile, the pinned package-manager version, system Chromium and system FFmpeg in a disposable Playwright cache after the CDN denied the download. Local test logs, LCOV, V8 counters, full inventories, profiles and videos are excluded from the commit.
- `pnpm run gates` and `pnpm run check:quick` use the verified integration base. The report-only commit needs no fail-before/pass-after code regression.
- c8 captures the Node test processes. The tool fixture supplies an explicit child environment without `NODE_V8_COVERAGE`, so its web-host subprocess can exercise behavior without adding c8 line hits. [development/tool-coverage/fixture.mjs:46](tool-coverage/fixture.mjs#L46)
- Static sidebar inventory measured 31 entries and 66 workflow-tagged cases, of which nine are held out. The existing gate expects one fifth. [evals/lib/coverage.mjs:67](../evals/lib/coverage.mjs#L67)
- The fallback browser evidence checks depend on a verified AINSEP checkout. Managed Chromium also applies its existing extension installation policy. [evals/lib/ainsep.mjs:17](../evals/lib/ainsep.mjs#L17)

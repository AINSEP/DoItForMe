# Wave 1B · M4 Calendar plugin and Meetings · 2026-12-08

Base `codex/refactor` at `985687bacac9a6285a5ba5ff2721e40a619450d1`, as dispatched. Delivery branch `codex/rf-m4`.

## Verification with the serial-lease patch applied locally

- `pnpm run gates` passed with local Calendar and Meetings installed and `DIFM_GUARD_BASE=985687bacac9a6285a5ba5ff2721e40a619450d1`. Gates built Electron main, preload and the renderer, and emitted the loopback web host. Parity, transport, tools, typecheck, build, feature conformance, guards and the static playbook check passed. Vite size and Fontconfig cache warnings were nonblocking.
- `pnpm run guards:fixtures` passed. No test suites, evals, journeys, Vitest, or Playwright ran.
- Setup used Node 24.22.3 and pinned pnpm 10.33.2. The lease lockfile change only adds the Meetings importer. The branch on its own is not gate-ready until the coordinator applies the lease patch.

| Guard allowance | Before | After |
| --- | ---: | ---: |
| General | 587 | 578 |
| R1d errors | 329 | 322 |
| Storage | 114 | 114 |
| Total | 1,030 | 1,014 |

The general guard retired eight hook-injection rows and one complexity row. R1d retired five catch-uses-error and two catch-reporter-copy rows. Storage kept 55 store sites, 114 schema entries, and zero raw transactions or statements. No new allowances or frozen-path edits.

Installed channel and command deltas were zero. Parity found 694 route and IPC entries with zero classification errors, 406 visible command/bridge IDs and 132 UI-only IDs. The transport guard found 51 command aliases, 23 Library aliases across two wires, four lifecycle/continuation channels, three Notes mutation aliases, five Phone aliases, ten preload event lifecycles and 85 compatibility invokes. The neutral Calendar and Recording DTO leaves and preload sources are unchanged.

## Installed and Calendar-absent builds

The absent build used a separate worktree with the same implementation and lease patch. Only `plugins/agent/difm-calendar` was omitted. `pnpm run gates` passed in both configurations.

| Emitted behavior | Local Calendar installed | Local Calendar omitted |
| --- | --- | --- |
| Electron and loopback web host | Same compiled Calendar binder finds the optional bundled entry and can mount commands, storage and the Calendar channel handler | Same binder returns before mounting because the optional entry is missing |
| Renderer | Optional lazy page reference, 286,119-byte Calendar JS chunk, 7,471-byte Calendar CSS chunk, and plugin page locale | No lazy page reference, dedicated Calendar JS or CSS, or page locale marker. Calendar navigation is filtered by loader presence |
| Other bundled components | Meetings entry and separate Google Calendar manifest present | Both still present and byte-identical |

The installed renderer emitted 250 JS assets and the absent renderer emitted 249. The three translated strings referenced independently by the shell and Dashboard remain host-owned in both builds. The absent build kept all 694 route and IPC classifications valid and had 393 visible command/bridge IDs instead of 406, as expected when the 13 local Calendar entries are absent. Electron's compiled Calendar binding and its loopback web counterpart were byte-identical across the two builds.

## Calendar, Meetings, and demo-sensitive behavior

- **Calendar.** The host now uses `renderer/composition/calendar-loader.ts` for the optional lazy page and picks up the plugin's Spanish catalog through an optional locale loader. The Calendar page catalog moved into the plugin. The three existing strings used by the shell and Dashboard stay in the host dictionary, with identical translations. `bindCalendar`, the Calendar wire, and the plugin's schema, store, commands, edit/delete/restore implementation and day/time-zone handling have no source diff. The `calendarEvent` Trash collection and event IDs are unchanged. The separate Google Calendar plugin was not edited or used as a fallback.
- **Meetings.** The bundled plugin owns command registration, recorder state, controls, review draft, and Spanish copy. Both main hosts use the same binding. The host retains checked sender dispatch, wire parsing, window lifecycle, timers and clock, and Library/Trash/Chat access. The renderer binding injects the existing stable recording actions, microphone hook, and shared UI. No `apps/desktop/src/features/{calendar,meeting}` code remains.
- **Approvals, chat and registry.** The approval component and recording registration moved. The command IDs, descriptions, risks, revision inputs, approval copy and routes, Library/transcript handling, and scoped chat grant kept their existing behavior. The ChatPanel import is a coordinator-only caller change. Chat dispatch itself and central registry sources were not edited.
- **Microphone contract review only.** Assistant-initiated start from chat still requires approval and a single eligible attached client. User start still uses the calling attachment scope. Permission denial reports `failed/permission` for the matching recording and does not enter the save path. Stop still requires the active recording ID and sends its instruction to that recording's originating client. Renderer replies require the same sender and ID, and other clients cannot supply the bytes. The stop and permission deadlines, capture duration/size and canonical Base64 check are unchanged. This is source and wire evidence, not an OS permission or microphone test.

## Risks and limits

The shipped configuration needs the coordinator patch before integration. Calendar absence evidence covers a build whose source and server bundle omit the local Calendar plugin, not hot removal of a plugin from an already built renderer. No tests, evals, journeys, Vitest, Playwright, app launch, microphone sessions, or owner data were used. The owner Mac demo check remains the place to exercise installed/absent navigation, local timed and all-day events through edit/delete/restore, and microphone permission and multi-window behavior.

## Changed-path manifest

Committed implementation paths relative to the repository root. This report is the only additional committed path.

```text
D	apps/desktop/src/features/calendar/contracts/index.ts
D	apps/desktop/src/features/calendar/renderer/index.ts
D	apps/desktop/src/features/meeting/contracts/index.ts
D	apps/desktop/src/features/meeting/renderer/MeetingActionReview.tsx
D	apps/desktop/src/features/meeting/renderer/capture.ts
M	apps/desktop/src/main/composition/slices/meeting.ts
A	apps/desktop/src/renderer/composition/calendar-loader.ts
A	apps/desktop/src/renderer/composition/meeting-capture.ts
A	apps/desktop/src/renderer/composition/meeting.tsx
A	apps/desktop/src/renderer/composition/optional-plugin-locales.ts
R087	apps/desktop/src/renderer/i18n/calendar-i18n.ts	plugins/agent/difm-calendar/src/react/calendar-i18n.ts
A	plugins/agent/meetings/index.mjs
A	plugins/agent/meetings/package.json
R064	apps/desktop/src/features/meeting/main/recorder.ts	plugins/agent/meetings/src/main/recorder.ts
R067	apps/desktop/src/features/meeting/renderer/MeetingApproval.tsx	plugins/agent/meetings/src/react/MeetingApproval.tsx
R085	apps/desktop/src/features/meeting/renderer/RecordingDialog.tsx	plugins/agent/meetings/src/react/RecordingDialog.tsx
R051	apps/desktop/src/features/meeting/renderer/index.ts	plugins/agent/meetings/src/react/index.ts
R100	apps/desktop/src/renderer/i18n/meeting-i18n.ts	plugins/agent/meetings/src/react/meeting-i18n.ts
R100	apps/desktop/src/features/meeting/renderer/meeting.css	plugins/agent/meetings/src/react/meeting.css
A	plugins/agent/meetings/src/react/ports.ts
R075	apps/desktop/src/features/meeting/renderer/recording-controls.tsx	plugins/agent/meetings/src/react/recording-controls.tsx
R082	apps/desktop/src/features/meeting/renderer/review-draft.ts	plugins/agent/meetings/src/react/review-draft.ts
R073	apps/desktop/src/features/meeting/main/index.ts	plugins/agent/meetings/src/tools/index.ts
```

## Serial-lease changes for the coordinator

The paths below were applied locally for validation and are not in this branch commit. The patch is against M4 plus the dispatched base. It includes the shared composition bootstrap, renderer call sites and dictionaries, the loopback Vite allowlist, compiler scope, narrow guard models, declining guard snapshots and the lockfile importer. Apply only in the serial integration checkout.

Copy the unified diff block to a file and apply it with `git apply`. Its application was checked against the branch contents.

```text
M	apps/desktop/src/main/composition/index.ts
M	apps/desktop/src/renderer/App.tsx
M	apps/desktop/src/renderer/components/ChatPanel.tsx
M	apps/desktop/src/renderer/components/CommandPrompts.tsx
M	apps/desktop/src/renderer/i18n/dictionaries.ts
M	apps/desktop/src/renderer/main.tsx
M	apps/desktop/src/renderer/shell/WorkspacePage.tsx
M	apps/desktop/src/web-host/vite-renderer.ts
M	apps/desktop/tsconfig.scripts.json
M	development/quality/error-baseline.json
M	development/quality/guard-baseline.json
M	development/scripts/lib/guard-boundaries.mjs
M	development/scripts/lib/guard-catalogs.mjs
M	pnpm-lock.yaml
```

```diff
diff --git a/apps/desktop/src/main/composition/index.ts b/apps/desktop/src/main/composition/index.ts
index f16362fb..d190b2fe 100644
--- a/apps/desktop/src/main/composition/index.ts
+++ b/apps/desktop/src/main/composition/index.ts
@@ -61,7 +61,7 @@ export async function startServices(input: ServicePorts): Promise<CompositionSer
     report: diagnostics.record, changed: () => publishChange({ channel: scheduleChangedChannel }) }, { registry, t: integrations.t, schedulePower: ports.schedulePower });
   slices.libraryMedia.registerTranscriptionCommands({ registry, ...library, ...pluginTools, fixture: ports.transcriptionFixture });
   const calendar = await slices.calendar.bindCalendar({ ports, assertSender, commands, integrations, schedules });
-  const { references, recording } = slices.meeting.wireRecording({ ...ports, registry, commands, assertSender, library, notes, chats, trash });
+  const { references, recording } = await slices.meeting.wireRecording({ ...ports, registry, commands, assertSender, library, notes, chats, trash });
   const { ready, startChat } = stageChat({ ports, integrations, workspace, communication, library, credentialRequests, schedules, diagnostics });
   const chatFiles = bindChatFiles({ ...ports, library, conversations, references, registry });
   wireAppData({ db, ipcMain, assertSender, values, registry, views, publishChange, commands, tasks, library, trash, calendar, report: diagnostics.record, dialogs: { dialog: integrations.dialog, getWindow: ports.window } });
@@ -81,7 +81,7 @@ export async function startServices(input: ServicePorts): Promise<CompositionSer
   const close = bindShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications,
     messaging, incoming, phone, learning, browser, audio, stopTracker: tracker.stop, logger, closeBackups },
   { registry, ipcMain, assertSender, trash, values, changed: trashChanged, cleanup, logger, historyReady, report: diagnostics.record },
-  [audio.stop, detachReaders, () => recording.close(), commands.close, closeLogins, () => computer.close(), () => integrations.modes.close()]);
+  [audio.stop, detachReaders, () => recording?.close(), commands.close, closeLogins, () => computer.close(), () => integrations.modes.close()]);
   startChat();
   return { chat, closeAudioWindow: audio.closeWindow, stickyDesktop: bindStickyDesktop(notes.stickies, integrations.locale, registry), widgetFrame: views.widgetFrame, close };
 }
diff --git a/apps/desktop/src/renderer/App.tsx b/apps/desktop/src/renderer/App.tsx
index f34ad650..9f58f71a 100644
--- a/apps/desktop/src/renderer/App.tsx
+++ b/apps/desktop/src/renderer/App.tsx
@@ -14,9 +14,9 @@ import { HOME_PANEL_ID, type PageContent } from './nav/panels.ts';
 import { rendererRecovery } from './diagnostics/port.ts';
 import { rememberWorkspaceBeforeChat } from '../features/first-call/renderer/index.ts';
 import { assistantContextAt } from './assistant-context.ts';
-import { bindFilesActions, bindMeetingActions, invoke } from './bridge.ts';
+import { bindFilesActions, invoke } from './bridge.ts';
 import { replacePageHash } from './page-history.ts';
-import { useMeetingControls } from '../features/meeting/renderer/index.ts';
+import { useMeetingControls } from './composition/meeting.tsx';
 import { useI18n, useT } from '@jini-ai/ui';
 import type { RendererSlots } from './composition/slots.ts';
 import type { AssistantAction } from '../contracts/assistant-context.ts';
@@ -123,7 +123,7 @@ export function App({ model: baseModel, bridge, slots, recovery = rendererRecove
   const drawerOpen = useNarrowWindow({ below: DRAWER_BELOW }) && dock.dockOpen;
   const [approvalSlot, setApprovalSlot] = useState<HTMLDivElement | null>(null);
   const [secretsVersion, refreshSecrets] = useState(0);
-  const meeting = useMeetingControls(bindMeetingActions(recording), chatPage, dock.setDockOpen);
+  const meeting = useMeetingControls(recording, chatPage, dock.setDockOpen);
   return (
     <div className="difm-shell" data-wrap-tabs={presentation.preferences.wrapTabs}>
       <CommandPrompts bridge={commands} logins={logins} showAssistant={showAssistant} />
diff --git a/apps/desktop/src/renderer/components/ChatPanel.tsx b/apps/desktop/src/renderer/components/ChatPanel.tsx
index d3b8f5a3..c81e4a97 100644
--- a/apps/desktop/src/renderer/components/ChatPanel.tsx
+++ b/apps/desktop/src/renderer/components/ChatPanel.tsx
@@ -1,5 +1,4 @@
-import type { MeetingReviewDraft } from '../../features/meeting/contracts/index.ts';
-import { useMeetingReviewDraft, type MeetingComposer } from '../../features/meeting/renderer/index.ts';
+import { useMeetingReviewDraft, type MeetingComposer, type MeetingReviewDraft } from '../composition/meeting.tsx';
 import { currentAssistantContext, useAssistantObject } from '../assistant-context.ts';
 import { useI18n, useT } from '@jini-ai/ui';
 import { useEffect, useMemo, useRef, useState } from 'react';
diff --git a/apps/desktop/src/renderer/components/CommandPrompts.tsx b/apps/desktop/src/renderer/components/CommandPrompts.tsx
index 98df46b0..65504e7a 100644
--- a/apps/desktop/src/renderer/components/CommandPrompts.tsx
+++ b/apps/desktop/src/renderer/components/CommandPrompts.tsx
@@ -1,4 +1,4 @@
-import { MeetingApproval, isMeetingApproval } from '../../features/meeting/renderer/index.ts';
+import { MeetingApproval, isMeetingApproval } from '../composition/meeting.tsx';
 import { useT } from '@jini-ai/ui';
 import { LoginApprovalPrompt } from '../pages/passwords/LoginApprovalPrompt.tsx';
 import { WorkspaceConfirmation } from '../shared/WorkspaceDialog.tsx';
diff --git a/apps/desktop/src/renderer/i18n/dictionaries.ts b/apps/desktop/src/renderer/i18n/dictionaries.ts
index a83fe0d4..244ecc37 100644
--- a/apps/desktop/src/renderer/i18n/dictionaries.ts
+++ b/apps/desktop/src/renderer/i18n/dictionaries.ts
@@ -2,8 +2,7 @@ import { memoryDiagnosticsEs } from '@difm/admin';
 import { recoveryEn, recoveryEs } from './recovery-i18n.ts';
 import { actionModesEn, actionModesEs, browserEs, chatEs, notificationsEs, schedulesEs, shellEs, workspaceEs } from '@difm/contracts';
 import { libraryEs } from '@difm/library-media';
-import { calendarEs } from './calendar-i18n.ts';
-import { meetingEs } from './meeting-i18n.ts';
+import { calendarEs, meetingEs } from '../composition/optional-plugin-locales.ts';
 import { slidesEs } from '../pages/slides/slides-i18n.ts';
 import { designEs } from '../pages/design/design-i18n.ts';
 import { notesEs, officeEs } from '@difm/notes-office';
@@ -37,6 +36,13 @@ function mergeCatalogs(...catalogs: (Readonly<Record<string, string>> | undefine
   return Object.assign(Object.create(null) as Record<string, string>, ...catalogs);
 }

+// The shell and Dashboard compile without the optional Calendar pages.
+const calendarHostEs = {
+  'Loading calendar…': 'Cargando calendario…',
+  'All day': 'Todo el día',
+  'Calendar refresh failed. Showing the last available events.': 'No se pudo actualizar el calendario. Se muestran los últimos eventos disponibles.',
+};
+
 export const dictionaries = {
   // Jini fills {name} with the transport wrapper's tool id (often a bare "Invoke"), so the running label drops it.
   en: mergeCatalogs(SETTINGS_DIALOG_DICTIONARIES.en, actionModesEn, recoveryEn, { 'Running {name}…': 'Working…' }),
@@ -62,6 +68,7 @@ export const dictionaries = {
     pdfsEs,
     sheetsEs,
     schedulesEs,
+    calendarHostEs,
     calendarEs,
     taskRunnerEs,
     tasksEs,
diff --git a/apps/desktop/src/renderer/main.tsx b/apps/desktop/src/renderer/main.tsx
index fd5d1762..bcbe9963 100644
--- a/apps/desktop/src/renderer/main.tsx
+++ b/apps/desktop/src/renderer/main.tsx
@@ -15,7 +15,7 @@ import { installTooltips } from './components/tooltips.ts';
 import { applyFirstPaintAppearance } from './appearance.ts';
 import { BrowserConfirmations } from './web/BrowserConfirmations.tsx';
 import { createNavModel } from './nav/nav-model.ts';
-import { loadCalendarPage } from '../features/calendar/renderer/index.ts';
+import { loadCalendarPage } from './composition/calendar-loader.ts';
 import { DIFM_PANELS, HOME_PANEL_ID } from './nav/panels.ts';
 import remixIcons from '@jini-ai/ui/remixicon.css?inline';
 import './styles.css';
diff --git a/apps/desktop/src/renderer/shell/WorkspacePage.tsx b/apps/desktop/src/renderer/shell/WorkspacePage.tsx
index 9823d839..81340531 100644
--- a/apps/desktop/src/renderer/shell/WorkspacePage.tsx
+++ b/apps/desktop/src/renderer/shell/WorkspacePage.tsx
@@ -1,7 +1,7 @@
 import { lazy, Suspense } from 'react';
 import { useT } from '@jini-ai/ui';
 import { calendarUi } from '../composition/calendar-ui.ts';
-import { loadCalendarPage } from '../../features/calendar/renderer/index.ts';
+import { loadCalendarPage } from '../composition/calendar-loader.ts';
 import { dashboardPage } from '../../contracts/dashboard.ts';
 import Dashboard from '../pages/Dashboard.tsx';
 import type { RendererSlots } from '../composition/slots.ts';
@@ -34,7 +34,7 @@ import { SCHEDULES_PANEL_ID, type DifmPanel } from '../nav/panels.ts';

 const pages = { activity: Activity, plugins: Plugins, 'agent-plugins': AgentPlugins, skills: Skills, integrations: Integrations, secrets: Secrets, playground: Playground } as const;

-const CalendarPage = loadCalendarPage ? lazy(loadCalendarPage) : () => null;
+const CalendarPage = loadCalendarPage ? lazy(loadCalendarPage) : undefined;
 const SchedulesPage = lazy(() => import('../../features/schedules/renderer/index.ts'));

 const LibraryPage = lazy(() => import('../pages/library/LibraryPage.tsx'));
@@ -53,12 +53,19 @@ function renderLocalFilePage({ panel, pdf, library, t }: {
   </AdminPresentation>;
 }

-function renderWorkPage({ panel, notes, memory, schedules, calendar, tasks, chat, t }: {
-  panel: DifmPanel; calendar?: DifmBridge['calendar']; tasks?: TasksBridge; notes?: NotesBridge; memory?: MemoryBridge; schedules?: SchedulesBridge; chat?: ChatBridge; t: ReturnType<typeof useT>;
+function renderCalendar({ calendar, tasks, schedules, t }: {
+  calendar?: DifmBridge['calendar']; tasks?: TasksBridge; schedules?: SchedulesBridge; t: ReturnType<typeof useT>;
 }) {
-  if (panel.id === 'calendar' && calendar) return <AdminPresentation><Suspense fallback={<p role="status">{t('Loading calendar…')}</p>}>
+  if (!calendar || !CalendarPage) return;
+  return <AdminPresentation><Suspense fallback={<p role="status">{t('Loading calendar…')}</p>}>
     <CalendarPage ui={calendarUi} bridge={calendar} onTasksChanged={tasks?.onChanged} onSchedulesChanged={schedules?.onChanged} />
   </Suspense></AdminPresentation>;
+}
+
+function renderWorkPage({ panel, notes, memory, schedules, calendar, tasks, chat, t }: {
+  panel: DifmPanel; calendar?: DifmBridge['calendar']; tasks?: TasksBridge; notes?: NotesBridge; memory?: MemoryBridge; schedules?: SchedulesBridge; chat?: ChatBridge; t: ReturnType<typeof useT>;
+}) {
+  if (panel.id === 'calendar') return renderCalendar({ calendar, tasks, schedules, t });
   const notesPage = renderNoteWorkspace({ id: panel.id, bridge: notes });
   if (notesPage) return notesPage;
   if (panel.id === MEMORY_PANEL_ID) return <AdminPresentation>
diff --git a/apps/desktop/src/web-host/vite-renderer.ts b/apps/desktop/src/web-host/vite-renderer.ts
index 88267a8f..f1ec3391 100644
--- a/apps/desktop/src/web-host/vite-renderer.ts
+++ b/apps/desktop/src/web-host/vite-renderer.ts
@@ -21,7 +21,7 @@ export async function createWebRenderer({ appRoot, userData, token, port }: { ap
   const renderer = path.join(appRoot, 'src', 'renderer');
   const workspace = path.resolve(appRoot, '../..');
   const featureSources = globSync('src/features/*/{renderer,contracts}', { cwd: appRoot }).map((folder) => path.join(appRoot, folder));
-  const pluginPages = globSync('plugins/agent/difm-calendar/src/{react,core}', { cwd: workspace }).map((folder) => path.join(workspace, folder));
+  const pluginPages = globSync('plugins/agent/{difm-calendar,meetings}/src/{react,core}', { cwd: workspace }).map((folder) => path.join(workspace, folder));
   const livePackages = globSync('features/*/src/{core,react}', { cwd: workspace })
     .map((folder) => normalizePath(realpathSync(path.join(workspace, folder))));
   const server = await createServer({
diff --git a/apps/desktop/tsconfig.scripts.json b/apps/desktop/tsconfig.scripts.json
index 4bf8fbc2..3ef8bb22 100644
--- a/apps/desktop/tsconfig.scripts.json
+++ b/apps/desktop/tsconfig.scripts.json
@@ -11,5 +11,5 @@
     "allowImportingTsExtensions": true,
     "customConditions": ["@difm/source"]
   },
-  "include": ["scripts/**/*.ts", "src/**/*.test.ts", "vite.config.mts", "../../plugins/agent/**/*.mts"]
+  "include": ["scripts/**/*.ts", "src/**/*.test.ts", "vite.config.mts", "../../plugins/agent/**/*.mts", "../../plugins/agent/meetings/src/tools/**/*.ts"]
 }
diff --git a/development/quality/error-baseline.json b/development/quality/error-baseline.json
index 2b12d5fc..66dfd8b3 100644
--- a/development/quality/error-baseline.json
+++ b/development/quality/error-baseline.json
@@ -5,8 +5,6 @@
     {"rule":"errors/catch-reporter-copy","file":"apps/desktop/scripts/measure-chat-turns.ts","key":"main().catch:5793e0b73a8098a83781:978fc1fd7ef66991f026","related":[],"value":1},
     {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/features/files/main/service.ts","key":"bindFileEdits/remove:91e3d39b40190ff2818c","related":[],"value":1},
     {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/features/files/renderer/use-files.ts","key":"useFileAction/useCallback:7a8bb76632e2f329947a:6f49cdbd80e1b95d5e64","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/features/meeting/main/recorder.ts","key":"Recorder/#save:3a5cf2b3a2e291bfcdc9","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/features/meeting/renderer/recording-controls.tsx","key":"useRecordingFeedback/run:fa46c2a01b00f43f0b7c","related":[],"value":1},
     {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/main/audio.ts","key":"bindProviderCall/ReturnStatement:0df91b995bb664255eae:970aacd318c184219e98","related":[],"value":1},
     {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/main/background-residency.ts","key":"bindBackgroundResidency/attach/save:942e0fe0b1954dfd0463","related":[],"value":1},
     {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/main/background-residency.ts","key":"bindBackgroundResidency/attach:fc64748f3d124519273a","related":[],"value":1},
@@ -86,11 +84,6 @@
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/files/main/search.ts","key":"bindContentReader/noteBody:0042d444534bc8837cfc","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/files/main/service.ts","key":"bindFileTags/update/(pending.get(key) ?? Promise.resolve()).catch:b1f7303dc5ce75f2b496:1193b7f146e455598bb4","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/files/renderer/ViewerPage.tsx","key":"LibraryActions/JsxExpression:b1f7303dc5ce75f2b496/run:7b1c1e0c1b5b6a464e50:44b738ef869e8374346b","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/meeting/main/recorder.ts","key":"Recorder/#save:8e6d753d29e5b4b8db53","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/meeting/renderer/capture.ts","key":"890059d4e49ddf02a507:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/meeting/renderer/capture.ts","key":"bindCapture/record/bridge.renderer({ action: 'failed', id, reason }).catch:b1f7303dc5ce75f2b496:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/meeting/renderer/capture.ts","key":"bindCapture/record/onStart/ready.catch:b1f7303dc5ce75f2b496:e66ca77d40a9705b81e0","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/meeting/renderer/capture.ts","key":"e27f126a70fbe37db935:ffcc3c2c616bc87a01a5","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/ainsep/service.ts","key":"bindAinsep/status/liveBrowsers(connect, launch, signal).catch:b1f7303dc5ce75f2b496:e360190997659002045e","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/ainsep/service.ts","key":"bindPrepareRun/ReturnStatement:bcea41d140889424616c/session?.close({}).catch:b1f7303dc5ce75f2b496:5fa8c711247d70f5c653","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/ainsep/service.ts","key":"bindPrepareRun/ReturnStatement:bcea41d140889424616c:cc499e85e4cd2e52b456","related":[],"value":1},
diff --git a/development/quality/guard-baseline.json b/development/quality/guard-baseline.json
index cfb7a777..0cb4b1e1 100644
--- a/development/quality/guard-baseline.json
+++ b/development/quality/guard-baseline.json
@@ -1114,62 +1114,6 @@
       "related": [],
       "value": 1
     },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/meeting/renderer/MeetingApproval.tsx",
-      "key": "[\"MeetingApproval\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/meeting/renderer/RecordingDialog.tsx",
-      "key": "[\"RecordingDialog\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/meeting/renderer/recording-controls.tsx",
-      "key": "[\"DiscardRecordingDialog\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/meeting/renderer/recording-controls.tsx",
-      "key": "[\"MicStatus\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/meeting/renderer/recording-controls.tsx",
-      "key": "[\"RecordingMessage\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/meeting/renderer/recording-controls.tsx",
-      "key": "[\"RecordingTranscription\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/meeting/renderer/recording-controls.tsx",
-      "key": "[\"RecordingTranscription\",\"useTranscriptionProviders\",\"ba76a79e7b7f709d7896\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/meeting/renderer/recording-controls.tsx",
-      "key": "[\"TranscriptionChoice\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
     {
       "rule": "hooks/not-injected",
       "file": "apps/desktop/src/renderer/audio/ChatAudio.tsx",
@@ -4194,13 +4138,6 @@
       "related": [],
       "value": 12
     },
-    {
-      "rule": "lint/sonarjs/cognitive-complexity",
-      "file": "apps/desktop/src/features/meeting/renderer/capture.ts",
-      "key": "bindCapture/record:refactorFunction",
-      "related": [],
-      "value": 12
-    },
     {
       "rule": "lint/sonarjs/cognitive-complexity",
       "file": "apps/desktop/src/main/plugins/post-write.ts",
diff --git a/development/scripts/lib/guard-boundaries.mjs b/development/scripts/lib/guard-boundaries.mjs
index 1c03e37e..590e1733 100644
--- a/development/scripts/lib/guard-boundaries.mjs
+++ b/development/scripts/lib/guard-boundaries.mjs
@@ -36,8 +36,16 @@ const loaders = new Map([
 const optionalLoaders = new Map([
   [`${appRoot}/src/main/composition/slices/calendar.ts\0pathToFileURL(entry).href`,
     ['difm-calendar', 'index.mjs']],
-  [`${appRoot}/src/features/calendar/renderer/index.ts\0import.meta.glob<CalendarPageModule>('../../../../../../plugins/agent/difm-calendar/src/react/calendar-page.tsx')`,
+  [`${appRoot}/src/renderer/composition/calendar-loader.ts\0import.meta.glob<CalendarPageModule>('../../../../../plugins/agent/difm-calendar/src/react/calendar-page.tsx')`,
     ['difm-calendar', 'src/react/calendar-page.tsx']],
+  [`${appRoot}/src/renderer/composition/optional-plugin-locales.ts\0import.meta.glob<Readonly<Record<string, string>>>('../../../../../plugins/agent/difm-calendar/src/react/calendar-i18n.ts', { eager: true, import: 'calendarEs' })`,
+    ['difm-calendar', 'src/react/calendar-i18n.ts']],
+  [`${appRoot}/src/renderer/composition/optional-plugin-locales.ts\0import.meta.glob<Readonly<Record<string, string>>>('../../../../../plugins/agent/meetings/src/react/meeting-i18n.ts', { eager: true, import: 'meetingEs' })`,
+    ['meetings', 'src/react/meeting-i18n.ts']],
+  [`${appRoot}/src/main/composition/slices/meeting.ts\0pathToFileURL(entry).href`,
+    ['meetings', 'index.mjs']],
+  [`${appRoot}/src/renderer/composition/meeting.tsx\0import.meta.glob<MeetingModule>('../../../../../plugins/agent/meetings/src/react/index.ts', { eager: true })`,
+    ['meetings', 'src/react/index.ts']],
   [`${appRoot}/src/renderer/composition/audio-provider.ts\0import.meta.glob<BrowserAudioProvider>('../../../../../plugins/agent/browser-speech/audio-browser.mjs', {\n  eager: true, import: 'audioProvider',\n})`,
     ['browser-speech', 'audio-browser.mjs']],
 ]);
diff --git a/development/scripts/lib/guard-catalogs.mjs b/development/scripts/lib/guard-catalogs.mjs
index 9086214a..11d2dffb 100644
--- a/development/scripts/lib/guard-catalogs.mjs
+++ b/development/scripts/lib/guard-catalogs.mjs
@@ -6,6 +6,8 @@ import { locate, parseSource } from './guard-source.mjs';
 import { posix, resolver, workspaces } from './guard-workspaces.mjs';

 const dictionaries = 'apps/desktop/src/renderer/i18n/dictionaries.ts';
+const optionalLocales = 'apps/desktop/src/renderer/composition/optional-plugin-locales.ts';
+const pluginLocalePath = /^\.\.\/\.\.\/\.\.\/\.\.\/\.\.\/plugins\/agent\/[\w-]+\/src\/react\/[\w-]+-i18n\.ts$/u;
 const derivedCatalog = /^Object\.fromEntries\(Object\.keys\(([\w$]+)\)\.map\(\((\w+)\) => \[\2, (?:([\w$]+)\.get\(\2\) \?\? )?\2\]\)\)$/u;

 export function placeholders(text) {
@@ -107,6 +109,21 @@ function catalogReader(root) {
     }
     return { entries };
   }
+  function optionalLocale(mod, node) {
+    if (mod.file !== optionalLocales || !ts.isIdentifier(node.expression)) return;
+    const glob = mod.definitions.get(node.expression.text)?.node;
+    if (!glob || !ts.isCallExpression(glob) || glob.expression.getText(mod.sf) !== 'import.meta.glob') return;
+    const [file, options] = glob.arguments;
+    const specifier = node.argumentExpression.text;
+    if (!file || !ts.isStringLiteralLike(file) || file.text !== specifier || !pluginLocalePath.test(specifier) ||
+        !options || !ts.isObjectLiteralExpression(options)) return;
+    const props = new Map(options.properties.filter(ts.isPropertyAssignment).map(({ name, initializer }) => [propertyName(name), initializer]));
+    const name = props.get('import');
+    if (props.get('eager')?.kind !== ts.SyntaxKind.TrueKeyword || !name || !ts.isStringLiteralLike(name)) return;
+    const pluginRoot = path.resolve(root, path.dirname(mod.file), specifier, '../../..');
+    if (!existsSync(path.join(pluginRoot, 'plugin.json'))) return { entries: new Map() };
+    return exported(imported(mod, specifier), name.text);
+  }
   function evaluate(mod, node) {
     if (ts.isStringLiteralLike(node)) return { text: node.text, file: mod.file, ...locate(mod.sf, node.getStart(mod.sf)) };
     if (ts.isObjectLiteralExpression(node)) return object(mod, node);
@@ -114,6 +131,8 @@ function catalogReader(root) {
     if (ts.isIdentifier(node)) return reference(mod, node.text);
     if (ts.isPropertyAccessExpression(node)) return evaluate(mod, node.expression)?.entries?.get(node.name.text);
     if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
+      const optional = optionalLocale(mod, node);
+      if (optional) return optional;
       const value = evaluate(mod, node.expression)?.entries?.get(node.argumentExpression.text);
       if (value !== undefined) return value;
       fail(mod, node);
diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml
index 9c166365..0c99d9cc 100644
--- a/pnpm-lock.yaml
+++ b/pnpm-lock.yaml
@@ -1406,6 +1406,31 @@ importers:
         specifier: ^10.6.2
         version: 10.6.4

+  plugins/agent/meetings:
+    dependencies:
+      '@difm/commands':
+        specifier: workspace:*
+        version: link:../../../packages/commands
+      '@difm/contracts':
+        specifier: workspace:*
+        version: link:../../../packages/contracts
+      '@jini-ai/chat':
+        specifier: 0.7.8
+        version: 0.7.8(f672cc67cdae2d02580fc85d30712bf8)
+      '@jini-ai/ui':
+        specifier: 0.7.8
+        version: 0.7.8(@dnd-kit/core@6.3.1(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(@dnd-kit/sortable@10.0.0(@dnd-kit/core@6.3.1(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(react@19.3.1))(@dnd-kit/utilities@3.2.2(react@19.3.1))(@mcp-ui/client@7.1.1(@cfworker/json-schema@4.1.8)(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(@radix-ui/react-slot@1.5.2(@types/react-dom@19.3.0(@types/react@19.3.3))(@types/react@19.3.3)(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(class-variance-authority@0.7.1)(clsx@2.1.1)(parse5@8.0.1)(react-dom@19.3.1(react@19.3.1))(react@19.3.1)(zod@4.6.7)
+      react:
+        specifier: 19.3.1
+        version: 19.3.1
+      zod:
+        specifier: 4.6.7
+        version: 4.6.7
+    devDependencies:
+      '@types/react':
+        specifier: 19.3.3
+        version: 19.3.3
+
 packages:

   '@ag-ui/core@1.0.4':
```

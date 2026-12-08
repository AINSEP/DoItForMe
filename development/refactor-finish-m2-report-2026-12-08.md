# Wave 1B · M2 Tasks · 2026-12-08

Implemented section M2 from `development/codex-jobs/rf-wave1b-1208.md` on `codex/rf-m2`, based on `codex/refactor` at `985687bacac9a6285a5ba5ff2721e40a619450d1` as dispatched.

## Extraction

- Tasks now owns the execution action decoder, scoped turn plan, tool visibility and receipt checks, delayed stop, bound task queries, tracker file validation and decoding, action-source authorization and reads, scheduled engine policy, and chat-retention selection. Composition supplies checked sender and registry dispatch, current file grants and visibility, chat streaming and lifecycle, diagnostics, database ownership, and Trash.
- Record persistence and task subtype routes are unchanged. Task and attempt IDs, draft and reference operations, schedule and run IDs, cron/one-shot selection, time zones, delivery and retry entry points remain on the original contracts. The schedule adapter retains token accounting, abort and terminal stream ordering, and system-attributed chat Trash. The tracker parser case moved unchanged. The retention cases moved behind the port with a feature fixture, and the actual Trash and event-log purge fixture stays with the app bridge.
- First-call wire schemas already reside in `@difm/contracts`. Their remaining schema helper moved to a neutral contract leaf. Pure renderer metadata marks live in renderer/shared. DOM snapshots and pre-chat workspace capture live in renderer composition. Priority fields and indicators, task table windowing and styles, and chat-table presentation live in Tasks. The existing public Tasks pagination is retained and its unused app wrapper removed. Schedules keeps a separate lazy renderer entry, outside Meeting’s static review import.
- Views owns node-display and inspection projection. The app host supplies current revision, visibility, and live binding resolution. The two legacy leaves now forward only `pageEntity` and `isTaskBinding` / `resolveNodeDisplay`, respectively. All 13 frozen canvas files are untouched.

## Verification

- Node 24.22.3 and pinned pnpm 10.33.2. Dependencies installed from the existing lockfile.
- `DIFM_GUARD_BASE=985687bacac9a6285a5ba5ff2721e40a619450d1 pnpm run gates` passed with the coordinator diff applied locally. The Electron main, preload, renderer and web host builds completed. The guard checked the frozen files against their adoption commit.
- `pnpm run guards:fixtures` passed. No tests, evals, journeys, Vitest, Playwright, app launch, port 5176 or owner data.

| Guard allowances | Before | After |
| --- | ---: | ---: |
| General | 587 | 575 |
| R1d error | 329 | 326 |
| Storage | 114 | 114 |
| Total | 1,030 | 1,015 |

The lease removes four legacy boundary edges, five type-cycle edges, two uninjected-hook findings, one complexity finding and three R1d error findings. Normalized cycles remain at two runtime edges and fall from 48 to 43 type-involving edges. No recapture, allowance increase, adoption-size change, or frozen rekey.

## Wires, commands and demo paths

- Zero channel, command, risk or visibility deltas. Gates reported 694 route/IPC keys, zero classification errors, 406 visible command/bridge IDs, and 132 UI-only IDs. The transport inventory still reports 51 command aliases, 23 Library aliases on two wires, four lifecycle/continuation channels, three Notes mutation aliases, five Phone aliases, ten preload event lifecycles, and 85 legacy invokes. Preload and parity inventories are byte-identical.
- `difm:tasks:open` and task-execution IPC moved to the Tasks host bridge. Both still assert the sender before parsing or dispatch and still use the same user attribution and registered command IDs. Task execution keeps the same run, refresh and review envelope translations. `view.inspect` keeps the same command, schema, chat visibility and revision checks.
- No Calendar plugin, chat dispatch, approval, or command registry implementation changes. Calendar renderer composition only changes where it imports the same metadata producers. Desktop chat attaches its existing reporter to the task stop adapter. The scheduled engine carries through the same background profile and now reports unexpected budget or cancellation callback errors. The task and inspection command registration callsites move without adding registrars.

## C1 handoff and risks

- `desktop-agent-turn-policy.ts` still calls the compatibility `taskTurnPlan` port and imports command MCP and phone types. `desktop-chat-main.ts` still supplies the lifecycle callback and scoped registrations. `composition/chat-commands.ts` still binds receipt tracking via the compatibility module. The Tasks feature no longer imports the desktop chat/turn policy. C1 still owns runtime planner injection, registry/caller/approval seams, grant projection, and Activity observer wiring.
- Verification is Linux static/build evidence. It does not exercise a real engine cancellation or scheduled run, legacy owner data, UI layout, or Mac demo behavior. The coordinator should reconcile the import-only caller edits with the other 1B jobs before landing, especially Files page marks and Views renderer/inspection wiring.

## Changed-path manifest

Branch changes with Git rename detection, followed by the report itself.

```text
D	apps/desktop/src/features/first-call/contracts/index.ts
D	apps/desktop/src/features/first-call/renderer/TaskListPage.tsx
M	apps/desktop/src/features/first-call/renderer/index.ts
M	apps/desktop/src/features/page-check/contracts/index.ts
D	apps/desktop/src/features/schedules/contracts/index.ts
D	apps/desktop/src/features/schedules/main/index.ts
D	apps/desktop/src/features/schedules/renderer/index.ts
D	apps/desktop/src/features/tasks-run/contracts/execution.ts
D	apps/desktop/src/features/tasks-run/contracts/index.ts
D	apps/desktop/src/features/tasks-run/main/action-items.ts
D	apps/desktop/src/features/tasks-run/main/drafts.ts
D	apps/desktop/src/features/tasks-run/main/index.ts
D	apps/desktop/src/features/tasks-run/main/navigation.ts
D	apps/desktop/src/features/tasks-run/main/references.ts
D	apps/desktop/src/features/tasks-run/main/runner.ts
M	apps/desktop/src/main/composition/bridges/tasks-chat.ts
A	apps/desktop/src/main/composition/bridges/tasks-ipc.ts
R074	apps/desktop/src/main/scheduler/chat-retention.test.ts	apps/desktop/src/main/composition/bridges/tasks-schedules.test.ts
M	apps/desktop/src/main/composition/bridges/tasks-schedules.ts
A	apps/desktop/src/main/composition/bridges/tasks-sources.ts
M	apps/desktop/src/main/composition/slices/tasks.ts
R087	apps/desktop/src/features/page-check/main/index.ts	apps/desktop/src/main/composition/view-inspection.ts
D	apps/desktop/src/main/scheduler/engine.ts
M	apps/desktop/src/main/task-runner-host.ts
D	apps/desktop/src/main/tasks/tracker.ts
A	apps/desktop/src/renderer/composition/page-check.ts
M	apps/desktop/src/renderer/composition/page-context.ts
A	apps/desktop/src/renderer/composition/tasks-schedules.tsx
M	apps/desktop/src/renderer/composition/tasks.tsx
A	apps/desktop/src/renderer/shared/page-context-marks.ts
R056	apps/desktop/src/main/action-items/source.ts	features/tasks/src/adapters/action-items/source.ts
M	features/tasks/src/adapters/index.ts
A	features/tasks/src/adapters/schedule/chat-retention.test.ts
R072	apps/desktop/src/main/scheduler/chat-retention.ts	features/tasks/src/adapters/schedule/chat-retention.ts
A	features/tasks/src/adapters/schedule/engine.ts
A	features/tasks/src/adapters/tasks/tracker-file.ts
R100	apps/desktop/src/main/tasks/tracker.test.ts	features/tasks/src/adapters/tasks/tracker.test.ts
M	features/tasks/src/core/index.ts
R089	apps/desktop/src/features/page-check/main/task-query.ts	features/tasks/src/core/page-query.ts
R065	apps/desktop/src/features/first-call/renderer/PriorityField.tsx	features/tasks/src/react/board/PriorityField.tsx
R073	apps/desktop/src/features/first-call/renderer/PriorityIndicator.tsx	features/tasks/src/react/board/PriorityIndicator.tsx
R100	apps/desktop/src/features/first-call/renderer/chat-table.css	features/tasks/src/react/board/chat-table.css
R100	apps/desktop/src/features/first-call/renderer/chat-table.ts	features/tasks/src/react/board/chat-table.ts
R100	apps/desktop/src/features/first-call/renderer/priority-indicator.css	features/tasks/src/react/board/priority-indicator.css
R100	apps/desktop/src/features/page-check/renderer/index.ts	features/tasks/src/react/board/task-table-window.ts
R100	apps/desktop/src/features/page-check/renderer/task-table.css	features/tasks/src/react/board/task-table.css
M	features/tasks/src/react/index.ts
A	features/tasks/src/tools/execution-wire.ts
M	features/tasks/src/tools/index.ts
A	features/tasks/src/tools/run-host.ts
A	features/views-design/src/core/node-display.ts
R095	apps/desktop/src/features/page-check/main/inspect.ts	features/views-design/src/tools/views/inspect.ts
A	packages/contracts/src/first-call.ts
A	packages/contracts/src/view-bindings.ts
A	development/refactor-finish-m2-report-2026-12-08.md
```

Coordinator-only paths, which are not in the branch commit.

```text
M	apps/desktop/src/features/files/renderer/FoldersWorkspace.tsx
M	apps/desktop/src/features/files/renderer/ViewerPage.tsx
M	apps/desktop/src/main/chat-ipc.test.ts
M	apps/desktop/src/main/chat-render-tool.ts
M	apps/desktop/src/main/composition/bridges/notes-office.ts
M	apps/desktop/src/main/composition/bridges/views-records.ts
M	apps/desktop/src/main/composition/index.ts
M	apps/desktop/src/main/composition/ports.ts
M	apps/desktop/src/main/composition/slices/schedules.ts
M	apps/desktop/src/main/composition/slices/views-design.ts
M	apps/desktop/src/main/composition/workspace.ts
M	apps/desktop/src/main/desktop-chat-main.ts
M	apps/desktop/src/main/views/embedded-tools.ts
M	apps/desktop/src/renderer/App.tsx
M	apps/desktop/src/renderer/assistant-context.ts
M	apps/desktop/src/renderer/components/AppSidebar.tsx
M	apps/desktop/src/renderer/components/ChatDataView.tsx
M	apps/desktop/src/renderer/composition/admin-dashboard.tsx
M	apps/desktop/src/renderer/composition/calendar-ui.ts
M	apps/desktop/src/renderer/composition/notes-office.tsx
M	apps/desktop/src/renderer/pages/library/LibraryPage.tsx
M	apps/desktop/src/renderer/shell/WorkspacePage.tsx
M	apps/desktop/src/renderer/views/EmbeddedEditor.tsx
M	apps/desktop/src/renderer/views/ViewTable.tsx
M	apps/desktop/src/renderer/views/live-data.ts
M	apps/desktop/src/renderer/web/browser-bridge.ts
M	development/quality/error-baseline.json
M	development/quality/guard-baseline.json
M	features/views-design/src/core/index.ts
M	features/views-design/src/tools/index.ts
M	packages/contracts/src/index.ts
```

## Serial-lease changes for the coordinator

The branch alone will fail gates because these caller, composition-root, contract export, and guard updates are intentionally absent. The patch below is the locally verified integration delta. Apply it on top of M2, reconcile concurrent edits in their owning lanes, then run gates and guard fixtures against the trusted integration base. No parity, workspace manifests, lockfile, build config, slots, or composition manifest changes are required.

To extract the patch to standard output, use the command below. Pipe it into `git apply --check` to validate it or `git apply` to apply it from the repository root.

```sh
awk '/^```diff$/ { patch=1; next } /^```$/ && patch { exit } patch' development/refactor-finish-m2-report-2026-12-08.md
```

```diff
diff --git a/apps/desktop/src/features/files/renderer/FoldersWorkspace.tsx b/apps/desktop/src/features/files/renderer/FoldersWorkspace.tsx
index 1666d9256d0b4341b261498bbed6bd9dda50130b..8d0c444757c9aee43abcdc2119df5819957ae201 100644
--- a/apps/desktop/src/features/files/renderer/FoldersWorkspace.tsx
+++ b/apps/desktop/src/features/files/renderer/FoldersWorkspace.tsx
@@ -1,6 +1,6 @@
 import { useT } from '@jini-ai/ui';
 import { TabBar } from '@jini-ai/ui/tab-strip';
-import { pageFolderTree, pageTab } from '../../first-call/renderer/index.ts';
+import { pageFolderTree, pageTab } from '../../../renderer/shared/page-context-marks.ts';
 import { Glyph } from '../../../renderer/shared/IconButton.tsx';
 import type { ConversationBridge } from '../../../contracts/bridge.ts';
 import type { TasksBridge } from '../../../contracts/tasks.ts';
diff --git a/apps/desktop/src/features/files/renderer/ViewerPage.tsx b/apps/desktop/src/features/files/renderer/ViewerPage.tsx
index ca1f12b092cf171d98cb9051e1e9a7870670e6cc..a2a837be1c126d1f85db755387d71c6ef1c5e7bf 100644
--- a/apps/desktop/src/features/files/renderer/ViewerPage.tsx
+++ b/apps/desktop/src/features/files/renderer/ViewerPage.tsx
@@ -2,7 +2,7 @@ import { useT } from '@jini-ai/ui';
 import { TabBar } from '@jini-ai/ui/tab-strip';
 import { useCallback, useEffect, useState } from 'react';
 import { libraryReference } from '../../../contracts/library.ts';
-import { pageEntity } from '../../first-call/renderer/index.ts';
+import { pageEntity } from '../../../renderer/shared/page-context-marks.ts';
 import type { ConversationBridge } from '../../../contracts/bridge.ts';
 import type { TasksBridge } from '../../../contracts/tasks.ts';
 import { Glyph, IconButton } from '../../../renderer/shared/IconButton.tsx';
diff --git a/apps/desktop/src/main/chat-ipc.test.ts b/apps/desktop/src/main/chat-ipc.test.ts
index 8f5606be279e77d2075b19f4d8f8ba4826a16d28..872826ac7d25b5d0dbbd01fabd78b8b0f6c8f1ff 100644
--- a/apps/desktop/src/main/chat-ipc.test.ts
+++ b/apps/desktop/src/main/chat-ipc.test.ts
@@ -13,7 +13,7 @@ import { CommandRegistry } from '@difm/commands';
 import { randomUUID } from 'node:crypto';
 import type { IpcMain, WebContents } from 'electron';
 import { registerAgentPickerCommands } from '@difm/chat/tools';
-import { supportsTaskRuns } from '../features/tasks-run/main/index.ts';
+import { supportsTaskRuns } from '@difm/tasks/tools';
 import { ChatAgUi } from './chat-ipc.ts';
 import { registerChatCommands, registerChatFileCommands } from './chat/tools.ts';
 import { readAgentSelection } from './desktop-agent-selection.ts';
diff --git a/apps/desktop/src/main/chat-render-tool.ts b/apps/desktop/src/main/chat-render-tool.ts
index dfe3ac9867c3be3df17d4dd7f7358e005bfc5566..4b7cb9ee67368bb8c5c1082fe0d2979d6f8b588b 100644
--- a/apps/desktop/src/main/chat-render-tool.ts
+++ b/apps/desktop/src/main/chat-render-tool.ts
@@ -1,4 +1,4 @@
-import { chatTableRowLimit, omitRedundantLiteralTypes } from '../features/first-call/contracts/index.ts';
+import { chatTableRowLimit, omitRedundantLiteralTypes } from '@difm/contracts';
 import { randomUUID } from 'node:crypto';
 import { validatedA2uiMessage } from '@jini-ai/agentic/render-surface';
 import { ToolInputError, type SurfaceEmitter, type ToolRegistration } from '@jini-ai/core';
diff --git a/apps/desktop/src/main/composition/bridges/notes-office.ts b/apps/desktop/src/main/composition/bridges/notes-office.ts
index 735ff65408fd15c49d43b8ba48582e3f5a4d1bb1..936d657965c5356e0227e54679dec4e5dd12dee2 100644
--- a/apps/desktop/src/main/composition/bridges/notes-office.ts
+++ b/apps/desktop/src/main/composition/bridges/notes-office.ts
@@ -19,7 +19,7 @@ import type { BrowserWindow, Dialog } from 'electron';
 import { actionItemsPluginId, type SourceRef } from '../../../contracts/notes.ts';
 import { actionItemsSchemaV1, migrateActionItemKinds } from '../../action-items/migration.ts';
 import { createActionReview } from '../../action-items/review-store.ts';
-import { bindActionSources, mayReadActionSource, type ScopeLookup } from '../../action-items/source.ts';
+import { bindActionSourceHost, type ScopeLookup } from './tasks-sources.ts';
 import { buildActionTools } from '../../action-items/tools.ts';
 import { bindWeeklyTasks } from '../../action-items/weekly.ts';
 import type { DesktopLibrary } from './library-resources.ts';
@@ -54,7 +54,7 @@ export function wireDesktopNotes({ db, file, library, pdf, packages, tasks, dial
   const isSticky = (id: string) => Boolean(stickies.find(id));
   const references: OfficeNotesReader = { get: notes.get, find: notes.find };
   const review = createActionReview({ db, tasks, newId, changed, trash });
-  const read = bindActionSources({ notes, documents, pdfs, api, library });
+  const sources = bindActionSourceHost({ notes, documents, pdfs, api, library, report });
   const importDocument = bindNotesPicker({ dialog, window, word });
   const enabled = () => packages.enabled({ id: actionItemsPluginId }) && packages.get({ id: actionItemsPluginId }).bundled === true;
   const weekly = bindWeeklyTasks({ db, now, review });
@@ -65,8 +65,8 @@ export function wireDesktopNotes({ db, file, library, pdf, packages, tasks, dial
     actionItems: { review, enabled },
     buildTools: ({ scopeOf }: { scopeOf: ScopeLookup }) => [
       ...buildNotesTools<CommandCaller>({ service, isSticky, requireChat: chatRun }),
-      ...buildActionTools({ read, review, enabled, weekly, scopeOf,
-        allowed: (input: { runId: string; source: SourceRef }) => enabled() && mayReadActionSource({ ...input, scopeOf, pdfs, library: library?.library, report }) }),
+      ...buildActionTools({ read: sources.read, review, enabled, weekly, scopeOf,
+        allowed: (input: { runId: string; source: SourceRef }) => enabled() && sources.allowed({ ...input, scopeOf }) }),
     ],
     registerIpc: (ipc: Mount) => mountCatalog(ipc, { service, stickies, isSticky, review, enabled, importDocument, canReadLink: noteLinkAccess({ tasks, pdfs, library, report }) }),
   };
diff --git a/apps/desktop/src/main/composition/bridges/views-records.ts b/apps/desktop/src/main/composition/bridges/views-records.ts
index b280d937d81aefa0dc5a0823f92843f8fba43db0..c5a675740667940cae8896c9085b2ae47bdfd7f3 100644
--- a/apps/desktop/src/main/composition/bridges/views-records.ts
+++ b/apps/desktop/src/main/composition/bridges/views-records.ts
@@ -1,6 +1,6 @@
 import type { DatabaseSync } from 'node:sqlite';
 import type { ViewRecords } from '@difm/views-design';
-import { bindTaskQuery, bindViewTaskQuery } from '../../../features/page-check/main/index.ts';
+import { bindTaskQuery, bindViewTaskQuery } from '@difm/tasks';
 import { createRecords } from './admin-records.ts';

 export function bindViewRecords({ db, changed, tasks }: {
diff --git a/apps/desktop/src/main/composition/index.ts b/apps/desktop/src/main/composition/index.ts
index f16362fb5d48691ef46993dc8d75e94821c251a0..93c5b802f4d348e609a328e99be1a4e9f70a1943 100644
--- a/apps/desktop/src/main/composition/index.ts
+++ b/apps/desktop/src/main/composition/index.ts
@@ -13,7 +13,7 @@ import { bindScanVision } from './bridges/library-vision.ts';
 import { bindHostFileReader } from './bridges/library-reader.ts';
 import { bindHostWordReader } from './bridges/notes-word.ts';
 import { scheduleChangedChannel } from '../../contracts/schedules.ts';
-import { bindScheduledEngine } from '../scheduler/engine.ts';
+import { bindScheduledEngine } from './bridges/tasks-schedules.ts';
 import type { ServicePorts } from './ports.ts';
 import { bindWorkspaceCredentials } from './bridges/vault-extensions.ts';
 import { wireAppData } from './bridges/admin-settings.ts';
@@ -57,7 +57,7 @@ export async function startServices(input: ServicePorts): Promise<CompositionSer
     health: [{ id: 'computer-use', check: (plugin) => plugin.contributions?.computerUse ? computer.setupIssue() : undefined }] });
   const notifications = bindNotifications({ ...ports, db, messaging, assertSender, registry, t: integrations.t });
   const schedules = slices.schedules.startSchedules({ db, chats, historyReady, tasks, skills, createDocument: views.editors.createDocument, protectedChat: runs.protectedChat,
-    trash, packages, call: mcp.callPlugin, notifications, feedReader: ports.feedReader, deliveryTargets: messaging.deliveryTargets, background: ports.background?.(values), engines: inventory.available, runEngine: bindScheduledEngine({ chat: () => ready }),
+    trash, packages, call: mcp.callPlugin, notifications, feedReader: ports.feedReader, deliveryTargets: messaging.deliveryTargets, background: ports.background?.(values), engines: inventory.available, runEngine: bindScheduledEngine({ chat: () => ready, report: diagnostics.record }),
     report: diagnostics.record, changed: () => publishChange({ channel: scheduleChangedChannel }) }, { registry, t: integrations.t, schedulePower: ports.schedulePower });
   slices.libraryMedia.registerTranscriptionCommands({ registry, ...library, ...pluginTools, fixture: ports.transcriptionFixture });
   const calendar = await slices.calendar.bindCalendar({ ports, assertSender, commands, integrations, schedules });
diff --git a/apps/desktop/src/main/composition/ports.ts b/apps/desktop/src/main/composition/ports.ts
index 4a2080679475a7813cc0d588f747684e66625877..35f0e0d4b9c414e7676dfad70835e6818940d42c 100644
--- a/apps/desktop/src/main/composition/ports.ts
+++ b/apps/desktop/src/main/composition/ports.ts
@@ -13,7 +13,7 @@ import { assertChatSender } from './transport/sender.ts';
 import { createDesktopChat } from '../desktop-chat-main.ts';
 import { registerDesktopLibrary } from './slices/library-media.ts';
 import { createDesktopSchedules } from '../scheduler-wiring.ts';
-import { type SchedulePower } from '../../features/schedules/main/index.ts';
+import { type SchedulePower } from '@difm/tasks/tools';

 export type ServicePorts = {
   memoryMetrics?: import('./diagnostics/memory.ts').MemoryHostMetrics;
diff --git a/apps/desktop/src/main/composition/slices/schedules.ts b/apps/desktop/src/main/composition/slices/schedules.ts
index 037161bd5078958a6978c7383ce3f443ccfc7a10..c1069169f7a34d847d730bdd2e6648adb33d2af3 100644
--- a/apps/desktop/src/main/composition/slices/schedules.ts
+++ b/apps/desktop/src/main/composition/slices/schedules.ts
@@ -1,7 +1,7 @@
 import { type DesktopRegistry } from '../../commands/service.ts';
 import { jsonOutput, command } from '../../commands/actions.ts';
 import { createDesktopSchedules } from '../../scheduler-wiring.ts';
-import { scheduleBackgroundCommand, type SchedulePower } from '../../../features/schedules/main/index.ts';
+import { scheduleBackgroundCommand, type SchedulePower } from '@difm/tasks/tools';

 export function startSchedules(options: Parameters<typeof createDesktopSchedules>[0], { registry, t, schedulePower }: {
   registry: DesktopRegistry; t: ((message: string) => string) | undefined; schedulePower?: SchedulePower;
diff --git a/apps/desktop/src/main/composition/slices/views-design.ts b/apps/desktop/src/main/composition/slices/views-design.ts
index 7cc5248ef714372b7c874cd28a333dc8e8d6e5d3..b58e6e06df6a067e37d0427bd67fb814f3c9ffd5 100644
--- a/apps/desktop/src/main/composition/slices/views-design.ts
+++ b/apps/desktop/src/main/composition/slices/views-design.ts
@@ -14,7 +14,7 @@ import { type EmbeddedSources } from '../../views/embedded.ts';
 import { bindViewRecords } from '../bridges/views-records.ts';
 import { userCall, type DesktopRegistry } from '../../commands/service.ts';
 import { redactSecrets } from '../../../contracts/redaction.ts';
-import { registerViewInspection } from '../../../features/page-check/main/index.ts';
+import { registerViewInspection } from '../view-inspection.ts';
 import { bindPluginToolRead, requirePluginReadTool } from '../../plugins/invoke-tool.ts';
 import { assertChatSender } from '../transport/sender.ts';
 import type { ServicePorts } from '../ports.ts';
diff --git a/apps/desktop/src/main/composition/workspace.ts b/apps/desktop/src/main/composition/workspace.ts
index 5d2b3cfcf098c14c228d02c70b17278d0b03e33b..1f320c8d259f8ccdbad09a8bdf8a63dd90911bad 100644
--- a/apps/desktop/src/main/composition/workspace.ts
+++ b/apps/desktop/src/main/composition/workspace.ts
@@ -8,12 +8,12 @@ import { userCall, type DesktopCommands, type DesktopRegistry } from '../command
 import type { IpcMainInvokeEvent } from 'electron';
 import { randomUUID } from 'node:crypto';
 import path from 'node:path';
-import { bindTaskQuery } from '../../features/page-check/main/index.ts';
+import { bindTaskQuery } from '@difm/tasks';
 import { startDesktopMessaging } from '../messaging-wiring.ts';
 import { wireDesktopNotes } from './bridges/notes-office.ts';
 import { MEMORY_CHANNELS } from '../../contracts/memory.ts';
 import { wireDesktopMemory } from '../memory-wiring.ts';
-import { bindTrackerImport } from '../tasks/tracker.ts';
+import type { bindTrackerImport } from '@difm/tasks/adapters';
 import { registerTaskIpc } from '../tasks/ipc.ts';
 import { registerSkillAccess } from '../skills/access.ts';
 import { createAppValues } from '../app-values.ts';
diff --git a/apps/desktop/src/main/desktop-chat-main.ts b/apps/desktop/src/main/desktop-chat-main.ts
index e557470f4a84ded59d2ff8099ff66fc27485470a..39f384670967cc799da5721932204dda145da653 100644
--- a/apps/desktop/src/main/desktop-chat-main.ts
+++ b/apps/desktop/src/main/desktop-chat-main.ts
@@ -146,8 +146,8 @@ function startHost({ registry, bindCommands, runtime, workDir, appVersion, diagn
 }) {
   const externalWritesAllowed = () => allowExternalWrites({ tasks });
   let lifecycle: RunLifecycle | undefined;
-  const stop = bindTaskRunStop({ lifecycle: () => lifecycle });
   const report = ({ operation, error }: { operation: string; error: unknown }) => diagnostics.reporter.record({ operation, step: operation, error });
+  const stop = bindTaskRunStop({ lifecycle: () => lifecycle, report });
   const audit = bindCommandActivity({ activity, registry, report, resolveCommandId, agentForRun: (id) => activityLog.agentForRun(id) });
   const activityLog = bindRunActivity({ eventLog, activity, report, isStepPayload, observeResult: audit.observeResult,
     observeStartup: startup.observe, forgetStartup: startup.forget, observeEvalEvent,
diff --git a/apps/desktop/src/main/views/embedded-tools.ts b/apps/desktop/src/main/views/embedded-tools.ts
index 8c4e4b40d5839bfe5f7434d47a1f8406b06b7504..020f61edeabb17602dd33b948f0cd275aba49457 100644
--- a/apps/desktop/src/main/views/embedded-tools.ts
+++ b/apps/desktop/src/main/views/embedded-tools.ts
@@ -2,7 +2,7 @@ import { documentCatalog, documentReadCommands, officeCatalog, type DocumentSave
 import { workspaceFileGrants } from '../workspace-files.ts';
 import { visibleItem } from '@difm/library-media/tools';
 import { libraryItem } from '../composition/bridges/library-files.ts';
-import { officeTarget as target, parseOfficeTarget } from '../../features/first-call/contracts/index.ts';
+import { officeTarget as target, parseOfficeTarget } from '@difm/contracts';
 import type { OfficeSession } from '@difm/contracts';
 import { activeLiveDocument, isLiveDocumentPatch, readLiveDocument, updateLiveDocument } from './live-document.ts';
 import type { AssistantObject } from '../../contracts/assistant-context.ts';
diff --git a/apps/desktop/src/renderer/App.tsx b/apps/desktop/src/renderer/App.tsx
index f34ad650693e05197f4981b5ffc0e4f79c667db6..c9203538c431a22f35703aba02960a7f08c4b892 100644
--- a/apps/desktop/src/renderer/App.tsx
+++ b/apps/desktop/src/renderer/App.tsx
@@ -12,7 +12,7 @@ import { fallbackViewPanel, isWorkspacePageRoute } from './views/routes.ts';
 import { useViewerSession } from '../features/files/renderer/index.ts';
 import { HOME_PANEL_ID, type PageContent } from './nav/panels.ts';
 import { rendererRecovery } from './diagnostics/port.ts';
-import { rememberWorkspaceBeforeChat } from '../features/first-call/renderer/index.ts';
+import { rememberWorkspaceBeforeChat } from './composition/page-context.ts';
 import { assistantContextAt } from './assistant-context.ts';
 import { bindFilesActions, bindMeetingActions, invoke } from './bridge.ts';
 import { replacePageHash } from './page-history.ts';
diff --git a/apps/desktop/src/renderer/assistant-context.ts b/apps/desktop/src/renderer/assistant-context.ts
index ba7d3e0aae33a8b6ee6bf9b3c7fce891d05d95e3..fe0b2fd0971ca7edfc71503c14a528704e5e1e47 100644
--- a/apps/desktop/src/renderer/assistant-context.ts
+++ b/apps/desktop/src/renderer/assistant-context.ts
@@ -1,6 +1,6 @@
 import type { AssistantContext } from '../contracts/assistant-context.ts';
 import { readViewerContext } from '../features/files/renderer/index.ts';
-import { capturePageContext } from '../features/first-call/renderer/index.ts';
+import { capturePageContext } from './composition/page-context.ts';
 import { currentOfficeId } from '@difm/contracts';
 import { currentViewId } from './views/routes.ts';
 import { readPageHistory } from './page-history.ts';
diff --git a/apps/desktop/src/renderer/components/AppSidebar.tsx b/apps/desktop/src/renderer/components/AppSidebar.tsx
index 79f17dbbdb2df89cfa5c955b2aaf11e071f8afe8..37134f7a28cea6b146c32f44572a430d9c910135 100644
--- a/apps/desktop/src/renderer/components/AppSidebar.tsx
+++ b/apps/desktop/src/renderer/components/AppSidebar.tsx
@@ -2,7 +2,7 @@ import { Sidebar, useSidebar, type NavSections } from '@jini-ai/admin/react';
 import type { AdminNavGroup, AdminNavItem } from '@jini-ai/core/contracts/site/nav';
 import { useSidebarEmptyClickToggle } from '@jini-ai/admin/shell/hooks/use-sidebar-empty-click-toggle.hooks';
 import { useT } from '@jini-ai/ui';
-import { pageNavigation } from '../../features/first-call/renderer/index.ts';
+import { pageNavigation } from '../shared/page-context-marks.ts';
 import { FILES_PANEL_ID } from '@difm/contracts/files';
 import { LIBRARY_PANEL_ID, MEDIA_PANEL_ID } from '../pages/library/panels.ts';
 import { useNarrowWindow, RAIL_BELOW } from '../hooks/use-narrow-window.ts';
diff --git a/apps/desktop/src/renderer/components/ChatDataView.tsx b/apps/desktop/src/renderer/components/ChatDataView.tsx
index f8f5d847b3a9b8a86d3ee6b87bd3fe22751eca92..77a4a3f46a4df388bcbc4aea64a03780f18d3bed 100644
--- a/apps/desktop/src/renderer/components/ChatDataView.tsx
+++ b/apps/desktop/src/renderer/components/ChatDataView.tsx
@@ -2,7 +2,7 @@ import { useT } from '@jini-ai/ui';
 import { useEffect, useState, type FormEvent } from 'react';
 import { z as catalog } from 'zod/v3';
 import type { z } from 'zod';
-import { chatTableClass } from '../../features/first-call/renderer/index.ts';
+import { chatTableClass } from '@difm/tasks/react';
 import { dataViewComponentId, dataViewProps, type uiBlock } from '../../contracts/chat-ui.ts';
 import { readBridge } from '../bridge.ts';
 import { ViewTable } from '../views/ViewTable.tsx';
diff --git a/apps/desktop/src/renderer/composition/admin-dashboard.tsx b/apps/desktop/src/renderer/composition/admin-dashboard.tsx
index 8150976de3a4d72af36a867befa933be50097d78..801affebecf92521bebf402daf4cbfdc333036ec 100644
--- a/apps/desktop/src/renderer/composition/admin-dashboard.tsx
+++ b/apps/desktop/src/renderer/composition/admin-dashboard.tsx
@@ -1,7 +1,7 @@
 import { useEffect, useState, type ComponentProps } from 'react';
 import type { DashboardSummary } from '@difm/contracts';
 import { Dashboard as DashboardView } from '@difm/admin/react';
-import { pageDashboard } from '../../features/first-call/renderer/index.ts';
+import { pageDashboard } from '../shared/page-context-marks.ts';
 import { invoke, readBridge } from '../bridge.ts';
 import { useNotificationParameter } from '../shared/page-hash.ts';
 import { adminUi } from './admin-ui.ts';
diff --git a/apps/desktop/src/renderer/composition/calendar-ui.ts b/apps/desktop/src/renderer/composition/calendar-ui.ts
index d0a5aa7d90d81b6d32a2151086658d5f90f71d34..1e29f2c6cd69c9662b652830a76fdb5444e95daf 100644
--- a/apps/desktop/src/renderer/composition/calendar-ui.ts
+++ b/apps/desktop/src/renderer/composition/calendar-ui.ts
@@ -5,7 +5,7 @@ import { agentControl } from '../page-publication.ts';
 import { IconButton } from '../shared/IconButton.tsx';
 import { DialogForm, WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';
 import { usePageSection } from '../components/page-section.ts';
-import { pageEntity, pageTab } from '../../features/first-call/renderer/index.ts';
+import { pageEntity, pageTab } from '../shared/page-context-marks.ts';

 export const calendarUi = { useI18n, useT, usePageSection, IconButton, WorkspaceDialog, DialogForm, agentControl, pageEntity, pageTab };
 export type CalendarUi = typeof calendarUi;
diff --git a/apps/desktop/src/renderer/composition/notes-office.tsx b/apps/desktop/src/renderer/composition/notes-office.tsx
index c8000849102945751aba6e495772a20f3b67fa92..87226c847a7d5f571f0224c61fda30318920aa53 100644
--- a/apps/desktop/src/renderer/composition/notes-office.tsx
+++ b/apps/desktop/src/renderer/composition/notes-office.tsx
@@ -5,7 +5,7 @@ import { Backlinks as Links, NoteEditor as Editor, loadNotesPage, loadOfficePage
   type EditorProps, type NotesUi, type OfficeUi } from '@difm/notes-office/react';
 import type { LibraryBridge } from '../../contracts/library.ts';
 import type { ViewsBridge } from '../../contracts/views.ts';
-import { pageEntity, pageTab } from '../../features/first-call/renderer/index.ts';
+import { pageEntity, pageTab } from '../shared/page-context-marks.ts';
 import { invoke } from '../bridge.ts';
 import { agentControl } from '../page-publication.ts';
 import { describeError } from '../views/live-data.ts';
diff --git a/apps/desktop/src/renderer/pages/library/LibraryPage.tsx b/apps/desktop/src/renderer/pages/library/LibraryPage.tsx
index 2c766b160ccf3c5e4411b031eadf6b1b5d07c420..b7c61be19fa884aa6bfa4533b9431c6b806dbbb6 100644
--- a/apps/desktop/src/renderer/pages/library/LibraryPage.tsx
+++ b/apps/desktop/src/renderer/pages/library/LibraryPage.tsx
@@ -2,7 +2,7 @@ import { StickySearchResults } from '../../composition/stickies.tsx';
 import { libraryViewActions } from '../../bridge.ts';
 import { LibraryPage } from '@difm/library-media/react';
 import type { LibraryBridge } from '../../../contracts/library.ts';
-import { pageEntity, pageLibraryFilters } from '../../../features/first-call/renderer/index.ts';
+import { pageEntity, pageLibraryFilters } from '../../shared/page-context-marks.ts';
 import { openLibraryFile } from '../../../features/files/renderer/index.ts';
 import { FileDropHint, useFileDrop } from '../../components/FileDrop.tsx';
 import { TabBar, TabPanel } from '../../components/SectionTabs.tsx';
diff --git a/apps/desktop/src/renderer/shell/WorkspacePage.tsx b/apps/desktop/src/renderer/shell/WorkspacePage.tsx
index 9823d8399abd1dced93c4e4bbeef27e92598bbe0..7a26479813ae33b7d0c38a13e600105a537b50b5 100644
--- a/apps/desktop/src/renderer/shell/WorkspacePage.tsx
+++ b/apps/desktop/src/renderer/shell/WorkspacePage.tsx
@@ -35,7 +35,7 @@ import { SCHEDULES_PANEL_ID, type DifmPanel } from '../nav/panels.ts';
 const pages = { activity: Activity, plugins: Plugins, 'agent-plugins': AgentPlugins, skills: Skills, integrations: Integrations, secrets: Secrets, playground: Playground } as const;

 const CalendarPage = loadCalendarPage ? lazy(loadCalendarPage) : () => null;
-const SchedulesPage = lazy(() => import('../../features/schedules/renderer/index.ts'));
+const SchedulesPage = lazy(() => import('../composition/tasks-schedules.tsx'));

 const LibraryPage = lazy(() => import('../pages/library/LibraryPage.tsx'));
 const PdfsPage = lazy(() => import('../pages/pdfs/PdfsPage.tsx'));
diff --git a/apps/desktop/src/renderer/views/EmbeddedEditor.tsx b/apps/desktop/src/renderer/views/EmbeddedEditor.tsx
index bc1d8a3075e63d2b76c38b3786ad7b7f459f4e33..9b5eb956602b3078c9e6cfbe0ddcdf850660a892 100644
--- a/apps/desktop/src/renderer/views/EmbeddedEditor.tsx
+++ b/apps/desktop/src/renderer/views/EmbeddedEditor.tsx
@@ -1,6 +1,6 @@
 import { FileDropHint, docsDropLabel, sheetsDropLabel, useOfficeDrop } from '../composition/office-drop.ts';
 import { libraryFileHref, viewerRoute } from '@difm/contracts/files';
-import { pageEntity } from '../../features/first-call/renderer/index.ts';
+import { pageEntity } from '../shared/page-context-marks.ts';
 import { registerLiveDocument } from '../live-document.ts';
 import { useT } from '@jini-ai/ui';
 import { clearAssistantObject, focusAssistantDocument, selectAssistantObject } from '../assistant-context.ts';
diff --git a/apps/desktop/src/renderer/views/ViewTable.tsx b/apps/desktop/src/renderer/views/ViewTable.tsx
index 023f380656ae5e6d43b1a9c9b690190ceeae8c23..1f3d84db8c7eea7ec67a0c29feefa0f98df68de6 100644
--- a/apps/desktop/src/renderer/views/ViewTable.tsx
+++ b/apps/desktop/src/renderer/views/ViewTable.tsx
@@ -1,7 +1,7 @@
 import { useFormats } from '../i18n/index.ts';
 import { useState, type ReactNode } from 'react';
 import type { CatalogProps } from '../../contracts/view-catalog.ts';
-import { useTaskTableWindow } from '../../features/page-check/renderer/index.ts';
+import { useTaskTableWindow } from '../composition/page-check.ts';

 type Table = CatalogProps<'DataTable'>;
 type Cell = Table['rows'][number][number];
diff --git a/apps/desktop/src/renderer/views/live-data.ts b/apps/desktop/src/renderer/views/live-data.ts
index 1659c9de6e04d308278b6cf86f6e50be5ef3e745..f047246808e1750fadc3cd450b268a6b754612f0 100644
--- a/apps/desktop/src/renderer/views/live-data.ts
+++ b/apps/desktop/src/renderer/views/live-data.ts
@@ -1,7 +1,7 @@
 import { useEffect, useRef, useState } from 'react';
 import { viewRevisionChanged } from '../../contracts/chat-ag-ui.ts';
 import type { PersistedView, ViewBinding, ViewsBridge } from '../../contracts/views.ts';
-import { bindingKey, isTaskBinding, type SlotState } from '../../features/page-check/contracts/index.ts';
+import { bindingKey, isTaskBinding, type SlotState } from '@difm/contracts';
 import { readBridge } from '../bridge.ts';

 import { describeError } from '@difm/views-design';
diff --git a/apps/desktop/src/renderer/web/browser-bridge.ts b/apps/desktop/src/renderer/web/browser-bridge.ts
index 95f34d68ef1e196292b27e7e0590863ebbe029af..89a50eb29557ec1dcaec0aa45a0d8fc84abbdb8c 100644
--- a/apps/desktop/src/renderer/web/browser-bridge.ts
+++ b/apps/desktop/src/renderer/web/browser-bridge.ts
@@ -2,7 +2,7 @@ import { approvalChannels } from '../../contracts/chat-approval.ts';
 import { openBrowserLink } from '../external-link.ts';
 import { openExternalSafe } from '../../contracts/external-link.ts';
 import { calendarChanged, calendarChannel } from '@difm/contracts/calendar';
-import { agentSelectionChanged, taskOpenChannel } from '../../features/tasks-run/contracts/index.ts';
+import { agentSelectionChanged, taskOpenChannel } from '@difm/contracts';
 import { LIBRARY_CHANNELS } from '../../contracts/library.ts';
 import { recordingChannels } from '@difm/contracts/recording';
 import { loginChannel, loginsChanged } from '../../contracts/logins.ts';
diff --git a/development/quality/error-baseline.json b/development/quality/error-baseline.json
index 2b12d5fc93b91faecea17415d844c0d51becedc1..12c294969e242ff7c0b773c08055b3040775f9c9 100644
--- a/development/quality/error-baseline.json
+++ b/development/quality/error-baseline.json
@@ -115,9 +115,6 @@
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/plugins/post-write.ts","key":"writtenFile:92e38fa28759b6b33409","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/plugins/skill-learning.ts","key":"bindSkillLearning/mark/generate({ runId, exchange, agentId: reply.agentId }).catch:b1f7303dc5ce75f2b496:caccd5fcf735e7cba8a2","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/plugins/skill-learning.ts","key":"reviewTurn/host.lifecycle.cancel({ runId, reason: 'Skill review stopped.' }).catch:b1f7303dc5ce75f2b496:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/scheduler/engine.ts","key":"21a33925d593cac34528:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/scheduler/engine.ts","key":"monitorUsage/ReturnStatement:a69ab280112ecab03eaa:b454140b1d9d32166cc7","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/task-runner-host.ts","key":"621c4fadab66fb084db7:5fa8c711247d70f5c653","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/window.ts","key":"guardContents/handOff/openExternalSafe(raw, openExternal).catch:b1f7303dc5ce75f2b496:93491182932759bd31a6","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/App.tsx","key":"useChatDock/useCallback:c918ab3dbf58a5f69615/invoke('assistant.toggle', {}).catch:b1f7303dc5ce75f2b496:5fa8c711247d70f5c653","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/audio/VoiceSettings.tsx","key":"82b3cd7c7167bd57322b:a192f8ead5a8a7d107eb","related":[],"value":1},
diff --git a/development/quality/guard-baseline.json b/development/quality/guard-baseline.json
index cfb7a777c90d3c6deb7b97800f6f8a83849d5587..47e1ec81d96ba7905a07e843331c6e13b2deea75 100644
--- a/development/quality/guard-baseline.json
+++ b/development/quality/guard-baseline.json
@@ -65,42 +65,6 @@
       ],
       "value": 1
     },
-    {
-      "rule": "boundary/legacy-feature-to-app-private",
-      "file": "apps/desktop/src/features/tasks-run/main/navigation.ts",
-      "key": "module:../../../main/commands/service.ts",
-      "related": [
-        "apps/desktop/src/main/commands/service.ts"
-      ],
-      "value": 1
-    },
-    {
-      "rule": "boundary/legacy-feature-to-app-private",
-      "file": "apps/desktop/src/features/tasks-run/main/runner.ts",
-      "key": "module:../../../main/commands/service.ts",
-      "related": [
-        "apps/desktop/src/main/commands/service.ts"
-      ],
-      "value": 1
-    },
-    {
-      "rule": "boundary/legacy-feature-to-feature",
-      "file": "apps/desktop/src/features/files/renderer/FoldersWorkspace.tsx",
-      "key": "module:../../first-call/renderer/index.ts",
-      "related": [
-        "apps/desktop/src/features/first-call/renderer/index.ts"
-      ],
-      "value": 1
-    },
-    {
-      "rule": "boundary/legacy-feature-to-feature",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "module:../../first-call/renderer/index.ts",
-      "related": [
-        "apps/desktop/src/features/first-call/renderer/index.ts"
-      ],
-      "value": 1
-    },
     {
       "rule": "boundary/package-public-entry",
       "file": "apps/desktop/src/renderer/pages/pdf/adapter.ts",
@@ -434,15 +398,6 @@
       ],
       "value": 1
     },
-    {
-      "rule": "boundary/type-cycle",
-      "file": "apps/desktop/src/main/desktop-agent-turn-policy.ts",
-      "key": "directed-edge",
-      "related": [
-        "apps/desktop/src/main/task-runner-host.ts"
-      ],
-      "value": 1
-    },
     {
       "rule": "boundary/type-cycle",
       "file": "apps/desktop/src/main/desktop-agent-turn-policy.ts",
@@ -533,15 +488,6 @@
       ],
       "value": 1
     },
-    {
-      "rule": "boundary/type-cycle",
-      "file": "apps/desktop/src/main/desktop-chat-main.ts",
-      "key": "directed-edge",
-      "related": [
-        "apps/desktop/src/main/task-runner-host.ts"
-      ],
-      "value": 1
-    },
     {
       "rule": "boundary/type-cycle",
       "file": "apps/desktop/src/main/memory-wiring.ts",
@@ -587,33 +533,6 @@
       ],
       "value": 1
     },
-    {
-      "rule": "boundary/type-cycle",
-      "file": "apps/desktop/src/main/task-runner-host.ts",
-      "key": "directed-edge",
-      "related": [
-        "apps/desktop/src/main/commands/mcp.ts"
-      ],
-      "value": 1
-    },
-    {
-      "rule": "boundary/type-cycle",
-      "file": "apps/desktop/src/main/task-runner-host.ts",
-      "key": "directed-edge",
-      "related": [
-        "apps/desktop/src/main/desktop-agent-turn-policy.ts"
-      ],
-      "value": 1
-    },
-    {
-      "rule": "boundary/type-cycle",
-      "file": "apps/desktop/src/main/task-runner-host.ts",
-      "key": "directed-edge",
-      "related": [
-        "apps/desktop/src/main/desktop-chat-main.ts"
-      ],
-      "value": 1
-    },
     {
       "rule": "boundary/type-cycle",
       "file": "apps/desktop/src/main/workspace-files.ts",
@@ -1100,20 +1019,6 @@
       "related": [],
       "value": 1
     },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/first-call/renderer/PriorityField.tsx",
-      "key": "[\"PriorityField\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/first-call/renderer/PriorityIndicator.tsx",
-      "key": "[\"PriorityIndicator\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
     {
       "rule": "hooks/not-injected",
       "file": "apps/desktop/src/features/meeting/renderer/MeetingApproval.tsx",
@@ -4187,13 +4092,6 @@
       "related": [],
       "value": 14
     },
-    {
-      "rule": "lint/sonarjs/cognitive-complexity",
-      "file": "apps/desktop/src/features/first-call/renderer/index.ts",
-      "key": "readEntities:refactorFunction",
-      "related": [],
-      "value": 12
-    },
     {
       "rule": "lint/sonarjs/cognitive-complexity",
       "file": "apps/desktop/src/features/meeting/renderer/capture.ts",
diff --git a/features/views-design/src/core/index.ts b/features/views-design/src/core/index.ts
index 30218f66cfbacbd0a2ebb70984aae2fca1f23adb..f36bf66cc80379bbce514c8fe2da10b39abb09e5 100644
--- a/features/views-design/src/core/index.ts
+++ b/features/views-design/src/core/index.ts
@@ -5,3 +5,4 @@ export { designEs } from './design-i18n.ts';
 export { playgroundEs } from './playground-i18n.ts';
 export type { PageEffectRepository } from './effects.ts';
 export { designCraft, designGuidance } from './design/guidance.ts';
+export { resolveNodeDisplay } from './node-display.ts';
diff --git a/features/views-design/src/tools/index.ts b/features/views-design/src/tools/index.ts
index 7127739f591a6b32ca682d30329f9e4aebc870be..3957765f8eea05bdf7bdc9dea96d348dd597f01c 100644
--- a/features/views-design/src/tools/index.ts
+++ b/features/views-design/src/tools/index.ts
@@ -2,3 +2,4 @@ export * from './design/tools.ts';
 export * from './views/commands.ts';
 export * from './views/ipc.ts';
 export * from './views/tools.ts';
+export { bindViewInspection } from './views/inspect.ts';
diff --git a/packages/contracts/src/index.ts b/packages/contracts/src/index.ts
index 6c1dcabc62c5b831372b418c390a9b4303cbaa95..88b86ee6013d72923b4b8498e3ce774b3dfd53da 100644
--- a/packages/contracts/src/index.ts
+++ b/packages/contracts/src/index.ts
@@ -127,3 +127,5 @@ export * from './views.ts';
 export { pageTarget, parsePageTarget } from './view-target.ts';

 export * from './stickies.ts';
+export * from './first-call.js';
+export * from './view-bindings.js';
```

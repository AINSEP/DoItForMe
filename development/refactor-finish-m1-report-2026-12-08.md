# Wave 1B · M1 Files and Library · 2026-12-08

Base `985687bacac9a6285a5ba5ff2721e40a619450d1` on `codex/refactor`, as dispatched. The brief's header names the earlier M0 landing SHA. This cut uses the dispatched revision and pushes only to `codex/rf-m1`.

The commit excludes the serial-lease and cross-lane changes below. **Apply the complete diff before running gates on the merged branch.** A fresh frozen install of the branch alone has a stale lockfile importer. Without the other hunks, existing app entry points still reference the retired Files leaves, the storage bootstrap does not run, and the guard snapshots retain retired findings.

## Extraction and dependency inventory

| Before | After |
| --- | --- |
| Legacy Files main command definitions import desktop `commands/actions` and `commands/service`. Files service invokes the desktop registry for board/deck renames. | Files definitions live under `@difm/library-media/tools`. The Files composition bridge supplies the same command factory and registry registration, and passes board/deck rename and revision lookup callbacks with the original `userCall()` attribution. Generic command output/risk conventions come from `@difm/commands` and the existing Library native output helper. |
| Files owns Electron handlers and reaches into desktop SQLite and Trash modules. | The host Files bridge owns the two native handlers and the change notification. The feature receives a prepare-only SQL connection, a transaction callback, and Trash operations, and uses the existing Library blob and raster ports. The host retains dialogs, path handling, sender checks and app navigation. The demo bootstrap uses the host's public folder-store adapter. |
| Files imports First Call renderer implementation for tab, folder-tree and entity context. The feature reads the window selection directly. | Files receives M0's `pageContextMarks`; the host supplies a selection reader used only after the active item and exact hash match. The command-side turn callback supplies the same live scope object and the same initial Viewer snapshot. Neither the DOM read nor chat scope is global to the command policy. |
| Files renderer imports desktop bridge types, layout/icon controls, preview and query helpers. Library route mixes routing with host imports. | `@difm/contracts/files` owns the existing DTOs. The Files renderer receives `bindFilesActions`, typed Library actions, editor/preview/context slots, workspace UI components and task query callbacks. The feature owns Files presentation, state, CSS and its Spanish catalog. Library presentation remains in the feature and the lazy Library route binder moves to renderer composition. |
| The Files folder store, label store and view preferences ran idempotent DDL on bind. | A batch-ledgered `difm_files_migrations/0001_files` runs before binding against the same app DB (and the demo's DB). The existing five table names, SQL shapes and placement index stay unchanged. The legacy one-placement table is converted only when `folder_id` is not in the primary key. The migration copies the original keys, folders and timestamps. |

## Behavior and wire inventory

- **Files keys and Library refs.** Files still uses `library:<uuid>`, `office:<uuid>`, `deck:<uuid>`, `board:<uuid>` and `page:<uuid>`. There is no separate uppercase `FILE:` wire token in the base. Shared Library files still use `LIB:<uuid>` for assistant context, copying the reference and linking to Office. The Office join still elides duplicate `LIB:` records and resolves linked records back to their Library item. The Library visibility/grants and asset bridges are unchanged.
- **Viewer and hash.** The spec and encoders in `@difm/contracts/files` are unchanged. `#/folders` retains `folder`, `item`, `tab=viewer`, with the existing Files, Library/Media and PDF aliases, including PDF signing. Back, last-file reopening, PDF page/focused field, Office item position and the 300-character preview selection limit stay scoped to the active route. `files.read` still requires opening that same item in the turn or from the turn's initial Viewer context.
- **Move, label and pin.** Explicit source moves one placement and retains all others. Null source adds a reference, omitted source replaces all placements, and removing a reference preserves the original item. Existing timestamps, touch order and transaction semantics remain. Labels preserve the NFC/case-insensitive comparison, 20-label limit, and Library/native storage split. Only saved, pinned and live Views enter the catalog. Folder subtree Trash and purge still use `fileFolder` and retain the underlying items.
- **Channels and commands.** Zero delta. The Files request/drop/changed channels and the pure contract, preload and HTTP sources are unchanged. The two handlers still check the sender before invoking the same registry with a fresh renderer caller. Static comparison found all 28 Files registrations in the same order with the same IDs, declared risks, dynamic risk bindings and help strings. No command alias, visibility, approval or registry implementation changes.
- **Demo-sensitive paths.** No Calendar plugin, activation, approvals or registry-core changes. Chat composition changes only the import of the byte-identical Files guidance and keywords. The existing Files import approval still grants the imported Library IDs only on the same chat scope object. The demo profile uses the public desktop Files bootstrap instead of importing feature-private folder SQL. No demo profile was opened or seeded here.

## Verification

- Installed pinned pnpm 10.33.2 dependencies with the frozen lockfile, including the local importer hunk below. Node 24.22.3.
- `DIFM_GUARD_BASE=985687bacac9a6285a5ba5ff2721e40a619450d1 pnpm run gates` passed with the full lease diff applied. It emitted Electron main, preload, the renderer and the web host, then ran feature conformance, guards and the static playbook check (538 fixture names). The renderer emitted separate Library, Files host and Folders workspace chunks. Vite large-chunk and Fontconfig cache warnings were nonblocking.
- `pnpm run guards:fixtures` passed. Its negatives cover moved and raised guard debt, boundary and CSS edges, binder completeness, WHY rationale, failure handling and the storage ratchet.
- Parity reported 694 route/IPC actions, zero classification errors, 406 visible command/bridge IDs and 132 UI-only IDs. Transport reported 51 command aliases, 23 Library action aliases across two wires, four lifecycle/continuation channels, three Notes mutation aliases, five Phone action aliases, 10 preload event lifecycles and 85 legacy invokes.
- No other test suites, evals, scripted journeys, Vitest, Playwright, app launch, owner user data, or use of port 5176.

| Guard allowance rows | Before | After |
| --- | ---: | ---: |
| General | 587 | 514 |
| R1d | 329 | 319 |
| Storage | 114 | 108 |
| Total | 1,030 | 941 |

The general drop is 58 uninjected hooks, six Files-to-app-private edges, two Files-to-First-Call edges, five renderer effects, one legacy demo-private import and one missing Spanish entry. R1d removes eight unused-error and two catch-copy findings. Storage removes six unledgered table identities across three sites, with no new raw transaction allowance. No change to parity inventories, frozen files, adoption size history, or snapshot provenance. No allowance increase.

## Risks and coordinator handoff

- This is static Linux build and guard evidence. The Mac demo, native app interactions, and any upgraded legacy profile were not exercised. The coordinator should prioritize a copied legacy profile with existing placements/labels and the seeded demo profile. The legacy conversion stays in the same single-connection batch ledger as the schema setup.
- The guards still report two known runtime and 48 type-cycle allowance rows outside this cut. No new cycle or edge allowance was added.
- Apply the exact lease diff against the dispatched base, or reconcile the listed hunks after sibling jobs land. The report leaves the shared lockfile, snapshots and coordinated host and demo callers uncommitted. There are no requested root/app manifest, Vite, TS config, contract barrel, parity, composition root or slot changes.

## Changed-path manifest

Committed paths, excluding this report, from Git's rename-aware path inventory.

```text
D	apps/desktop/src/features/files/contracts/index.ts
D	apps/desktop/src/features/files/main/index.ts
D	apps/desktop/src/features/files/main/wiring.ts
D	apps/desktop/src/features/files/renderer/index.ts
M	apps/desktop/src/main/composition/bridges/files-office.ts
A	apps/desktop/src/main/composition/bridges/library-files-storage.ts
A	apps/desktop/src/renderer/composition/files-workspace.tsx
A	apps/desktop/src/renderer/composition/files.ts
A	apps/desktop/src/renderer/composition/library.tsx
D	apps/desktop/src/renderer/pages/library/LibraryPage.tsx
M	features/library-media/package.json
R083	apps/desktop/src/features/files/main/catalog.ts	features/library-media/src/adapters/files/catalog.ts
R080	apps/desktop/src/features/files/main/folders.ts	features/library-media/src/adapters/files/folders.ts
A	features/library-media/src/adapters/files/index.ts
A	features/library-media/src/adapters/files/migration.ts
A	features/library-media/src/adapters/files/ports.ts
R088	apps/desktop/src/features/files/main/search.ts	features/library-media/src/adapters/files/search.ts
R082	apps/desktop/src/features/files/main/service.ts	features/library-media/src/adapters/files/service.ts
A	features/library-media/src/adapters/files/wiring.ts
M	features/library-media/src/adapters/index.ts
R099	apps/desktop/src/renderer/i18n/files-i18n.ts	features/library-media/src/core/i18n/files-i18n.ts
M	features/library-media/src/core/index.ts
R063	apps/desktop/src/features/files/renderer/FilePreview.tsx	features/library-media/src/react/files/FilePreview.tsx
R083	apps/desktop/src/features/files/renderer/FilesBrowser.tsx	features/library-media/src/react/files/FilesBrowser.tsx
R072	apps/desktop/src/features/files/renderer/FilesPage.tsx	features/library-media/src/react/files/FilesPage.tsx
R081	apps/desktop/src/features/files/renderer/FolderPanels.tsx	features/library-media/src/react/files/FolderPanels.tsx
R084	apps/desktop/src/features/files/renderer/FolderTree.tsx	features/library-media/src/react/files/FolderTree.tsx
R095	apps/desktop/src/features/files/renderer/FolderTreeResize.tsx	features/library-media/src/react/files/FolderTreeResize.tsx
R051	apps/desktop/src/features/files/renderer/FoldersWorkspace.tsx	features/library-media/src/react/files/FoldersWorkspace.tsx
R081	apps/desktop/src/features/files/renderer/LabelsEditor.tsx	features/library-media/src/react/files/LabelsEditor.tsx
R060	apps/desktop/src/features/files/renderer/LibraryDetails.tsx	features/library-media/src/react/files/LibraryDetails.tsx
R067	apps/desktop/src/features/files/renderer/ViewerPage.tsx	features/library-media/src/react/files/ViewerPage.tsx
R100	apps/desktop/src/features/files/renderer/file-type-label.ts	features/library-media/src/react/files/file-type-label.ts
R098	apps/desktop/src/features/files/renderer/files-model.ts	features/library-media/src/react/files/files-model.ts
R100	apps/desktop/src/features/files/renderer/files.css	features/library-media/src/react/files/files.css
R093	apps/desktop/src/features/files/renderer/folder-drag.ts	features/library-media/src/react/files/folder-drag.ts
A	features/library-media/src/react/files/index.ts
A	features/library-media/src/react/files/ui.ts
R091	apps/desktop/src/features/files/renderer/use-files-page.ts	features/library-media/src/react/files/use-files-page.ts
R071	apps/desktop/src/features/files/renderer/use-files.ts	features/library-media/src/react/files/use-files.ts
R082	apps/desktop/src/features/files/renderer/viewer-session.ts	features/library-media/src/react/files/viewer-session.ts
R100	apps/desktop/src/features/files/renderer/viewer.css	features/library-media/src/react/files/viewer.css
M	features/library-media/src/react/index.ts
R100	apps/desktop/src/features/files/main/guidance.ts	features/library-media/src/tools/files-guidance.ts
R086	apps/desktop/src/features/files/main/commands.ts	features/library-media/src/tools/files.ts
M	features/library-media/src/tools/index.ts
```

## Serial-lease changes for the coordinator

The exact diff below was applied locally for verification and is not part of the job commit. It covers the shared lockfile and guard removals, plus coordinated caller updates for startup, chat, admin, the demo, Tasks and the renderer shell. Save the fenced diff as a patch and use `git apply` from the repo root at the M1 landing point.

```diff
diff --git a/apps/desktop/scripts/demo/profile.ts b/apps/desktop/scripts/demo/profile.ts
index d11cad36..5989736f 100644
--- a/apps/desktop/scripts/demo/profile.ts
+++ b/apps/desktop/scripts/demo/profile.ts
@@ -32,8 +32,7 @@ import { createPdfSigning, openSlideDecks as createDeckStore } from '../../src/m
 import { createTaskService } from '../../src/main/tasks/service.ts';
 import { createTrashService, liveRecord } from '../../src/main/trash/service.ts';
-import { registerTrashTable } from '../../src/main/trash/sql.ts';
 import { createViewStore } from '../../src/main/views/store.ts';
 import { bindEmbeddedEditors } from '../../src/main/views/embedded.ts';
-import { createFileFolders } from '../../src/features/files/main/folders.ts';
+import { openDesktopFileFolders } from '../../src/main/composition/bridges/library-files-storage.ts';
 import { deckCreate, type DeckTheme, type SlideContent } from '../../src/contracts/slides.ts';
 import { taskCreateInput, type TaskStatus } from '../../src/contracts/tasks.ts';
@@ -84,8 +83,5 @@ async function services(userData: string, db: DatabaseSync, file: string) {
     isLegacyDocument: (id) => library.get({ id })?.source === legacyDocumentSource,
   });
-  const folders = createFileFolders({ db, changed, trash: {
-    move: trash.move, visibleSql: liveRecord('fileFolder', 'file_folders.id'),
-    register: (options) => registerTrashTable(trash, 'fileFolder', db, 'file_folders', { ...options, title: 'name', kind: "'Folder'" }),
-  } });
+  const folders = await openDesktopFileFolders({ db, file, changed, trash });
   const views = createViewStore({ db, trash, changed });
   return {
diff --git a/apps/desktop/src/main/app-storage-migrations.ts b/apps/desktop/src/main/app-storage-migrations.ts
index aafe71a7..b99a630c 100644
--- a/apps/desktop/src/main/app-storage-migrations.ts
+++ b/apps/desktop/src/main/app-storage-migrations.ts
@@ -4,4 +4,5 @@ import { sqliteHasColumn, sqliteKernel } from '@jini-ai/db/kernel/sqlite';
 import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';
 import { migrateNotifications } from '@difm/notifications/sqlite';
+import { prepareDesktopFilesStorage } from './composition/bridges/library-files-storage.ts';
 import { sqliteClient } from './sqlite-client.ts';

@@ -82,4 +83,10 @@ export async function initializeAppStorage({ db, file, report }: {
     throw error;
   }
+  try { await prepareDesktopFilesStorage({ db, file }); }
+  catch (error) {
+    report?.({ operation: 'storage.files.migrate', error });
+    db.close();
+    throw error;
+  }
   try { await migrateNotifications({ db, kernel: sqliteKernel({ source: sqliteClient({ db, file }) }) }); }
   catch (error) {
diff --git a/apps/desktop/src/main/composition/bridges/admin-settings.ts b/apps/desktop/src/main/composition/bridges/admin-settings.ts
index a523ca83..f639d05e 100644
--- a/apps/desktop/src/main/composition/bridges/admin-settings.ts
+++ b/apps/desktop/src/main/composition/bridges/admin-settings.ts
@@ -18,5 +18,5 @@ export function wireAppData({ commands, tasks, views, library, trash, dialogs, c
 }) {
   const fileActions = bindLibraryFileActions({ ...library, tasks, ...dialogs });
-  wireFilesPage({ ...ports, library, trash, commands, views, fileActions });
+  wireFilesPage({ ...ports, library, trash, commands, views, fileActions, report });
   const panels = () => workspacePanels(DIFM_PANELS.filter(({ id }) => id !== 'calendar' || calendar), tasks.types.list(), { saved: views.store.list(), plugins: views.catalog.panels() });
   registerNavigation({ commands, panels, report, lookupEntity: bindPageEntities({ registry: commands.registry, calendar, views }) });
diff --git a/apps/desktop/src/main/composition/chat-runtime.ts b/apps/desktop/src/main/composition/chat-runtime.ts
index 4560052e..8a0e25c0 100644
--- a/apps/desktop/src/main/composition/chat-runtime.ts
+++ b/apps/desktop/src/main/composition/chat-runtime.ts
@@ -1,5 +1,5 @@
 import type { Diagnostics } from './diagnostics/index.ts';
 import { bindRunCommands, type RunCommandResources } from './chat-commands.ts';
-import { filesGuidance, filesKeywords } from '../../features/files/main/index.ts';
+import { filesGuidance, filesKeywords } from '@difm/library-media/tools';
 import { createDesktopChat } from '../desktop-chat-main.ts';
 import type { ServicePorts } from './ports.ts';
diff --git a/apps/desktop/src/renderer/App.tsx b/apps/desktop/src/renderer/App.tsx
index f34ad650..cdf7bb63 100644
--- a/apps/desktop/src/renderer/App.tsx
+++ b/apps/desktop/src/renderer/App.tsx
@@ -10,5 +10,5 @@ import type { DifmBridge } from '../contracts/bridge.ts';
 import { libraryRouteAliases } from './pages/library/panels.ts';
 import { fallbackViewPanel, isWorkspacePageRoute } from './views/routes.ts';
-import { useViewerSession } from '../features/files/renderer/index.ts';
+import { useViewerSession } from './composition/files.ts';
 import { HOME_PANEL_ID, type PageContent } from './nav/panels.ts';
 import { rendererRecovery } from './diagnostics/port.ts';
diff --git a/apps/desktop/src/renderer/assistant-context.ts b/apps/desktop/src/renderer/assistant-context.ts
index ba7d3e0a..9f388d97 100644
--- a/apps/desktop/src/renderer/assistant-context.ts
+++ b/apps/desktop/src/renderer/assistant-context.ts
@@ -1,4 +1,4 @@
 import type { AssistantContext } from '../contracts/assistant-context.ts';
-import { readViewerContext } from '../features/files/renderer/index.ts';
+import { readViewerContext } from './composition/files.ts';
 import { capturePageContext } from '../features/first-call/renderer/index.ts';
 import { currentOfficeId } from '@difm/contracts';
diff --git a/apps/desktop/src/renderer/composition/tasks.tsx b/apps/desktop/src/renderer/composition/tasks.tsx
index 5c8f8017..0fa11559 100644
--- a/apps/desktop/src/renderer/composition/tasks.tsx
+++ b/apps/desktop/src/renderer/composition/tasks.tsx
@@ -24,5 +24,5 @@ import { useAgentInventory } from '../hooks/use-agent-inventory.ts';
 import { usePageTab } from '../hooks/use-page-tab.ts';
 import { pageEntity, pageTab, PriorityField, PriorityIndicator } from '../../features/first-call/renderer/index.ts';
-import { openLibraryFile } from '../../features/files/renderer/index.ts';
+import { openLibraryFile } from './files.ts';
 import { reviewReference } from '../../contracts/messaging.ts';
 import { RecordBacklinks, TaskArtifactContent, TaskFieldValue } from './notes-task-links.tsx';
diff --git a/apps/desktop/src/renderer/i18n/dictionaries.ts b/apps/desktop/src/renderer/i18n/dictionaries.ts
index a83fe0d4..68f2a274 100644
--- a/apps/desktop/src/renderer/i18n/dictionaries.ts
+++ b/apps/desktop/src/renderer/i18n/dictionaries.ts
@@ -2,5 +2,5 @@ import { memoryDiagnosticsEs } from '@difm/admin';
 import { recoveryEn, recoveryEs } from './recovery-i18n.ts';
 import { actionModesEn, actionModesEs, browserEs, chatEs, notificationsEs, schedulesEs, shellEs, workspaceEs } from '@difm/contracts';
-import { libraryEs } from '@difm/library-media';
+import { filesEs, libraryEs } from '@difm/library-media';
 import { calendarEs } from './calendar-i18n.ts';
 import { meetingEs } from './meeting-i18n.ts';
@@ -9,5 +9,4 @@ import { designEs } from '../pages/design/design-i18n.ts';
 import { notesEs, officeEs } from '@difm/notes-office';
 import { trashEs } from '../pages/trash-i18n.ts';
-import { filesEs } from './files-i18n.ts';
 import { skillsEs } from '../pages/skills/skills-i18n.ts';
 import { activityEs } from '../pages/activity-i18n.ts';
diff --git a/apps/desktop/src/renderer/shell/WorkspaceContent.tsx b/apps/desktop/src/renderer/shell/WorkspaceContent.tsx
index 6d91c395..e3477775 100644
--- a/apps/desktop/src/renderer/shell/WorkspaceContent.tsx
+++ b/apps/desktop/src/renderer/shell/WorkspaceContent.tsx
@@ -1,5 +1,5 @@
 import type { ComponentProps } from 'react';
 import type { DifmBridge } from '../../contracts/bridge.ts';
-import type { useViewerSession } from '../../features/files/renderer/index.ts';
+import type { useViewerSession } from '../composition/files.ts';
 import type { DifmPanel } from '../nav/panels.ts';
 import type { useSavedViews } from '../views/ViewsPage.tsx';
diff --git a/apps/desktop/src/renderer/shell/WorkspacePage.tsx b/apps/desktop/src/renderer/shell/WorkspacePage.tsx
index 9823d839..4604f837 100644
--- a/apps/desktop/src/renderer/shell/WorkspacePage.tsx
+++ b/apps/desktop/src/renderer/shell/WorkspacePage.tsx
@@ -38,5 +38,5 @@ const CalendarPage = loadCalendarPage ? lazy(loadCalendarPage) : () => null;
 const SchedulesPage = lazy(() => import('../../features/schedules/renderer/index.ts'));

-const LibraryPage = lazy(() => import('../pages/library/LibraryPage.tsx'));
+const LibraryPage = lazy(() => import('../composition/library.tsx'));
 const PdfsPage = lazy(() => import('../pages/pdfs/PdfsPage.tsx'));

diff --git a/apps/desktop/src/renderer/shell/workspace-viewers.tsx b/apps/desktop/src/renderer/shell/workspace-viewers.tsx
index f3be33e2..47967c0c 100644
--- a/apps/desktop/src/renderer/shell/workspace-viewers.tsx
+++ b/apps/desktop/src/renderer/shell/workspace-viewers.tsx
@@ -11,7 +11,6 @@ import { ViewsPage, useSavedViews } from '../views/ViewsPage.tsx';
 import { slidesPanelId } from '../pages/slides/routes.ts';
 import { designPanelId } from '../pages/design/routes.ts';
-import { FoldersWorkspace, useViewerSession } from '../../features/files/renderer/index.ts';
+import type { useViewerSession } from '../composition/files.ts';
 import { customPanelId, viewsPanelId } from '../views/routes.ts';
-import { bindFilesActions } from '../bridge.ts';
 import type { DifmBridge } from '../../contracts/bridge.ts';
 import type { FolderTreePreferences } from '../../contracts/file-layout.ts';
@@ -57,4 +56,5 @@ function renderDesignPage(id: string, bridge: DifmBridge | undefined) {
 }

+const FilesWorkspace = lazy(() => import('../composition/files-workspace.tsx'));
 const PdfFile = lazy(() => import('../pages/pdf/PdfFile.tsx'));

@@ -66,6 +66,6 @@ function ViewerLoading({ useTranslate = useT }: { useTranslate?: typeof useT })
 export function renderFileWorkspace(bridge: DifmBridge | undefined, session: ReturnType<typeof useViewerSession>, saved: ReturnType<typeof useSavedViews>, tree: FolderTreePreferences) {
   if ((!session.place && !session.route) || !bridge?.files) return;
-  const { files, library, pdf, views, decks, design, notes, tasks, chat } = bridge;
-  return <Suspense fallback={<ViewerLoading />}><FoldersWorkspace session={session} tree={tree} ports={{ files: bindFilesActions(files), library, pdf, views, decks, design, notes }} tasks={tasks} conversations={chat.history} editors={{
+  const { files, library, pdf, views, decks, design, notes } = bridge;
+  return <Suspense fallback={<ViewerLoading />}><FilesWorkspace session={session} tree={tree} bridge={bridge} files={files} editors={{
     deck: (itemId) => <Suspense fallback={<SlidesLoading />}><SlidesPage itemId={itemId} bridge={decks && { decks, library, sheets: bridge.sheets }} /></Suspense>,
     board: (itemId) => <Suspense fallback={<DesignLoading />}><DesignPage itemId={itemId} bridge={design} /></Suspense>,
diff --git a/development/quality/error-baseline.json b/development/quality/error-baseline.json
index 2b12d5fc..1d42888f 100644
--- a/development/quality/error-baseline.json
+++ b/development/quality/error-baseline.json
@@ -4,6 +4,4 @@
     {"rule":"errors/catch-reporter-copy","file":"apps/desktop/scripts/launch-dev.ts","key":"<module>:fb281704fe5eb9f2e070","related":[],"value":1},
     {"rule":"errors/catch-reporter-copy","file":"apps/desktop/scripts/measure-chat-turns.ts","key":"main().catch:5793e0b73a8098a83781:978fc1fd7ef66991f026","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/features/files/main/service.ts","key":"bindFileEdits/remove:91e3d39b40190ff2818c","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/features/files/renderer/use-files.ts","key":"useFileAction/useCallback:7a8bb76632e2f329947a:6f49cdbd80e1b95d5e64","related":[],"value":1},
     {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/features/meeting/main/recorder.ts","key":"Recorder/#save:3a5cf2b3a2e291bfcdc9","related":[],"value":1},
     {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/features/meeting/renderer/recording-controls.tsx","key":"useRecordingFeedback/run:fa46c2a01b00f43f0b7c","related":[],"value":1},
@@ -79,12 +77,4 @@
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/codex-startup/main/catalog-cache.ts","key":"readCatalog:3c0813c190d852cf58b6","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/codex-startup/main/timings.ts","key":"CodexStartupTimings/mark:732dd713cb3b12ca6ca9","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/files/main/catalog.ts","key":"createFileCatalog/list/Object.values(sources).flatMap:92843b21363bf67f3664:d3f62a15235f5e732f82","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/files/main/catalog.ts","key":"lazyQueries/query:d3f62a15235f5e732f82","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/files/main/commands.ts","key":"organizePreview/name:34d6cca41ee4ab771d09","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/files/main/commands.ts","key":"registerItemCommands/approval/items.map:9895e12abf9360edf557:34d6cca41ee4ab771d09","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/files/main/search.ts","key":"328665cc06b65fe6d206:b289fc76fc1c8c3af6df","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/files/main/search.ts","key":"bindContentReader/noteBody:0042d444534bc8837cfc","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/files/main/service.ts","key":"bindFileTags/update/(pending.get(key) ?? Promise.resolve()).catch:b1f7303dc5ce75f2b496:1193b7f146e455598bb4","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/files/renderer/ViewerPage.tsx","key":"LibraryActions/JsxExpression:b1f7303dc5ce75f2b496/run:7b1c1e0c1b5b6a464e50:44b738ef869e8374346b","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/meeting/main/recorder.ts","key":"Recorder/#save:8e6d753d29e5b4b8db53","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/meeting/renderer/capture.ts","key":"890059d4e49ddf02a507:5fa8c711247d70f5c653","related":[],"value":1},
diff --git a/development/quality/guard-baseline.json b/development/quality/guard-baseline.json
index cfb7a777..d658cecd 100644
--- a/development/quality/guard-baseline.json
+++ b/development/quality/guard-baseline.json
@@ -3,67 +3,4 @@
   "source": "6df266481b0312ff1a37fdefc1eada68ef1a415c",
   "findings": [
-    {
-      "rule": "boundary/legacy-feature-public-entry",
-      "file": "apps/desktop/scripts/demo/profile.ts",
-      "key": "module:../../src/features/files/main/folders.ts",
-      "related": [
-        "apps/desktop/src/features/files/main/folders.ts"
-      ],
-      "value": 1
-    },
-    {
-      "rule": "boundary/legacy-feature-to-app-private",
-      "file": "apps/desktop/src/features/files/main/commands.ts",
-      "key": "module:../../../main/commands/actions.ts",
-      "related": [
-        "apps/desktop/src/main/commands/actions.ts"
-      ],
-      "value": 1
-    },
-    {
-      "rule": "boundary/legacy-feature-to-app-private",
-      "file": "apps/desktop/src/features/files/main/commands.ts",
-      "key": "module:../../../main/commands/service.ts",
-      "related": [
-        "apps/desktop/src/main/commands/service.ts"
-      ],
-      "value": 1
-    },
-    {
-      "rule": "boundary/legacy-feature-to-app-private",
-      "file": "apps/desktop/src/features/files/main/folders.ts",
-      "key": "module:../../../main/sqlite-client.ts",
-      "related": [
-        "apps/desktop/src/main/sqlite-client.ts"
-      ],
-      "value": 1
-    },
-    {
-      "rule": "boundary/legacy-feature-to-app-private",
-      "file": "apps/desktop/src/features/files/main/folders.ts",
-      "key": "type:../../../main/trash/service.ts",
-      "related": [
-        "apps/desktop/src/main/trash/service.ts"
-      ],
-      "value": 1
-    },
-    {
-      "rule": "boundary/legacy-feature-to-app-private",
-      "file": "apps/desktop/src/features/files/main/service.ts",
-      "key": "module:../../../main/commands/service.ts",
-      "related": [
-        "apps/desktop/src/main/commands/service.ts"
-      ],
-      "value": 1
-    },
-    {
-      "rule": "boundary/legacy-feature-to-app-private",
-      "file": "apps/desktop/src/features/files/main/wiring.ts",
-      "key": "type:../../../main/commands/service.ts",
-      "related": [
-        "apps/desktop/src/main/commands/service.ts"
-      ],
-      "value": 1
-    },
     {
       "rule": "boundary/legacy-feature-to-app-private",
@@ -84,22 +21,4 @@
       "value": 1
     },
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
@@ -695,410 +614,4 @@
       "value": 1
     },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilePreview.tsx",
-      "key": "[\"ImagePreview\",\"useBlobUrl\",\"f36e7caa57431a88113a\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilePreview.tsx",
-      "key": "[\"ImagePreview\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilePreview.tsx",
-      "key": "[\"LinkedDocument\",\"useNotesRead\",\"1fe48a44172193d176cd\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilePreview.tsx",
-      "key": "[\"LinkedDocument\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilePreview.tsx",
-      "key": "[\"MediaPreview\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilePreview.tsx",
-      "key": "[\"TextPreview\",\"useLibraryQuery\",\"85b86cb8df0b92fec681\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilePreview.tsx",
-      "key": "[\"TextPreview\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilePreview.tsx",
-      "key": "[\"Unavailable\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesBrowser.tsx",
-      "key": "[\"BrowserRow\",\"useFormats\",\"fa0356981c83b2ba316f\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesBrowser.tsx",
-      "key": "[\"FilesBrowser\",\"useFormats\",\"fa0356981c83b2ba316f\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesBrowser.tsx",
-      "key": "[\"RowLabels\",\"useFormats\",\"fa0356981c83b2ba316f\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesBrowser.tsx",
-      "key": "[\"VirtualRows\",\"useVirtualizer\",\"4a02b95c58c208799b03\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesPage.tsx",
-      "key": "[\"Breadcrumbs\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesPage.tsx",
-      "key": "[\"EmptyFolder\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesPage.tsx",
-      "key": "[\"FilesPage\",\"useFilesSnapshot\",\"6c0a5b36ed9ba0ec1cea\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesPage.tsx",
-      "key": "[\"FolderFilters\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesPage.tsx",
-      "key": "[\"FolderHeader\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesPage.tsx",
-      "key": "[\"FolderPage\",\"useFolderTreeResize\",\"76c8a298b7d40b7db36f\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesPage.tsx",
-      "key": "[\"FolderPage\",\"useFolderWorkspace\",\"cbe5cc079119bc336eca\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesPage.tsx",
-      "key": "[\"FolderPage\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesPage.tsx",
-      "key": "[\"FolderResults\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FilesPage.tsx",
-      "key": "[\"FolderStatus\",\"useFormats\",\"fa0356981c83b2ba316f\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FolderPanels.tsx",
-      "key": "[\"FolderActions\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FolderPanels.tsx",
-      "key": "[\"ItemPicker\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FolderPanels.tsx",
-      "key": "[\"ManageRow\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FolderPanels.tsx",
-      "key": "[\"MoveReference\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FolderPanels.tsx",
-      "key": "[\"NewFolder\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FolderPanels.tsx",
-      "key": "[\"SidePanel\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FolderTree.tsx",
-      "key": "[\"FolderTree\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FoldersWorkspace.tsx",
-      "key": "[\"FoldersWorkspace\",\"useFileAction\",\"f8b2130b1153b0aed779\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/FoldersWorkspace.tsx",
-      "key": "[\"FoldersWorkspace\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LabelsEditor.tsx",
-      "key": "[\"LabelsEditor\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "[\"AttachTask\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "[\"ImageProposal\",\"useBlobUrl\",\"cc20e9854fee634897ea\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "[\"ImageProposal\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "[\"ImageReviewState\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "[\"ImageReview\",\"useLibraryAction\",\"079df52478ddd2e8351e\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "[\"ImageReview\",\"useLibraryQuery\",\"85b86cb8df0b92fec681\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "[\"ImageReview\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "[\"ItemReferences\",\"useLibraryQuery\",\"7576c2f0a6e00557e389\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "[\"ItemReferences\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "[\"ItemReferences\",\"useTaskQuery\",\"10e993c3db905cf80139\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "[\"ScanControls\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "[\"UsedIn\",\"useLibraryQuery\",\"85b86cb8df0b92fec681\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "[\"UsedIn\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "[\"FileActions\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "[\"Inspector\",\"useFilesSnapshot\",\"fb222357addb2d049a30\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "[\"Inspector\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "[\"LibraryActions\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "[\"Metadata\",\"useFormats\",\"fa0356981c83b2ba316f\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "[\"MoveFile\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "[\"OpenViewer\",\"useFileSelection\",\"fc2a3c7f8c56fca7f8e9\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "[\"OpenViewer\",\"useFilesView\",\"131008b39dbae2ab11a0\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "[\"OpenViewer\",\"useLibraryAction\",\"079df52478ddd2e8351e\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "[\"OpenViewer\",\"useSignedCopy\",\"5746cd1bff9c65965fc5\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "[\"OpenViewer\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "[\"OpenViewer\",\"useViewerLibraryItem\",\"3c71f0f753778d3b054a\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/features/files/renderer/ViewerPage.tsx",
-      "key": "[\"ViewerPage\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
     {
       "rule": "hooks/not-injected",
@@ -3229,11 +2742,4 @@
       "value": 1
     },
-    {
-      "rule": "i18n/missing-key",
-      "file": "apps/desktop/src/features/files/renderer/FolderPanels.tsx",
-      "key": "es:[\"MoveReference\",\"Choose a folder\"]",
-      "related": [],
-      "value": 1
-    },
     {
       "rule": "i18n/missing-key",
@@ -3327,39 +2833,4 @@
       "value": 1
     },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/features/files/renderer/FilePreview.tsx",
-      "key": "MediaPreview/useEffect:b1f7303dc5ce75f2b496:bypass:Use the typed command port for this effect (bridge.request/play).:b718f1354f7247312eca",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/features/files/renderer/FilePreview.tsx",
-      "key": "TextPreview/useCallback:b1f7303dc5ce75f2b496:bypass:Use the typed command port for this effect (bridge.request/text).:b718f1354f7247312eca",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "AttachTask/attach/work:bypass:Use the typed command port for this effect (bridge.request/link).:b718f1354f7247312eca",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "ImageReview/review/work:bypass:Use the typed command port for this effect (bridge.request/mediaReview).:b718f1354f7247312eca",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/features/files/renderer/LibraryDetails.tsx",
-      "key": "ImageReview/undo/work:bypass:Use the typed command port for this effect (bridge.request/mediaUndo).:b718f1354f7247312eca",
-      "related": [],
-      "value": 1
-    },
     {
       "rule": "lint/difm/renderer-effects",
diff --git a/development/quality/storage-baseline.json b/development/quality/storage-baseline.json
index f4263d4f..e22517d9 100644
--- a/development/quality/storage-baseline.json
+++ b/development/quality/storage-baseline.json
@@ -2,10 +2,4 @@
   "source": "d5c0ea32",
   "findings": [
-    {"rule":"storage/unledgered-schema","file":"apps/desktop/src/features/files/main/folders.ts","key":"file_folder_labels","related":[],"value":1},
-    {"rule":"storage/unledgered-schema","file":"apps/desktop/src/features/files/main/folders.ts","key":"file_folders","related":[],"value":1},
-    {"rule":"storage/unledgered-schema","file":"apps/desktop/src/features/files/main/folders.ts","key":"file_placements","related":[],"value":1},
-    {"rule":"storage/unledgered-schema","file":"apps/desktop/src/features/files/main/folders.ts","key":"file_placements_legacy","related":[],"value":1},
-    {"rule":"storage/unledgered-schema","file":"apps/desktop/src/features/files/main/service.ts","key":"file_tags","related":[],"value":1},
-    {"rule":"storage/unledgered-schema","file":"apps/desktop/src/features/files/main/wiring.ts","key":"file_view_preferences","related":[],"value":1},
     {"rule":"storage/unledgered-schema","file":"apps/desktop/src/main/commands/service.ts","key":"command_operations","related":[],"value":1},
     {"rule":"storage/unledgered-schema","file":"apps/desktop/src/main/computer-use/wiring.ts","key":"computer_use_settings","related":[],"value":1},
diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml
index 9c166365..6fde0789 100644
--- a/pnpm-lock.yaml
+++ b/pnpm-lock.yaml
@@ -686,7 +686,13 @@ importers:
         specifier: workspace:*
         version: link:../../packages/storage
+      '@jini-ai/chat':
+        specifier: 0.7.8
+        version: 0.7.8(f672cc67cdae2d02580fc85d30712bf8)
       '@jini-ai/core':
         specifier: 0.7.8
         version: 0.7.8
+      '@jini-ai/db':
+        specifier: 0.7.8
+        version: 0.7.8(react-dom@19.3.1(react@19.3.1))(react@19.3.1)
       '@jini-ai/file-processor':
         specifier: 0.7.8
@@ -695,4 +701,7 @@ importers:
         specifier: 0.7.8
         version: 0.7.8(@dnd-kit/core@6.3.1(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(@dnd-kit/sortable@10.0.0(@dnd-kit/core@6.3.1(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(react@19.3.1))(@dnd-kit/utilities@3.2.2(react@19.3.1))(@mcp-ui/client@7.1.1(@cfworker/json-schema@4.1.8)(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(@radix-ui/react-slot@1.5.2(@types/react-dom@19.3.0(@types/react@19.3.3))(@types/react@19.3.3)(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(class-variance-authority@0.7.1)(clsx@2.1.1)(parse5@8.0.1)(react-dom@19.3.1(react@19.3.1))(react@19.3.1)(zod@4.6.7)
+      '@tanstack/react-virtual':
+        specifier: 3.13.12
+        version: 3.13.12(react-dom@19.3.1(react@19.3.1))(react@19.3.1)
       '@tesseract.js-data/eng':
         specifier: 1.0.0
```

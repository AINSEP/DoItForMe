# Wave 1B · M3 Documents, Notes/Office and Views · 2026-12-08

Base `985687bacac9a6285a5ba5ff2721e40a619450d1` (`codex/refactor`). Destination `codex/rf-m3` only. The M0 `officeExportAction` and Office session remain in use. Cross-feature reads, scoped tool registration, renderer dispatch and browser effects are supplied by host composition.

- Views/Design owns the board, markup, saved-chart query/action, Custom/Chat views, live bindings, record/table UI, embedded editor/workbook, and plugin-frame lifecycle. The frozen canvas still receives the same callbacks and host entries. No change to frame origin/source/token checks, sandbox flags, request limits, or approval modal behavior.
- The embedded persistence adapter uses the same engine and catalog with injected Library, Notes, Office and validation callbacks. The document tools keep the same run scope and draft object identity, revision checks, pending-suggestion acceptance rules, undo callbacks, accepted export, and Library grants. Saved chart channel bindings are still in the host and the Admin registry/store is unchanged.
- Slide and Design route files were already two-line host entries for feature pages at this base. They remain lazy, including shared Design CSS at their original route boundaries. Deck embed and its chat schema now bind at the feature/composition seam. Notes/Office owns the moved Stickies locale dictionary.
- The two old directed EmbeddedEditor/EmbeddedSheet cycle edges are removed without replacement. Both now depend on a shared editor port type. The editor still enters the workbook only on the Spreadsheet branch. Host composition lazily supplies both the feature workbook and the Univer driver, so React has no dependency on a concrete adapter.
- Calendar plugin source/optional binding, chat dispatch, approval policy and registry implementation were not edited. Existing registry IDs, aliases, risks, visibility, input schemas and caller identity are preserved. UI writes use the same checked native/web transport as before. No preload, channel inventory, parity inventory or composition root/manifest change.

## Verification

- With Node 24 and pnpm 10.33.2, `pnpm install --frozen-lockfile` passed with the lease lockfile hunk applied locally.
- `DIFM_GUARD_BASE=985687bacac9a6285a5ba5ff2721e40a619450d1 pnpm run gates` passed on the clean base and on M3 with the full lease diff applied locally. Electron/preload, Vite renderer and emitted web host built. All 13 frozen paths are byte-identical to adoption `6df266481b0312ff1a37fdefc1eada68ef1a415c`.
- `pnpm run guards:fixtures` passed on M3. No tests, evals, journeys, Vitest, Playwright, app launch, owner's profile or port 5176.
- No channel or registered command delta. Gates report 694 route/IPC keys, 0 classification errors, 406 visible command/bridge IDs and 132 UI-only IDs on both builds. Transport remains at 51 command aliases, 23 Library aliases across two wires, four lifecycle/continuation channels, three Notes mutation aliases, five Phone aliases, 10 migrated event lifecycles and 85 legacy invokes. Turn-one tool counts are unchanged.

| Guard inventory | Before | After |
| --- | ---: | ---: |
| General | 587 | 505 |
| R1d | 329 | 324 |
| Storage | 114 | 114 |
| Total | 1,030 | 943 |

The general removals are 56 hook findings, 23 renderer-effect findings, two directed type-cycle rows and one cognitive-complexity row. R1d retires five exact unused-error findings. Storage is unchanged at 55 sites and zero raw transactions/statements. The two CSS moves are byte-identical. No new or rekeyed allowances, altered guard scopes, raised ceilings, or capture.

## Lazy renderer graph

Compared static imports and dynamic import targets in the emitted production Vite assets. Names below identify the feature payloads, not every tiny route forwarder. All listed deferred payloads stay outside the startup static closure.

| Surface | Base | M3 with lease |
| --- | --- | --- |
| Office landing | OfficePage-DwF_S9-r.js | OfficePage-sHgZ7KeI.js |
| Embedded editor | EmbeddedEditor-CuxPP6Uf.js | EmbeddedEditor-daC9hsco.js, EmbeddedEditor-CriJvl9-.js |
| Workbook | EmbeddedSheet-B10wA6Db.js | EmbeddedSheet-BobAKtlI.js, univer-DaOqRbAN.js |
| PDF detail | PdfFile-Ogi0Rm_O.js, PdfFile-BXKatWaX.js | PdfFile-Dfmd5u2d.js, PdfFile-DyXM_XDc.js |
| PDF catalog | PdfsPage-GykPBlhv.js, PdfsPage-F388rhdE.js | PdfsPage-X_hEWena.js, PdfsPage-BtU8FcpZ.js |
| Slides | SlidesPage-C41HLIvH.js, SlidesPage-CYhI0ODt.js | SlidesPage-WoBD8_AO.js, SlidesPage-BRQSgkNY.js |
| Slide embed | DeckEmbed-2QcMl5GD.js | DeckEmbed-DRoGpGIF.js |
| Design | DesignPage-UrOyNCK4.js, DesignPage-CEn51phb.js | DesignPage-D-vh1yu9.js, DesignPage-C0jtTJZC.js |

Custom and saved Views keep their existing shell entry and frozen canvas slot. Office and the frozen ViewCanvas still defer the host EmbeddedEditor path. The editor now loads the feature presentation through that path, then asks the host for the workbook only for a spreadsheet snapshot. That slot loads the sheet presentation and the driver together. PDF worker and Slides export remain behind their existing dynamic paths. No Vite or web-host configuration diff.

## Risks and landing order

This is Linux build and static evidence. Live Office editing and export, workbook interactions, Mac packaging, real-engine Office workflows and optional Calendar demo were not exercised in a running app. Plugin frame tokens should be checked in the owner smoke pass because mount/release ownership moved, though the checked wire and frame rules are unchanged. Vite's size advisory and Fontconfig cache messages were nonblocking.

Apply the serial-lease patch to the branch with the coordinator's normal integration ordering before frozen install or gates. The branch by itself omits the needed workspace lock links, host compatibility callbacks and ratchet deletions. A frozen install or build/gate run on the bare branch can fail for those missing changes.

## Changed-path manifest

```text
M	apps/desktop/src/main/composition/bridges/views-editor-io.ts
A	apps/desktop/src/main/composition/bridges/views-embedded-tools.ts
M	apps/desktop/src/main/saved-charts.ts
M	apps/desktop/src/main/views/embedded-tools.ts
M	apps/desktop/src/main/views/embedded.ts
M	apps/desktop/src/renderer/components/OpenChartButton.tsx
A	apps/desktop/src/renderer/composition/chart-action.tsx
A	apps/desktop/src/renderer/composition/deck-embed.tsx
A	apps/desktop/src/renderer/composition/design-board.tsx
M	apps/desktop/src/renderer/composition/design-page.tsx
A	apps/desktop/src/renderer/composition/design-reads.ts
M	apps/desktop/src/renderer/composition/documents.tsx
A	apps/desktop/src/renderer/composition/embedded-editor.tsx
M	apps/desktop/src/renderer/composition/playground.tsx
A	apps/desktop/src/renderer/composition/view-controls.tsx
A	apps/desktop/src/renderer/composition/view-frame-host.ts
A	apps/desktop/src/renderer/composition/view-queries.ts
A	apps/desktop/src/renderer/composition/view-surfaces.tsx
A	apps/desktop/src/renderer/composition/view-widget.tsx
M	apps/desktop/src/renderer/composition/views-page.tsx
M	apps/desktop/src/renderer/pages/design/MarkupDialog.tsx
M	apps/desktop/src/renderer/pages/design/live-design.ts
M	apps/desktop/src/renderer/pages/design/screen-document.ts
M	apps/desktop/src/renderer/pages/slides/DeckEmbed.tsx
M	apps/desktop/src/renderer/pages/stickies/stickies-i18n.ts
M	apps/desktop/src/renderer/views/ChatView.tsx
M	apps/desktop/src/renderer/views/CollectionView.tsx
M	apps/desktop/src/renderer/views/CustomPage.tsx
M	apps/desktop/src/renderer/views/EmbeddedEditor.tsx
M	apps/desktop/src/renderer/views/EmbeddedSource.tsx
M	apps/desktop/src/renderer/views/PageDialog.tsx
M	apps/desktop/src/renderer/views/PluginFullPage.tsx
M	apps/desktop/src/renderer/views/PluginWidget.tsx
M	apps/desktop/src/renderer/views/ViewEditor.tsx
M	apps/desktop/src/renderer/views/ViewTable.tsx
M	apps/desktop/src/renderer/views/ViewsPage.tsx
M	apps/desktop/src/renderer/views/live-data.ts
M	features/documents/src/react/index.ts
A	features/documents/src/react/slides/chat-deck.ts
M	features/notes-office/src/core/index.ts
A	features/notes-office/src/core/stickies-i18n.ts
M	features/views-design/package.json
M	features/views-design/src/adapters/index.ts
A	features/views-design/src/adapters/views/embedded.ts
A	features/views-design/src/core/design/screen-document.ts
M	features/views-design/src/core/index.ts
R052	apps/desktop/src/renderer/pages/design/BoardView.tsx	features/views-design/src/react/design/BoardView.tsx
A	features/views-design/src/react/design/MarkupDialog.tsx
A	features/views-design/src/react/design/live-design.ts
M	features/views-design/src/react/index.ts
A	features/views-design/src/react/playground/OpenChartButton.tsx
R093	apps/desktop/src/renderer/pages/playground/NewChart.tsx	features/views-design/src/react/playground/chart-queries.ts
R081	apps/desktop/src/renderer/pages/playground/SavedCharts.tsx	features/views-design/src/react/playground/saved-chart-query.ts
A	features/views-design/src/react/views/ChatView.tsx
A	features/views-design/src/react/views/CollectionView.tsx
A	features/views-design/src/react/views/CustomPage.tsx
A	features/views-design/src/react/views/EmbeddedEditor.tsx
R074	apps/desktop/src/renderer/views/EmbeddedSheet.tsx	features/views-design/src/react/views/EmbeddedSheet.tsx
A	features/views-design/src/react/views/EmbeddedSource.tsx
A	features/views-design/src/react/views/PageDialog.tsx
A	features/views-design/src/react/views/PluginFullPage.tsx
A	features/views-design/src/react/views/PluginWidget.tsx
A	features/views-design/src/react/views/ViewEditor.tsx
A	features/views-design/src/react/views/ViewTable.tsx
A	features/views-design/src/react/views/editor-ports.ts
R100	apps/desktop/src/renderer/views/embedded-editors.css	features/views-design/src/react/views/embedded-editors.css
A	features/views-design/src/react/views/frame-host.ts
A	features/views-design/src/react/views/live-data.ts
A	features/views-design/src/react/views/view-lists.ts
R100	apps/desktop/src/renderer/views/views.css	features/views-design/src/react/views/views.css
M	features/views-design/src/tools/index.ts
A	features/views-design/src/tools/views/embedded-tools.ts
R069	apps/desktop/src/main/views/live-document.ts	features/views-design/src/tools/views/live-document.ts
A	features/views-design/src/tools/views/saved-charts.ts
A	development/refactor-finish-m3-report-2026-12-08.md
```

## Serial-lease changes for the coordinator

Save the exact patch below and apply it with `git apply --unidiff-zero` on the M3 branch. The renderer compatibility adapter preserves existing action envelopes, rather than growing the renderer command allowlist or parity inventory. The lockfile adds only existing, pinned workspace/importer links. The snapshots contain deletion-only ratchets.

```diff
diff --git a/apps/desktop/src/renderer/composition/command-effects.ts b/apps/desktop/src/renderer/composition/command-effects.ts
index 684a6f71..f1942e06 100644
--- a/apps/desktop/src/renderer/composition/command-effects.ts
+++ b/apps/desktop/src/renderer/composition/command-effects.ts
@@ -0,0 +1,2 @@
+import type { ChartSpec, DesignBridge, DesignRequest, ViewRequest, ViewsBridge } from '@difm/contracts';
+import type { AppDataBridge } from '../../contracts/app-data.ts';
@@ -16,0 +19,31 @@ export function downloadOfficeFile({ bytes, mime, name }: EditorDownload) {
+
+export function openOfficeAssistant() {
+  window.dispatchEvent(new Event('difm:office-assist'));
+}
+
+/** Puts a prepared request in the assistant composer and opens the assistant. */
+export function composeForAssistant(text: string) {
+  openOfficeAssistant();
+  window.dispatchEvent(new CustomEvent('difm:assistant-compose', { detail: text }));
+}
+
+// These capabilities keep the existing checked transport actions when binding feature UI.
+// They are limited to the discriminants used by the extracted renderers.
+type ViewEffect = Extract<ViewRequest, { type:
+  'create' | 'save' | 'undo' | 'pin' | 'rename' | 'duplicate' | 'reorder' | 'undoReorder' | 'trash'
+  | 'templateReview' | 'templateInstall' | 'pluginPageMount' | 'pluginPageCommand' | 'pluginPageRelease'
+  | 'widgetMount' | 'widgetEvent' | 'widgetRelease' | 'editorPatch' | 'office'
+}>;
+type DesignEffect = Extract<DesignRequest, { type: 'board-list' | 'board-get' | 'export' | 'image-place' | 'board-rename' | 'style-set' | 'markup-save' }>;
+
+export function requestViewEffect<R extends ViewEffect>(bridge: ViewsBridge, request: R) {
+  return bridge.request(request);
+}
+
+export function requestDesignEffect<R extends DesignEffect>(bridge: DesignBridge, request: R) {
+  return bridge.request(request);
+}
+
+export function saveWorkspaceChart(bridge: AppDataBridge, spec: ChartSpec) {
+  return bridge.saveChart(spec);
+}
diff --git a/development/quality/error-baseline.json b/development/quality/error-baseline.json
index 2b12d5fc..56d5414c 100644
--- a/development/quality/error-baseline.json
+++ b/development/quality/error-baseline.json
@@ -136 +135,0 @@
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/OpenChartButton.tsx","key":"3dfa46cc2979c3cd6744:33de8db6712a6cba9709","related":[],"value":1},
@@ -165,4 +163,0 @@
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/views/EmbeddedEditor.tsx","key":"7b1e6b8da42fa6b73a59:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/views/PluginFullPage.tsx","key":"a7cadc9e3c8ca32e3d56:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/views/PluginWidget.tsx","key":"d5beff53454406f0bec1:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/views/ViewsPage.tsx","key":"00ce969f2d0794e5ebc0:3ec856d732072d4acba2","related":[],"value":1},
diff --git a/development/quality/guard-baseline.json b/development/quality/guard-baseline.json
index cfb7a777..88fefeda 100644
--- a/development/quality/guard-baseline.json
+++ b/development/quality/guard-baseline.json
@@ -626,18 +625,0 @@
-    {
-      "rule": "boundary/type-cycle",
-      "file": "apps/desktop/src/renderer/views/EmbeddedEditor.tsx",
-      "key": "directed-edge",
-      "related": [
-        "apps/desktop/src/renderer/views/EmbeddedSheet.tsx"
-      ],
-      "value": 1
-    },
-    {
-      "rule": "boundary/type-cycle",
-      "file": "apps/desktop/src/renderer/views/EmbeddedSheet.tsx",
-      "key": "directed-edge",
-      "related": [
-        "apps/desktop/src/renderer/views/EmbeddedEditor.tsx"
-      ],
-      "value": 1
-    },
@@ -1726,7 +1707,0 @@
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/OpenChartButton.tsx",
-      "key": "[\"OpenChartButton\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
@@ -2034,63 +2008,0 @@
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/design/BoardView.tsx",
-      "key": "[\"BoardToolbar\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/design/BoardView.tsx",
-      "key": "[\"BoardView\",\"useBoard\",\"151d8f1b610769f6b6d3\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/design/BoardView.tsx",
-      "key": "[\"BoardView\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/design/BoardView.tsx",
-      "key": "[\"OpenBoard\",\"useAssistantSelection\",\"aa0d34745739a2ec0789\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/design/BoardView.tsx",
-      "key": "[\"OpenBoard\",\"useBoardAction\",\"e7b62ae442ebf06a5819\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/design/BoardView.tsx",
-      "key": "[\"OpenBoard\",\"useBoardCommands\",\"ad15eebb27b7ae8f4946\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/design/BoardView.tsx",
-      "key": "[\"OpenBoard\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/design/MarkupDialog.tsx",
-      "key": "[\"MarkupDialog\",\"useMarkupPort\",\"d70f21a33fc2233ee4bc\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/design/MarkupDialog.tsx",
-      "key": "[\"MarkupDialog\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
@@ -2139,273 +2050,0 @@
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/ChatView.tsx",
-      "key": "[\"ChatViewControls\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/ChatView.tsx",
-      "key": "[\"ChatView\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/ChatView.tsx",
-      "key": "[\"ChatView\",\"useView\",\"08b5eee72101395e73d2\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/ChatView.tsx",
-      "key": "[\"ChatView\",\"useVisible\",\"5d0fa643ef47761a6284\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CollectionView.tsx",
-      "key": "[\"CollectionView\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CollectionView.tsx",
-      "key": "[\"DeletedRows\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CollectionView.tsx",
-      "key": "[\"EditRecord\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CollectionView.tsx",
-      "key": "[\"RowGrid\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CollectionView.tsx",
-      "key": "[\"RowList\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CustomPage.tsx",
-      "key": "[\"CatalogAction\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CustomPage.tsx",
-      "key": "[\"CatalogList\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CustomPage.tsx",
-      "key": "[\"CustomPage\",\"useCustomRoute\",\"e399a2f20fae37e9cbe1\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CustomPage.tsx",
-      "key": "[\"CustomPage\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CustomPage.tsx",
-      "key": "[\"NewPage\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CustomPage.tsx",
-      "key": "[\"PageRow\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CustomPage.tsx",
-      "key": "[\"ReviewContents\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CustomPage.tsx",
-      "key": "[\"SavedPageList\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/CustomPage.tsx",
-      "key": "[\"TemplateReviewPanel\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedEditor.tsx",
-      "key": "[\"DocumentActions\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedEditor.tsx",
-      "key": "[\"EditorContent\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedEditor.tsx",
-      "key": "[\"EditorDropStatus\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedEditor.tsx",
-      "key": "[\"EditorNotices\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedEditor.tsx",
-      "key": "[\"EmbeddedDocument\",\"useImageSource\",\"0c27982072843366e86f\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedEditor.tsx",
-      "key": "[\"EmbeddedDocument\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedEditor.tsx",
-      "key": "[\"EmbeddedEditor\",\"useEditorFileDrop\",\"6f6d3602c8f442e9eab4\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedEditor.tsx",
-      "key": "[\"EmbeddedEditor\",\"useEditor\",\"d0d5590ba7a34210daee\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedEditor.tsx",
-      "key": "[\"EmbeddedEditor\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedEditor.tsx",
-      "key": "[\"HistoryActions\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedSheet.tsx",
-      "key": "[\"ChartFigure\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedSheet.tsx",
-      "key": "[\"EditableWorkbook\",\"useNativeGrid\",\"498011d6d8d5b00a5ec3\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedSheet.tsx",
-      "key": "[\"EditableWorkbook\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedSheet.tsx",
-      "key": "[\"PreviewCells\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedSheet.tsx",
-      "key": "[\"SheetActions\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/EmbeddedSource.tsx",
-      "key": "[\"EmbeddedSource\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/PluginFullPage.tsx",
-      "key": "[\"MountedPage\",\"usePluginMount\",\"75d1b317f5a07b439587\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/PluginFullPage.tsx",
-      "key": "[\"MountedPage\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/PluginFullPage.tsx",
-      "key": "[\"PluginFullPage\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/PluginWidget.tsx",
-      "key": "[\"PluginWidget\",\"useMount\",\"f91f635fb4e4ecb8548e\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/PluginWidget.tsx",
-      "key": "[\"PluginWidget\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
@@ -2468,49 +2106,0 @@
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/ViewEditor.tsx",
-      "key": "[\"ComponentPicker\",\"useDeckList\",\"69cdd1b1d3b5e1376312\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/ViewEditor.tsx",
-      "key": "[\"ComponentPicker\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/ViewEditor.tsx",
-      "key": "[\"DeckPicker\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/ViewEditor.tsx",
-      "key": "[\"ViewEditor\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/ViewTable.tsx",
-      "key": "[\"TableCell\",\"useFormats\",\"fa0356981c83b2ba316f\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/ViewTable.tsx",
-      "key": "[\"ViewTable\",\"useFormats\",\"fa0356981c83b2ba316f\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/views/ViewTable.tsx",
-      "key": "[\"ViewTable\",\"useTaskTableWindow\",\"adcd18a2b1566421e5d2\"]",
-      "related": [],
-      "value": 1
-    },
@@ -3476,7 +3065,0 @@
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/OpenChartButton.tsx",
-      "key": "OpenChartButton/open:bypass:Use the typed command port for this effect (bridge.saveChart).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
@@ -3637,42 +3219,0 @@
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/pages/design/BoardView.tsx",
-      "key": "BoardDialogs/JsxExpression:8d044d2a6d80c10165ca:bypass:Use the typed command port for this effect (bridge.request/board-rename).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/pages/design/BoardView.tsx",
-      "key": "BoardDialogs/JsxExpression:c08004d914ccee155d84:bypass:Use the typed command port for this effect (bridge.request/style-set).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/pages/design/BoardView.tsx",
-      "key": "useBoardCommands/addImage/run:7b1c1e0c1b5b6a464e50:bypass:Use the typed command port for this effect (bridge.request/image-place).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/pages/design/BoardView.tsx",
-      "key": "useBoardCommands/exportAs/run:7b1c1e0c1b5b6a464e50:bypass:Use the typed command port for this effect (bridge.request/export).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/pages/design/MarkupDialog.tsx",
-      "key": "composeForAssistant:bypass:Use the typed command port for this effect (event:difm:assistant-compose).:44ff7b02c80d38b26dd6",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/pages/design/MarkupDialog.tsx",
-      "key": "useMarkupPort/useMemo:b1f7303dc5ce75f2b496/onSubmit:bypass:Use the typed command port for this effect (bridge.request/markup-save).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
@@ -3693,112 +3233,0 @@
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/pages/design/live-design.ts",
-      "key": "useBoard/useCallback:09c427d8229b6760a2a5:bypass:Use the typed command port for this effect (bridge.request/board-get).:f8d397a33fcb9725db96",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/pages/design/live-design.ts",
-      "key": "useBoardList/useCallback:09c427d8229b6760a2a5:bypass:Use the typed command port for this effect (bridge.request/board-list).:f8d397a33fcb9725db96",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/ChatView.tsx",
-      "key": "ChatViewControls/apply:bypass:Use the typed command port for this effect (bridge.request/*).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/ChatView.tsx",
-      "key": "ChatViewControls/apply:bypass:Use the typed command port for this effect (bridge.request/*).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/CustomPage.tsx",
-      "key": "NewPage/create:bypass:Use the typed command port for this effect (bridge.request/create).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/CustomPage.tsx",
-      "key": "SavedPageList/run:bypass:Use the typed command port for this effect (bridge.request/*).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/CustomPage.tsx",
-      "key": "TemplateReviewPanel/install:bypass:Use the typed command port for this effect (bridge.request/templateInstall).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/CustomPage.tsx",
-      "key": "TemplateReviewPanel/useEffect:b1f7303dc5ce75f2b496:bypass:Use the typed command port for this effect (bridge.request/templateReview).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/EmbeddedEditor.tsx",
-      "key": "useEditor/patch/run:7b1c1e0c1b5b6a464e50:bypass:Use the typed command port for this effect (bridge.request/editorPatch).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/EmbeddedSource.tsx",
-      "key": "findSources:bypass:Use the typed command port for this effect (bridge.request/office).:74883614c4c79e12bebc",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/PluginFullPage.tsx",
-      "key": "PluginFrame/useEffect:b1f7303dc5ce75f2b496/connect:58cd50733e304adce10e:bypass:Use the typed command port for this effect (bridge.request/pluginPageCommand).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/PluginFullPage.tsx",
-      "key": "usePluginMount/useEffect:b1f7303dc5ce75f2b496/release:bypass:Use the typed command port for this effect (bridge.request/pluginPageRelease).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/PluginFullPage.tsx",
-      "key": "usePluginMount/useEffect:b1f7303dc5ce75f2b496:bypass:Use the typed command port for this effect (bridge.request/pluginPageMount).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/PluginWidget.tsx",
-      "key": "PluginWidget/onEvent:bypass:Use the typed command port for this effect (bridge.request/widgetEvent).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/PluginWidget.tsx",
-      "key": "useMount/useEffect:b1f7303dc5ce75f2b496/read:bypass:Use the typed command port for this effect (bridge.request/widgetMount).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/views/PluginWidget.tsx",
-      "key": "useMount/useEffect:b1f7303dc5ce75f2b496/release:bypass:Use the typed command port for this effect (bridge.request/widgetRelease).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
@@ -4211,7 +3639,0 @@
-    {
-      "rule": "lint/sonarjs/cognitive-complexity",
-      "file": "apps/desktop/src/main/views/embedded.ts",
-      "key": "nextEdit:refactorFunction",
-      "related": [],
-      "value": 11
-    },
diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml
index 9c166365..8a1e274a 100644
--- a/pnpm-lock.yaml
+++ b/pnpm-lock.yaml
@@ -930,0 +931,3 @@ importers:
+      '@difm/editor':
+        specifier: workspace:*
+        version: link:../../packages/editor
@@ -945,0 +949,3 @@ importers:
+      '@jini-ai/canvas':
+        specifier: 0.7.8
+        version: 0.7.8(@excalidraw/excalidraw@0.18.1(@types/react-dom@19.3.0(@types/react@19.3.3))(@types/react@19.3.3)(immer@11.2.14)(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(@jini-ai/ui@0.7.8(@dnd-kit/core@6.3.1(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(@dnd-kit/sortable@10.0.0(@dnd-kit/core@6.3.1(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(react@19.3.1))(@dnd-kit/utilities@3.2.2(react@19.3.1))(@mcp-ui/client@7.1.1(@cfworker/json-schema@4.1.8)(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(@radix-ui/react-slot@1.5.2(@types/react-dom@19.3.0(@types/react@19.3.3))(@types/react@19.3.3)(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(class-variance-authority@0.7.1)(clsx@2.1.1)(parse5@8.0.1)(react-dom@19.3.1(react@19.3.1))(react@19.3.1)(zod@4.6.7))(html2canvas-pro@2.6.6)(kysely@0.29.9)(parse5@8.0.1)(react-dom@19.3.1(react@19.3.1))(react@19.3.1)
```

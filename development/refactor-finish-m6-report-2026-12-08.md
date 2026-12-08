# Wave 1B · M6 Admin, Messaging/Notify and Vault · 2026-12-08

Base: `985687bacac9a6285a5ba5ff2721e40a619450d1` on `codex/refactor`, as dispatched. Destination: `codex/rf-m6` only.

## Extraction

- **Admin.** The Admin package now owns the presentation provider. The host supplies its localized catalog and desktop AdminKit. Activity, Trash/Trash settings and Setup now bind the existing Admin feature screens in `renderer/composition/admin-pages.tsx`. The host supplies the action-mode audit slot and the existing checked Trash/setup ports.
- **Messaging/Notify.** Messaging/Notify now owns the native banner title/body projection. Native toast construction, browser fallback, activation and the profile-local outbox worker remain host adapters. Messaging settings keep their existing callbacks and use the feature-owned masked credential input.
- **Vault.** The feature owns API-key launcher/dialog, rows, strings, styles and masked input. Vault composition supplies credential actions, translations, provider presets, dialog controls and the Passwords slot. Secrets and approval screens now use the same vault composition rather than page-local host wrappers. Vault storage cases moved to the Vault testing entry and receive the existing SQLite/redaction wiring from the app's test-only harness. The MCP stdio redaction case stays in the host. No credential backend or persistence change and no new Jini version.

## Evidence and behavioral comparison

- **Trash and Activity undo.** The Trash registrations and table mappings are unchanged, including workspace notes/stickies, documents, action items, tasks, views, chat, Library, Memory, and credential records. Credential restore remains owner-only. Activity still receives the same bridge and audit slot. `activity.*`, `undo.target`, and the registry inverse/stale-state checks are unchanged.
- **Credential masking and approvals.** The text input keeps the same autofill/capture opt-outs, CSS masking, reveal state and masked copy/cut blocking. Rows use the same bullet mask and last-four metadata. Existing key update/test/connect requests and website-login approval decisions go through the same aliases and checked registry. No raw failure text or secret value is added to renderer feedback. Expected aborts are distinguished from ordinary credential operation failures.
- **Notification acknowledgement and workers.** The inbox still navigates before acknowledging the same token, and the host still clears only a matching token. Native banner precedence, 240-character truncation and fallback copy match the base. Both hosts still emit `notification-outbox-worker.js` beside the outbox driver and resolve the same relative URL.
- **Channel/command delta: none.** No preload, web transport, shared contract, command registry, parity inventory, chat dispatch or Calendar plug-in change. The import-only prompt landing hunk points to Vault composition with the same approval UI. Both inventories reported 694 routes/IPC actions, no classification errors, 406 visible IDs and 132 UI-only IDs. Transport still reports 51 command aliases, 23 Library action aliases on two wires, four lifecycle/continuation channels, three Notes mutation aliases, five Phone aliases, 10 preload event lifecycles and 85 legacy invokes.

## Verification

- Node 24, pnpm 10.33.2. Installed dependencies with `pnpm install --frozen-lockfile`, using the lockfile importer change below for the M6 run. No new Jini package version.
- Both commands used the dispatched SHA as `DIFM_GUARD_BASE`. No tests, evals, journeys, Vitest, Playwright or app launch. No keychain or safeStorage.

- `pnpm run gates` passed on the base and on M6 with the serial-lease diff applied. Both the Electron renderer and web host were built. The four emitted outbox driver/worker files were byte-identical to the base builds. The renderer bundle includes the relocated masking selector and API key styles.
- `pnpm run guards:fixtures` passed on M6 with the serial-lease diff applied. The first M6 gate run flagged a close handler hidden in the API Keys wrapper’s prop spread. The handler is now explicit, and both permitted commands were rerun. Vite chunk-size and Fontconfig cache warnings were nonblocking.

| Guard allowance | Base | M6 with lease |
| --- | ---: | ---: |
| General | 587 | 564 |
| R1d | 329 | 324 |
| Storage | 114 | 114 |
| Total | 1,030 | 1,002 |

The general reduction is 17 missing-hook-injection findings and six renderer-effect findings. R1d retires five unused-error findings. Storage remains 55 sites and zero raw transaction starts/statements. No allowance was transferred to an edited move or raised.

## Risks

Linux build, static equivalence and guard evidence only. Native presentation, actual delivery, Mac packaging, real credential flows and the moved fixture cases were not exercised. The coordinator must apply the patch below before a frozen install and gates. Without it, the branch omits the lockfile importer, retained callers still point to the pre-move paths, and the guard ledgers still contain the retired rows. None of those shared or cross-job paths are committed.

## Changed-path manifest

Status with rename detection, relative to repository root. This includes this report and excludes the serial-lease patch paths listed below.

```text
M	apps/desktop/src/main/composition/bridges/notification-native.ts
M	apps/desktop/src/main/secrets.test.ts
A	apps/desktop/src/renderer/composition/admin-pages.tsx
R074	apps/desktop/src/renderer/components/AdminPresentation.tsx	apps/desktop/src/renderer/composition/admin-presentation.tsx
M	apps/desktop/src/renderer/composition/admin-ui.ts
M	apps/desktop/src/renderer/composition/messaging-notify.tsx
D	apps/desktop/src/renderer/composition/vault-ui.ts
A	apps/desktop/src/renderer/composition/vault-ui.tsx
D	apps/desktop/src/renderer/pages/Activity.tsx
D	apps/desktop/src/renderer/pages/Secrets.tsx
D	apps/desktop/src/renderer/pages/Trash.tsx
D	apps/desktop/src/renderer/pages/passwords/LoginApprovalPrompt.tsx
D	apps/desktop/src/renderer/pages/passwords/Passwords.tsx
D	apps/desktop/src/renderer/pages/workspace/SetupWizard.tsx
A	features/admin/src/react/AdminPresentation.tsx
M	features/admin/src/react/index.ts
M	features/messaging-notify/src/core/index.ts
A	features/messaging-notify/src/core/notification-banner.ts
M	features/secrets-vault/package.json
R100	apps/desktop/src/renderer/components/api-keys/api-keys-i18n.ts	features/secrets-vault/src/core/api-keys-i18n.ts
M	features/secrets-vault/src/core/index.ts
R097	apps/desktop/src/renderer/components/VaultSecretInput.tsx	features/secrets-vault/src/react/VaultSecretInput.tsx
R053	apps/desktop/src/renderer/components/api-keys/ApiKeysLauncher.tsx	features/secrets-vault/src/react/api-keys/ApiKeysLauncher.tsx
R063	apps/desktop/src/renderer/components/api-keys/KeyRow.tsx	features/secrets-vault/src/react/api-keys/KeyRow.tsx
R100	apps/desktop/src/renderer/components/api-keys/api-keys.css	features/secrets-vault/src/react/api-keys/api-keys.css
A	features/secrets-vault/src/react/api-keys/ports.ts
M	features/secrets-vault/src/react/index.ts
A	features/secrets-vault/src/react/vault-secret-input.css
M	features/secrets-vault/src/testing/index.ts
A	features/secrets-vault/src/testing/storage-checks.ts
A	development/refactor-finish-m6-report-2026-12-08.md
```

## Serial-lease changes for the coordinator

This exact unified diff is relative to the M6 branch. It contains only the host caller import changes, the old host masking rule removal, the pinned UI-kit lockfile importer and the two guard-snapshot reductions. Apply after the M6 commit lands. Do not re-capture or rebaseline.

```diff
diff --git a/apps/desktop/src/renderer/App.tsx b/apps/desktop/src/renderer/App.tsx
index f34ad650693e05197f4981b5ffc0e4f79c667db6..98f3cda132db6f411938aec42258bc0692ddc297 100644
--- a/apps/desktop/src/renderer/App.tsx
+++ b/apps/desktop/src/renderer/App.tsx
@@ -22,11 +22,11 @@ import type { RendererSlots } from './composition/slots.ts';
 import type { AssistantAction } from '../contracts/assistant-context.ts';
 import { pluginTranslator } from './i18n/plugin-text.ts';
 import { legacyOfficeRoute } from '@difm/contracts';
-import { ApiKeysLauncher } from './components/api-keys/ApiKeysLauncher.tsx';
+import { ApiKeysLauncher } from './composition/vault-ui.tsx';
 import { AppSidebar } from './components/AppSidebar.tsx';
 import { CommandPrompts } from './components/CommandPrompts.tsx';
 import { hasWorkspaceModal, useWorkspaceModalFocus } from './components/workspace-overlay-focus.ts';
-import { SetupWizard, useSetupWizard } from './pages/workspace/SetupWizard.tsx';
+import { SetupWizard, useSetupWizard } from './composition/admin-pages.tsx';
 import { useTaskQuery } from './shared/task-query.ts';
 import { usePluginPages, useSavedViews } from './views/ViewsPage.tsx';
 import { usePageHash } from './shared/page-hash.ts';
diff --git a/apps/desktop/src/renderer/components/ChatSecretCard.tsx b/apps/desktop/src/renderer/components/ChatSecretCard.tsx
index 9d8edb4adf8ef0c7f3e501b38d2d9aff097aa5c6..4b1b6cf71766e6554158292633cc140c38249d4e 100644
--- a/apps/desktop/src/renderer/components/ChatSecretCard.tsx
+++ b/apps/desktop/src/renderer/components/ChatSecretCard.tsx
@@ -4,7 +4,7 @@ import type { ExtEventRenderProps } from '@jini-ai/chat/react';
 import type { z } from 'zod';
 import { secretCard, secretCardSavedEvent, type secretAnswer } from '../../contracts/secrets.ts';
 import { readBridge } from '../bridge.ts';
-import { noCaptureAttrs, VaultSecretInput } from './VaultSecretInput.tsx';
+import { noCaptureAttrs, VaultSecretInput } from '@difm/secrets-vault/react';

 const status = {
   saved: 'Credential saved.',
diff --git a/apps/desktop/src/renderer/components/CommandPrompts.tsx b/apps/desktop/src/renderer/components/CommandPrompts.tsx
index 98df46b04592f57b1a2cc11e2b68dfccc431c39f..3269ff39fe023b819c754bec483a6dbdd8502340 100644
--- a/apps/desktop/src/renderer/components/CommandPrompts.tsx
+++ b/apps/desktop/src/renderer/components/CommandPrompts.tsx
@@ -1,6 +1,6 @@
 import { MeetingApproval, isMeetingApproval } from '../../features/meeting/renderer/index.ts';
 import { useT } from '@jini-ai/ui';
-import { LoginApprovalPrompt } from '../pages/passwords/LoginApprovalPrompt.tsx';
+import { LoginApprovalPrompt } from '../composition/vault-ui.tsx';
 import { WorkspaceConfirmation } from '../shared/WorkspaceDialog.tsx';
 import { useEffect, useEffectEvent, useRef, useState } from 'react';
 import type { AssistantAction } from '../../contracts/assistant-context.ts';
diff --git a/apps/desktop/src/renderer/composition/extensions.tsx b/apps/desktop/src/renderer/composition/extensions.tsx
index 96ac8906b1b71eaec74863490bc56d2a3b4d5a03..3ed186a84e9cb683c003b9f18d30046ad939dd1d 100644
--- a/apps/desktop/src/renderer/composition/extensions.tsx
+++ b/apps/desktop/src/renderer/composition/extensions.tsx
@@ -5,7 +5,7 @@ import * as views from '@difm/extensions/react';
 import { bindExtensionActions, readBridge, invoke, bindSkillReviewActions } from '../bridge.ts';
 import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
 import { ToggleSwitch } from '../components/ToggleSwitch.tsx';
-import { VaultSecretInput } from '../components/VaultSecretInput.tsx';
+import { VaultSecretInput } from '@difm/secrets-vault/react';
 import { usePageTab } from '../hooks/use-page-tab.ts';
 import { useFormats } from '../i18n/index.ts';
 import { usePluginText } from '../i18n/plugin-text.ts';
diff --git a/apps/desktop/src/renderer/i18n/dictionaries.ts b/apps/desktop/src/renderer/i18n/dictionaries.ts
index a83fe0d4d1636ab504038fc934df4dd208321a0f..8436cd76cda447455c89314548c339c330324a3f 100644
--- a/apps/desktop/src/renderer/i18n/dictionaries.ts
+++ b/apps/desktop/src/renderer/i18n/dictionaries.ts
@@ -16,7 +16,7 @@ import { SETTINGS_DIALOG_DICTIONARIES } from '@jini-ai/ui';
 import { dialogEs } from './dialog-i18n.ts';
 import { playgroundEs } from '../pages/playground/playground-i18n.ts';
 import { settingsEs } from '../pages/settings-i18n.ts';
-import { apiKeysEs } from '../components/api-keys/api-keys-i18n.ts';
+import { apiKeysEs } from '@difm/secrets-vault';
 import { publishedChatEs } from '../components/published-chat-i18n.ts';
 import { pluginsEs } from '../pages/plugins-i18n.ts';
 import { integrationsEs } from '../pages/integrations-i18n.ts';
diff --git a/apps/desktop/src/renderer/pages/notes/workspace-routes.tsx b/apps/desktop/src/renderer/pages/notes/workspace-routes.tsx
index a9c987c0a878b5ef3b0a50878ac413bb05bf8f8c..4a743ae2f6168d701dd7277c444c1d22450c4d29 100644
--- a/apps/desktop/src/renderer/pages/notes/workspace-routes.tsx
+++ b/apps/desktop/src/renderer/pages/notes/workspace-routes.tsx
@@ -2,7 +2,7 @@ import { useT } from '@jini-ai/ui';
 import { lazy, Suspense } from 'react';
 import type { NotesBridge } from '../../../contracts/notes.ts';
 import { NotesPage } from '../../composition/notes-office.tsx';
-import { AdminPresentation } from '../../components/AdminPresentation.tsx';
+import { AdminPresentation } from '../../composition/admin-presentation.tsx';

 export const noteWorkspaces = {
   notes: NotesPage,
diff --git a/apps/desktop/src/renderer/shell/WorkspacePage.tsx b/apps/desktop/src/renderer/shell/WorkspacePage.tsx
index 9823d8399abd1dced93c4e4bbeef27e92598bbe0..f39bf2540655e12458c5d4f855b604bf2626476f 100644
--- a/apps/desktop/src/renderer/shell/WorkspacePage.tsx
+++ b/apps/desktop/src/renderer/shell/WorkspacePage.tsx
@@ -16,16 +16,15 @@ import type { LibraryBridge } from '../../contracts/library.ts';
 import type { SchedulesBridge } from '../../contracts/schedules.ts';
 import type { ActivityBridge } from '../../contracts/activity.ts';
 import type { ChatBridge, DifmBridge } from '../../contracts/bridge.ts';
-import { AdminPresentation } from '../components/AdminPresentation.tsx';
+import { AdminPresentation } from '../composition/admin-presentation.tsx';
 import { PagePlaceholder } from '../components/PagePlaceholder.tsx';
 import { AgentPlugins } from '../pages/AgentPlugins.tsx';
 import { Plugins } from '../pages/Plugins.tsx';
 import { Skills } from '../pages/Skills.tsx';
 import { Integrations } from '../pages/Integrations.tsx';
-import { Trash, TrashSettings } from '../pages/Trash.tsx';
+import { Activity, Trash, TrashSettings } from '../composition/admin-pages.tsx';
 import { Settings, type SettingsProps } from '../pages/Settings.tsx';
-import { Activity } from '../pages/Activity.tsx';
-import { Secrets } from '../pages/Secrets.tsx';
+import { Secrets } from '../composition/vault-ui.tsx';
 import { TasksPage } from '../pages/tasks/TasksPage.tsx';
 import { Playground } from '../pages/Playground.tsx';
 import { PDFS_PANEL_ID } from '../pages/pdfs/routes.ts';
diff --git a/apps/desktop/src/renderer/shell/workspace-viewers.tsx b/apps/desktop/src/renderer/shell/workspace-viewers.tsx
index f3be33e221b6d23d85a392c922d28f91d18a2588..1455d425343d23f2227e6c3b4eb2006605de1c10 100644
--- a/apps/desktop/src/renderer/shell/workspace-viewers.tsx
+++ b/apps/desktop/src/renderer/shell/workspace-viewers.tsx
@@ -2,7 +2,7 @@ import { lazy, Suspense } from 'react';
 import { useT } from '@jini-ai/ui';
 import { OfficePage, OfficeFileEditor } from '../composition/notes-office.tsx';
 import { officeDocumentsSlot } from '../composition/office-documents.tsx';
-import { AdminPresentation } from '../components/AdminPresentation.tsx';
+import { AdminPresentation } from '../composition/admin-presentation.tsx';
 import { PagePlaceholder } from '../components/PagePlaceholder.tsx';
 import { pluginPageRoute } from '../../contracts/plugin-pages.ts';
 import { PluginFullPage } from '../views/PluginFullPage.tsx';
diff --git a/apps/desktop/src/renderer/styles.css b/apps/desktop/src/renderer/styles.css
index 6a1fefc4ad605ec5865988d3e25f73f60daa5b25..a985cecdaf4d89cfccdafaf1df8659e745f109c2 100644
--- a/apps/desktop/src/renderer/styles.css
+++ b/apps/desktop/src/renderer/styles.css
@@ -52,8 +52,6 @@
 .difm-icon-button:is([aria-pressed='true'], [aria-expanded='true']) { background: var(--selected-bg); color: var(--fg); }
 .jini-secret:has(> input + .jini-secret-toggle) { display: flex; align-items: stretch; gap: var(--space-2); }
 .jini-secret > input { min-inline-size: 0; flex: 1; }
-/* VaultSecretInput masks a text field instead of using type=password, so browsers never offer to save it. */
-.jini-secret > input[data-masked='true'] { -webkit-text-security: disc; font-family: var(--font-mono); letter-spacing: .08em; }
 .jini-secret > .jini-secret-toggle {
   display: grid; place-items: center; flex: none; inline-size: var(--control-size); min-block-size: var(--control-size);
   border: 1px solid var(--border-strong); border-radius: var(--r-sm); color: var(--fg-2); background: var(--surface); cursor: pointer;
diff --git a/development/quality/error-baseline.json b/development/quality/error-baseline.json
index 2b12d5fc93b91faecea17415d844c0d51becedc1..1d5cc8cb9480148f4e5a67997b5476032bd50a3c 100644
--- a/development/quality/error-baseline.json
+++ b/development/quality/error-baseline.json
@@ -134,11 +134,6 @@
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/CommandPrompts.tsx","key":"fa2c14cd2fb871e87b08:5fa8c711247d70f5c653","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/LinkedText.tsx","key":"shortUrl:1ef528471c8e8d53d958","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/OpenChartButton.tsx","key":"3dfa46cc2979c3cd6744:33de8db6712a6cba9709","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/api-keys/ApiKeysLauncher.tsx","key":"ApiKeysLauncher/JsxExpression:b1f7303dc5ce75f2b496/bridge.open().catch:b1f7303dc5ce75f2b496:d602ed706c472231559a","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/api-keys/ApiKeysLauncher.tsx","key":"useInventory/run/work().then(load).catch:b1f7303dc5ce75f2b496/load().catch:b1f7303dc5ce75f2b496:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/api-keys/ApiKeysLauncher.tsx","key":"useInventory/run/work().then(load).catch:b1f7303dc5ce75f2b496:38d79d74ac46320ce3e3","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/api-keys/ApiKeysLauncher.tsx","key":"useInventory/useCallback:b1f7303dc5ce75f2b496/load().catch:b1f7303dc5ce75f2b496:751431ef4c57965965be","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/api-keys/KeyRow.tsx","key":"CredentialHelp/ParenthesizedExpression:636ed774754e9004d33e/openLink({ url: helpUrl }).catch:b1f7303dc5ce75f2b496:8b071e65f9157d6c9af1","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/use-agent-plugin-exclusions.ts","key":"440cac75a4c6b1f1c1a8:16ea01407e7aed101d8d","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/hooks/use-agent-inventory.ts","key":"useAgentInventory/rescan:ade3b677d682ace8b005","related":[],"value":1},
     {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/hooks/use-agent-picker.ts","key":"useAgentPicker/useCallback:1723f6a80057a6027996/bridge.saveSelection(next).catch:b1f7303dc5ce75f2b496:ea086f5872ebf7fc0156","related":[],"value":1},
diff --git a/development/quality/guard-baseline.json b/development/quality/guard-baseline.json
index cfb7a777c90d3c6deb7b97800f6f8a83849d5587..c308f35268a6ac1227076c97f0a455ed7994c120 100644
--- a/development/quality/guard-baseline.json
+++ b/development/quality/guard-baseline.json
@@ -1254,13 +1254,6 @@
       "related": [],
       "value": 1
     },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/AdminPresentation.tsx",
-      "key": "[\"AdminPresentation\",\"useI18n\",\"9cb7a23f6e7fda679fb9\"]",
-      "related": [],
-      "value": 1
-    },
     {
       "rule": "hooks/not-injected",
       "file": "apps/desktop/src/renderer/components/AppSidebar.tsx",
@@ -1793,118 +1786,6 @@
       "related": [],
       "value": 1
     },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/ApiKeysLauncher.tsx",
-      "key": "[\"ApiKeysDialog\",\"useInventory\",\"7e03c5aedcaf0650468b\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/ApiKeysLauncher.tsx",
-      "key": "[\"ApiKeysDialog\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/ApiKeysLauncher.tsx",
-      "key": "[\"ApiKeysLauncher\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/ApiKeysLauncher.tsx",
-      "key": "[\"CustomKeyForm\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/ApiKeysLauncher.tsx",
-      "key": "[\"KeySectionContent\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "[\"CredentialHelp\",\"usePluginText\",\"93a306fdfce4ea251d05\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "[\"CredentialHelp\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "[\"KeyActions\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "[\"KeyForm\",\"usePluginText\",\"93a306fdfce4ea251d05\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "[\"KeyForm\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "[\"KeyInput\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "[\"KeyRow\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "[\"MaskedKey\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "[\"RemoveKeyConfirmation\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "[\"RowDetails\",\"useFormats\",\"fa0356981c83b2ba316f\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "[\"RowDetails\",\"usePluginText\",\"366e9f27cb00a0263520\"]",
-      "related": [],
-      "value": 1
-    },
     {
       "rule": "hooks/not-injected",
       "file": "apps/desktop/src/renderer/main.tsx",
@@ -3480,48 +3361,6 @@
       "related": [],
       "value": 1
     },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/api-keys/ApiKeysLauncher.tsx",
-      "key": "ApiKeysLauncher/JsxExpression:b1f7303dc5ce75f2b496:bypass:Use the typed command port for this effect (bridge.open).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/api-keys/ApiKeysLauncher.tsx",
-      "key": "CustomKeyForm/submit/run:b1f7303dc5ce75f2b496:bypass:Use the typed command port for this effect (bridge.update).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "KeyRow/JsxExpression:b1f7303dc5ce75f2b496/run:b1f7303dc5ce75f2b496:bypass:Use the typed command port for this effect (bridge.update).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "KeyRow/remove/run:7b1c1e0c1b5b6a464e50:bypass:Use the typed command port for this effect (bridge.update).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "KeyRow/save/run:7b1c1e0c1b5b6a464e50:bypass:Use the typed command port for this effect (bridge.update).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/api-keys/KeyRow.tsx",
-      "key": "KeyRow/test/run:7b1c1e0c1b5b6a464e50:bypass:Use the typed command port for this effect (bridge.test).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
     {
       "rule": "lint/difm/renderer-effects",
       "file": "apps/desktop/src/renderer/components/use-agent-plugin-exclusions.ts",
diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml
index 9c166365186c2e4b6d31958aa0899ce3e445cb09..2bb8edbe1cf2579c0b11bbbd4d8d191417b17280 100644
--- a/pnpm-lock.yaml
+++ b/pnpm-lock.yaml
@@ -857,6 +857,9 @@ importers:
       '@jini-ai/ui':
         specifier: 0.7.8
         version: 0.7.8(@dnd-kit/core@6.3.1(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(@dnd-kit/sortable@10.0.0(@dnd-kit/core@6.3.1(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(react@19.3.1))(@dnd-kit/utilities@3.2.2(react@19.3.1))(@mcp-ui/client@7.1.1(@cfworker/json-schema@4.1.8)(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(@radix-ui/react-slot@1.5.2(@types/react-dom@19.3.0(@types/react@19.3.3))(@types/react@19.3.3)(react-dom@19.3.1(react@19.3.1))(react@19.3.1))(class-variance-authority@0.7.1)(clsx@2.1.1)(parse5@8.0.1)(react-dom@19.3.1(react@19.3.1))(react@19.3.1)(zod@4.6.7)
+      '@jini-ai/ui-kit':
+        specifier: 0.7.8
+        version: 0.7.8(react-dom@19.3.1(react@19.3.1))(react@19.3.1)
       csv-parse:
         specifier: 7.0.3
         version: 7.0.3
```

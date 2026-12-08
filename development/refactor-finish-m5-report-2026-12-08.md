# Wave 1B · M5 Chat, Extensions and agent plugins · 2026-12-08

Base `985687bacac9a6285a5ba5ff2721e40a619450d1` on `codex/refactor`. Landing branch `codex/rf-m5`. No changes to `main` or `codex/refactor`.

- Chat owns the panel, queue and history, chart and data surfaces, credential and skill cards, voice UI and session state. Desktop composition provides checked renderer actions, workspace context, attachment/Library/Vault access, browser speech and media drivers, and meeting controls. The frozen `ChatCharts` and `ChatDataView` callers still reach their original host paths.
- Extensions owns agent settings, external MCP review and credential continuation, action runtime state, skill-review policy, paid media actions and plugin contribution behavior. The app still owns native dialogs, sender checks, SQLite/Trash adapters and command mounting.
- Bundled Codex owns startup decoration and its catalog cache. Fast API owns its executor behind an injected provider/redaction runtime, without changing preset IDs or delegated-run authorization. The existing AINSEP companion supplies status and isolated fixture configuration. The Chrome companion and Computer Use adapters own more of their startup and provider decisions.
- Intentional C1 holdback. Chat references registration, task/file/run-scope edges, native browser and action-mode approval/registry bindings, and the post-write observer stay at their host coordinates. M5 moves leaf policy and capability implementations without moving the existing SCC across package boundaries. Desktop test entrypoints still register the original fixtures through Chat's testing entry.

## Verification and parity

- `pnpm run gates` passed with the serial-lease diff applied locally and `DIFM_GUARD_BASE` set to the commit above. This included desktop main, preload, renderer and emitted web-host builds, feature package conformance and the playbook fixture gate. The normal Vite large-chunk warning remains. Calendar and Embedded Sheet still emit as separate chunks.
- `pnpm run guards:fixtures` passed. No tests, evals, journeys, Vitest, Playwright, app launch or live engine sign-in ran.
- Channel delta **0**, command delta **0**. Route/tool parity stayed at 694 classified entries, 406 visible command/bridge IDs, 132 UI-only IDs and zero classification errors. The transport gate still reported 51 command aliases, 4 lifecycle/continuation channels, 10 preload event lifecycles and 85 legacy invokes. Claude, Codex and Antigravity retain the same first-turn schema counts (21/24, 22/24 and 22/24).
- No changes to either Calendar plugin, preload/web transport, the command registry implementation or frozen canvas paths. Chat dispatch still uses the same start, resume, stop and stream handlers. The coordinator diff injects the moved engine adapters at startup. Approval presentation takes bound host callbacks, retaining the same checked requests, decision order and timeouts. Scoped browser runs, credential continuation, paid media quotes and task plugin publication keep the original registry and authorization.

## Guard counts

The before column is the trusted base allowance. The after column is the exact allowance matched by the passing gate. Unlisted general rules stayed the same.

| Guard | Before | After |
| --- | ---: | ---: |
| General findings | 587 | 489 |
| `boundary/runtime-cycle` | 2 | 2 |
| `boundary/type-cycle` | 48 | 48 |
| `hooks/not-injected` | 282 | 209 |
| `lint/difm/dialog-close` | 1 | 0 |
| `lint/difm/renderer-effects` | 73 | 51 |
| `lint/max-depth` | 4 | 3 |
| `lint/sonarjs/cognitive-complexity` | 13 | 12 |
| R1d error findings | 329 | 281 |
| `errors/catch-reporter-copy` | 71 | 56 |
| `errors/catch-uses-error` | 245 | 212 |
| `errors/specific-copy` | 13 | 13 |
| Storage findings | 114 | 114 |
| `storage/unledgered-schema` | 114 | 114 |

Storage remains at 55 store sites, 114 schema entries, 0 raw transaction openings and 0 raw statements. Existing cycle participation was not counted as paid down by moving it. The inherited Spanish placeholder allowance follows its byte-identical catalog rename without changing shipped text.

## Risks and hand-checks

The Cloud gate proves static compatibility and Linux build output. It does not prove signed ASAR packaging, real engine startup/resume, browser extension pairing, microphone permissions, private credential entry, or timed approvals on the owner's Mac. For the owner demo, check an ordinary and a resumed chat turn, the inline approval after changing pages, an optional browser/CUA provider being absent or disabled, and a Calendar entry from chat. The branch alone is expected to fail clean gates until the coordinator applies the lease patch, including the dependency lock, neutral chart contract and host bindings.

## Changed-path manifest

<details>
<summary>Committed paths, excluding the serial lease</summary>

```text
M	apps/desktop/src/main/action-modes/runtimes.ts
M	apps/desktop/src/main/action-modes/wiring.ts
M	apps/desktop/src/main/ainsep/service.ts
M	apps/desktop/src/main/browser-tab/wiring.ts
M	apps/desktop/src/main/chat-ag-ui-turn.ts
M	apps/desktop/src/main/chat-render-tool.ts
R060	apps/desktop/src/renderer/chat-surfaces.test.ts	apps/desktop/src/main/chat-surfaces.test.ts
A	apps/desktop/src/main/composition/bridges/chat-agent-selection.ts
A	apps/desktop/src/main/composition/bridges/chat-inventory-cache.ts
A	apps/desktop/src/main/composition/bridges/chat-phone-artifacts.ts
A	apps/desktop/src/main/composition/bridges/chat-startup.ts
A	apps/desktop/src/main/composition/bridges/extensions-skill-import.ts
M	apps/desktop/src/main/computer-use/wiring.ts
M	apps/desktop/src/main/desktop-agent-inventory.test.ts
M	apps/desktop/src/main/desktop-agent-runtime.test.ts
M	apps/desktop/src/main/desktop-agent-selection.test.ts
M	apps/desktop/src/main/desktop-agent-selection.ts
M	apps/desktop/src/main/desktop-agent-turn-policy.ts
M	apps/desktop/src/main/desktop-inventory-cache.test.ts
M	apps/desktop/src/main/desktop-inventory-cache.ts
M	apps/desktop/src/main/external-mcp-confirmation.ts
M	apps/desktop/src/main/external-mcp-elicitation.ts
M	apps/desktop/src/main/phone-artifacts.ts
M	apps/desktop/src/main/plugins/action-media.ts
M	apps/desktop/src/main/plugins/actions.ts
M	apps/desktop/src/main/plugins/post-write.ts
M	apps/desktop/src/main/plugins/skill-learning.ts
M	apps/desktop/src/main/plugins/task-contributions.ts
M	apps/desktop/src/main/skills/commands.ts
A	apps/desktop/src/main/testing/inventory.ts
M	apps/desktop/src/renderer/audio/ChatAudio.tsx
M	apps/desktop/src/renderer/audio/VoiceSettings.tsx
M	apps/desktop/src/renderer/audio/use-audio-settings.ts
M	apps/desktop/src/renderer/audio/use-push-to-talk.ts
M	apps/desktop/src/renderer/audio/use-spoken-reply.ts
M	apps/desktop/src/renderer/components/ChatApproval.tsx
M	apps/desktop/src/renderer/components/ChatCharts.tsx
M	apps/desktop/src/renderer/components/ChatDataView.tsx
M	apps/desktop/src/renderer/components/ChatHistorySearch.tsx
M	apps/desktop/src/renderer/components/ChatPanel.tsx
M	apps/desktop/src/renderer/components/ChatPieChart.tsx
M	apps/desktop/src/renderer/components/ChatProgress.tsx
M	apps/desktop/src/renderer/components/ChatQueue.tsx
M	apps/desktop/src/renderer/components/ChatReferencePicker.tsx
M	apps/desktop/src/renderer/components/ChatSecretCard.tsx
M	apps/desktop/src/renderer/components/ChatSkillFeedback.tsx
M	apps/desktop/src/renderer/components/ChatSurfaces.tsx
M	apps/desktop/src/renderer/components/DockPastChats.tsx
M	apps/desktop/src/renderer/components/LinkedText.tsx
M	apps/desktop/src/renderer/components/PastChats.tsx
M	apps/desktop/src/renderer/components/use-agent-plugin-exclusions.ts
A	apps/desktop/src/renderer/composition/chat-approval.tsx
A	apps/desktop/src/renderer/composition/chat-audio.tsx
A	apps/desktop/src/renderer/composition/chat-charts.tsx
A	apps/desktop/src/renderer/composition/chat-data-view.tsx
A	apps/desktop/src/renderer/composition/chat-history.tsx
A	apps/desktop/src/renderer/composition/chat-historysearch.tsx
A	apps/desktop/src/renderer/composition/chat-panel.tsx
A	apps/desktop/src/renderer/composition/chat-progress.tsx
A	apps/desktop/src/renderer/composition/chat-queue.tsx
A	apps/desktop/src/renderer/composition/chat-references.tsx
A	apps/desktop/src/renderer/composition/chat-skill-feedback.tsx
A	apps/desktop/src/renderer/composition/chat-surfaces.tsx
M	apps/desktop/src/renderer/composition/chat.tsx
M	apps/desktop/src/renderer/composition/extensions.tsx
M	apps/desktop/src/renderer/hooks/use-agent-inventory.ts
M	apps/desktop/src/renderer/hooks/use-agent-picker.ts
M	apps/desktop/src/renderer/hooks/use-attachment-access.ts
M	apps/desktop/src/renderer/hooks/use-session-chats.ts
M	apps/desktop/src/renderer/pages/AgentSettings.tsx
M	features/chat/package.json
M	features/chat/src/adapters/chat-ag-ui-turn.ts
A	features/chat/src/adapters/chat-render-tool.ts
M	features/chat/src/adapters/index.ts
R100	apps/desktop/src/renderer/audio/audio-i18n.ts	features/chat/src/core/audio-i18n.ts
A	features/chat/src/core/engine-policy.ts
M	features/chat/src/core/index.ts
R100	apps/desktop/src/renderer/components/published-chat-i18n.ts	features/chat/src/core/published-chat-i18n.ts
A	features/chat/src/react/ChatCharts.tsx
A	features/chat/src/react/ChatDataView.tsx
A	features/chat/src/react/ChatPanel.tsx
A	features/chat/src/react/ChatPieChart.tsx
A	features/chat/src/react/ChatQueue.tsx
A	features/chat/src/react/ChatReferencePicker.tsx
A	features/chat/src/react/ChatSecretCard.tsx
A	features/chat/src/react/ChatSkillFeedback.tsx
A	features/chat/src/react/ChatSurfaces.tsx
A	features/chat/src/react/DockPastChats.tsx
A	features/chat/src/react/LinkedText.tsx
A	features/chat/src/react/PastChats.tsx
A	features/chat/src/react/audio/ChatAudio.tsx
A	features/chat/src/react/audio/VoiceSettings.tsx
R100	apps/desktop/src/renderer/audio/audio.css	features/chat/src/react/audio/audio.css
A	features/chat/src/react/audio/use-audio-settings.ts
A	features/chat/src/react/audio/use-push-to-talk.ts
A	features/chat/src/react/audio/use-spoken-reply.ts
A	features/chat/src/react/audio/voice-ports.ts
R100	apps/desktop/src/renderer/components/charts.css	features/chat/src/react/charts.css
A	features/chat/src/react/chat-actions.ts
R094	apps/desktop/src/renderer/components/chat-agent-picker.css	features/chat/src/react/chat-agent-picker.css
R100	apps/desktop/src/renderer/components/chat-data-view.css	features/chat/src/react/chat-data-view.css
A	features/chat/src/react/failures.ts
M	features/chat/src/react/index.ts
A	features/chat/src/react/use-agent-inventory.ts
A	features/chat/src/react/use-agent-picker.ts
A	features/chat/src/react/use-agent-plugin-exclusions.ts
A	features/chat/src/react/use-attachment-access.ts
A	features/chat/src/react/use-session-chats.ts
A	features/chat/src/testing/agent-inventory-fixture.ts
A	features/chat/src/testing/agent-runtime-fixture.ts
A	features/chat/src/testing/chat-surfaces-fixture.ts
A	features/chat/src/testing/desktop-agent-selection-fixture.ts
A	features/chat/src/testing/desktop-inventory-cache-fixture.ts
M	features/chat/src/testing/index.ts
A	features/extensions/src/adapters/action-modes/runtime-state.ts
A	features/extensions/src/adapters/action-modes/runtimes.ts
A	features/extensions/src/adapters/external-mcp-confirmation.ts
A	features/extensions/src/adapters/external-mcp-elicitation.ts
M	features/extensions/src/adapters/failures.ts
D	features/extensions/src/adapters/fast-api-executor.ts
M	features/extensions/src/adapters/index.ts
A	features/extensions/src/adapters/plugins/action-media.ts
A	features/extensions/src/adapters/plugins/actions.ts
A	features/extensions/src/adapters/plugins/post-write-content.ts
A	features/extensions/src/adapters/plugins/skill-learning.ts
A	features/extensions/src/adapters/plugins/task-contributions.ts
A	features/extensions/src/react/AgentSettings.tsx
M	features/extensions/src/react/failures.ts
M	features/extensions/src/react/index.ts
M	plugins/agent/ainsep/companion.mts
R095	apps/desktop/src/main/ainsep/run.ts	plugins/agent/ainsep/fixture-run.mts
M	plugins/agent/browser-tab/bridge.mjs
R075	apps/desktop/src/features/codex-startup/main/catalog-cache.ts	plugins/agent/codex/catalog-cache.mts
R097	apps/desktop/src/features/codex-startup/main/executor.ts	plugins/agent/codex/executor.mts
R100	apps/desktop/src/features/codex-startup/contracts/index.ts	plugins/agent/codex/startup-contracts.mts
R076	apps/desktop/src/features/codex-startup/main/index.ts	plugins/agent/codex/startup.mts
R071	apps/desktop/src/features/codex-startup/main/timings.ts	plugins/agent/codex/timings.mts
M	plugins/agent/computer-use/providers.mjs
A	plugins/agent/fast-api/executor.mts
A	development/refactor-finish-m5-report-2026-12-08.md
```

</details>

## Serial-lease changes for the coordinator

None of these paths are part of the source commit. This is the exact patch verified together with the M5 source. The common renderer binding and dictionaries, shared chart contract/barrel, desktop engine loader callsites, loader inventory, lockfile and shrinking guard ledgers stay under the serial lease. Composition root/manifest/slots, build configuration and parity inventories do not need changes.

The patch uses zero context. Apply the fenced diff against this base plus M5 with `git apply --unidiff-zero`, or merge the hunks by identity when landing after another wave job.

<details>
<summary>Exact serial-lease diff</summary>

```diff
diff --git a/apps/desktop/src/contracts/chat-chart.ts b/apps/desktop/src/contracts/chat-chart.ts
index c85bf9fc985fbaa230b5f63f240327da3b1a08ca..6347405c9039ac897107780919b375a337f9d054 100644
--- a/apps/desktop/src/contracts/chat-chart.ts
+++ b/apps/desktop/src/contracts/chat-chart.ts
@@ -1,21 +1 @@
-import { z } from 'zod/v3';
-
-export const renderUiToolId = 'assistant_render_ui';
-export const pieChartComponentId = 'recharts.pie-chart';
-
-const sliceSchema = z.object({
-  name: z.string().trim().min(1).max(80),
-  value: z.number().finite().nonnegative(),
-}).strict();
-
-export const pieChartProps = z.object({
-  title: z.string().trim().min(1).max(120).optional(),
-  data: z.array(sliceSchema).min(1).max(24).refine((data) => {
-    const total = data.reduce((sum, { value }) => sum + value, 0);
-    return total > 0 && Number.isFinite(total);
-  }, 'Slice values must add up to a finite, positive total.'),
-}).strict();
-
-export const pieChartSurface = z.object({
-  components: z.tuple([pieChartProps.extend({ id: z.literal('root'), component: z.literal(pieChartComponentId) })]),
-}).strict();
+export { renderUiToolId, pieChartComponentId, pieChartProps, pieChartSurface } from '@difm/contracts';
diff --git a/apps/desktop/src/main/desktop-chat-main.ts b/apps/desktop/src/main/desktop-chat-main.ts
index e557470f4a84ded59d2ff8099ff66fc27485470a..351b5f43c44ec497dbdfc442fba47484dd3d4d92 100644
--- a/apps/desktop/src/main/desktop-chat-main.ts
+++ b/apps/desktop/src/main/desktop-chat-main.ts
@@ -9 +9 @@ import { fastApiId } from '../contracts/fast-api.ts';
-import { bindFastApiExecutor } from './fast-api-executor.ts';
+import { loadFastApiExecutor } from './fast-api-executor.ts';
@@ -45 +45 @@ import type { BrowserCompanion } from './browser-tab/wiring.ts';
-import { bindCodexStartup } from '../features/codex-startup/main/index.ts';
+import { bindEngineStartup, type ChatStartup } from './composition/bridges/chat-startup.ts';
@@ -51,2 +50,0 @@ type ChatDiagnostics = { reporter: ErrorReporter; dispatch: OperationDispatcher
-type CodexStartup = ReturnType<typeof bindCodexStartup>;
-
@@ -142 +140 @@ function bindDesktopTools(ports: ToolPorts & { audit: CommandActivity; ainsep: A
-function startHost({ registry, bindCommands, runtime, workDir, appVersion, diagnostics, conversations, eventLog, packages, tasks, isPdfShared, memory, activity, fastApi, skills, browser, postWrite, autoPlugins, featureGuidance, startup, ainsep, observeEvalEvent, evalBrowser }: {
+function startHost({ registry, bindCommands, runtime, workDir, appVersion, diagnostics, conversations, eventLog, packages, tasks, isPdfShared, memory, activity, fastApi, skills, browser, postWrite, autoPlugins, featureGuidance, startup, ainsep, bindFastApiExecutor, observeEvalEvent, evalBrowser }: {
@@ -145 +143 @@ function startHost({ registry, bindCommands, runtime, workDir, appVersion, diagn
-  autoPlugins?: DesktopAutoPlugins; featureGuidance?: FeatureGuidance; observeEvalEvent?: ObserveEvalEvent; startup: CodexStartup; ainsep: Ainsep; evalBrowser?: EvalBrowser;
+  autoPlugins?: DesktopAutoPlugins; featureGuidance?: FeatureGuidance; observeEvalEvent?: ObserveEvalEvent; startup: ChatStartup; ainsep: Ainsep; bindFastApiExecutor?: Awaited<ReturnType<typeof loadFastApiExecutor>>; evalBrowser?: EvalBrowser;
@@ -181 +179 @@ function startHost({ registry, bindCommands, runtime, workDir, appVersion, diagn
-    openFast: fastApi && (({ lifecycle, bridge }) => bindFastApiExecutor({ keys: fastApi, lifecycle, bridge, catalog: fastTools, report: ({ operation, error }) => { diagnostics.reporter.record({ operation, step: operation, error }); } })),
+    openFast: fastApi && bindFastApiExecutor && (({ lifecycle, bridge }) => bindFastApiExecutor({ keys: fastApi, lifecycle, bridge, catalog: fastTools, report: ({ operation, error }) => { diagnostics.reporter.record({ operation, step: operation, error }); } })),
@@ -199,2 +196,0 @@ export async function createDesktopChat({ registry, bindCommands, userData, appV
-  const startup = bindCodexStartup({ now: () => performance.now(),
-    write: runtime.hostEnv['DIFM_CODEX_STARTUP_TIMING'] === '1' ? (line) => console.info(line) : undefined });
@@ -201,0 +198,2 @@ export async function createDesktopChat({ registry, bindCommands, userData, appV
+    const startup = await bindEngineStartup({ bundledDir: packages.bundledDir,
+      write: runtime.hostEnv['DIFM_CODEX_STARTUP_TIMING'] === '1' ? (line) => console.info(line) : undefined });
@@ -203,2 +201,3 @@ export async function createDesktopChat({ registry, bindCommands, userData, appV
-    const ainsep = bindAinsep({ packages, registry, appVersion, disabled: Boolean(evalBrowser && !evalBrowser.ainsep), evalRoot: evalBrowser?.ainsep?.root });
-    const { host, scopeOf, finishRun, bufferedText, rawReplyText } = await startHost({ registry, bindCommands, runtime, workDir, appVersion, diagnostics, conversations, eventLog: await eventLog, packages, tasks, isPdfShared, memory, activity, fastApi, skills, browser, postWrite, autoPlugins, featureGuidance, startup, ainsep, observeEvalEvent, evalBrowser });
+    const ainsep = await bindAinsep({ packages, registry, appVersion, disabled: Boolean(evalBrowser && !evalBrowser.ainsep), evalRoot: evalBrowser?.ainsep?.root });
+    const bindFastApiExecutor = fastApi && await loadFastApiExecutor(packages.bundledDir);
+    const { host, scopeOf, finishRun, bufferedText, rawReplyText } = await startHost({ registry, bindCommands, runtime, workDir, appVersion, diagnostics, conversations, eventLog: await eventLog, packages, tasks, isPdfShared, memory, activity, fastApi, skills, browser, postWrite, autoPlugins, featureGuidance, startup, ainsep, bindFastApiExecutor, observeEvalEvent, evalBrowser });
diff --git a/apps/desktop/src/main/fast-api-executor.ts b/apps/desktop/src/main/fast-api-executor.ts
index 2ba0aaef9083e160c1536a6b867b8215532c70eb..496819b51d40b4fecb8776ceb2208f100d6693ff 100644
--- a/apps/desktop/src/main/fast-api-executor.ts
+++ b/apps/desktop/src/main/fast-api-executor.ts
@@ -1 +1,24 @@
-export { bindFastApiExecutor } from './composition/bridges/extensions-adapters.ts';
+import { join } from 'node:path';
+import { pathToFileURL } from 'node:url';
+import { fastApiLabel, redactSecrets, rememberSecret, type VaultDiagnostics, type VaultFastApiUse } from '@difm/contracts';
+import { providerTurnAdapters, runProviderToolTurn, type ProviderToolDescriptor } from '@jini-ai/agent-runtime/providers/tool-turn';
+import type { createAgentExecutor } from '@jini-ai/daemon';
+import { z } from 'zod';
+
+type Factory = typeof createAgentExecutor;
+type BindExecutor = (ports: {
+  keys: VaultFastApiUse;
+  lifecycle: Parameters<Factory>[0]['lifecycle'];
+  bridge: NonNullable<NonNullable<Parameters<Factory>[1]>['mcpJsonInjection']>;
+  catalog: (input: { runId: string }) => readonly ProviderToolDescriptor[];
+  report?: VaultDiagnostics;
+}) => ReturnType<Factory>['run'];
+const runtime = { z, fastApiLabel, providerTurnAdapters, runProviderToolTurn, redactSecrets, rememberSecret };
+
+export async function loadFastApiExecutor(bundledDir: string) {
+  const root = join(bundledDir, 'fast-api');
+  const { bindFastApiRuntime } = await import(pathToFileURL(join(root, 'executor.mjs')).href) as {
+    bindFastApiRuntime: (input: typeof runtime) => BindExecutor;
+  };
+  return bindFastApiRuntime(runtime);
+}
diff --git a/apps/desktop/src/renderer/bridge.ts b/apps/desktop/src/renderer/bridge.ts
index 12ac2092f261f67e6bddc741e0a81bef8a182c89..f282f8b16905369e573d49e02e095151a569affc 100644
--- a/apps/desktop/src/renderer/bridge.ts
+++ b/apps/desktop/src/renderer/bridge.ts
@@ -223,0 +224,37 @@ export function bindMeetingActions(port?: RecordingWire) {
+
+/** The preload and browser aliases already delegate to the same scoped chat commands. */
+export function bindChatSelection(chat: DifmBridge['chat']): import('@difm/chat/react').SelectionActions {
+  return { read: chat.readSelection, save: chat.saveSelection, onChanged: chat.onSelectionChanged };
+}
+
+export function bindSessionHistory(history: NonNullable<DifmBridge['chat']['history']>): import('@difm/chat/react').SessionHistory {
+  return { list: history.list, load: history.load, onChanged: history.onChanged,
+    start: history.create, changeTitle: history.rename, moveToTrash: history.remove };
+}
+
+export function bindVoicePreferences(audio: NonNullable<DifmBridge['audio']>) {
+  return audio.save;
+}
+
+export const bindChatPluginExclusion = (chat?: DifmBridge['chat']) => chat?.excludeAgentPlugins;
+
+export function openChatPublicLink(url: string) {
+  const open = readBridge({ win: window })?.chat.openPublicLink;
+  if (!open) return Promise.reject(new Error('Could not open this link.'));
+  return open({ url });
+}
+
+export const bindApprovalDecision = (approvals: DifmBridge['chat']['approvals']) => approvals?.recordDecision;
+
+export function bindSecretCardActions() {
+  const bridge = readBridge({ win: window });
+  return { answer: bridge?.secrets?.answer, openKeys: bridge?.apiKeys?.open };
+}
+
+export function bindChatAttachmentActions(files: import('@difm/contracts').ChatFilesBridge) {
+  return { submitFiles: files.upload, resolve: files.resolve };
+}
+
+export function bindAudioTranscription(bridge: import('@difm/contracts/audio').AudioBridge, provider: string) {
+  return (audio: import('@difm/contracts/audio').AudioData) => bridge.transcribe({ provider, audio });
+}
diff --git a/apps/desktop/src/renderer/i18n/dictionaries.ts b/apps/desktop/src/renderer/i18n/dictionaries.ts
index a83fe0d4d1636ab504038fc934df4dd208321a0f..3d96c6f554c29e13a94ab6e5a522fd1f26e08fe2 100644
--- a/apps/desktop/src/renderer/i18n/dictionaries.ts
+++ b/apps/desktop/src/renderer/i18n/dictionaries.ts
@@ -14 +14 @@ import { activityEs } from '../pages/activity-i18n.ts';
-import { audioEs } from '../audio/audio-i18n.ts';
+import { audioEs } from '@difm/chat';
@@ -20 +20 @@ import { apiKeysEs } from '../components/api-keys/api-keys-i18n.ts';
-import { publishedChatEs } from '../components/published-chat-i18n.ts';
+import { publishedChatEs } from '@difm/chat';
diff --git a/development/quality/error-baseline.json b/development/quality/error-baseline.json
index 2b12d5fc93b91faecea17415d844c0d51becedc1..3bb4d6569c3532288e238947da06f11527dbd513 100644
--- a/development/quality/error-baseline.json
+++ b/development/quality/error-baseline.json
@@ -13 +12,0 @@
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/main/browser-tab/wiring.ts","key":"startBrowserCompanion:cd74e0218091a7607dd4","related":[],"value":1},
@@ -20 +18,0 @@
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/main/plugins/action-media.ts","key":"generateMedia/saveOutput({ access, directory, result, signal }).catch:b1f7303dc5ce75f2b496:fdfac4818e6406bc00b7","related":[],"value":1},
@@ -22 +19,0 @@
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/main/plugins/skill-learning.ts","key":"reviewTurn:47a2304d7afa058e1e85","related":[],"value":1},
@@ -24,2 +20,0 @@
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/renderer/audio/VoiceSettings.tsx","key":"PrepareBrowser/install:55c758c1a7ae93dd5490","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/renderer/audio/VoiceSettings.tsx","key":"useVoiceForm/save:3acc762c44d46364d215","related":[],"value":1},
@@ -28,10 +22,0 @@
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/renderer/audio/use-spoken-reply.ts","key":"a26abb8f7c712740f142:497824d8085eac341734","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/renderer/components/ChatDataView.tsx","key":"DataForm/copy:7fad526ea989137660e8","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/renderer/components/ChatQueue.tsx","key":"useProtectedSend/ReturnStatement:5643f76e9d7f47392bc6:74d3edc95ccab4a5f3a5","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/renderer/components/ChatSecretCard.tsx","key":"ChatSecretForm/send/bridge.answer({ id, ...input }).then(() => onAnswered?.()).catch:b1f7303dc5ce75f2b496:8f35998b2d30854604e1","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/renderer/components/ChatSkillFeedback.tsx","key":"useMark/mark/bridge.request({ action: 'mark', runId, replyId, conversationId })\n      .catch:a0ed52b0f622733990a1:b541c3ecd0c8d7c346ce","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/renderer/hooks/use-agent-inventory.ts","key":"useAgentInventory/rescan/setInventory:759e1a09fc10ec2a0a2d:6938e06396226319bee1","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/renderer/hooks/use-session-chats.ts","key":"a7d9df2149eb15858966:25a6da3e50e9054bfb8a","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/renderer/hooks/use-session-chats.ts","key":"useChatActions/change:e3ccd811337a267dfbde","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/renderer/hooks/use-session-chats.ts","key":"useChatActions/rename:b97028221314e0f3b67d","related":[],"value":1},
-    {"rule":"errors/catch-reporter-copy","file":"apps/desktop/src/renderer/hooks/use-session-chats.ts","key":"useInitialChats/useEffect:b1f7303dc5ce75f2b496/loadInitial({ store: history })\n      .catch:b1f7303dc5ce75f2b496:49c3512851a6ba0aefee","related":[],"value":1},
@@ -78,3 +62,0 @@
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/codex-startup/main/catalog-cache.ts","key":"cc51f8e744b6bce35b9a:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/codex-startup/main/catalog-cache.ts","key":"readCatalog:3c0813c190d852cf58b6","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/features/codex-startup/main/timings.ts","key":"CodexStartupTimings/mark:732dd713cb3b12ca6ca9","related":[],"value":1},
@@ -94 +75,0 @@
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/ainsep/service.ts","key":"bindAinsep/status/liveBrowsers(connect, launch, signal).catch:b1f7303dc5ce75f2b496:e360190997659002045e","related":[],"value":1},
@@ -103,8 +83,0 @@
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/plugins/action-media.ts","key":"e576b8ea12743c9b3d4e:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/plugins/action-media.ts","key":"followProgress/readFile(path.join(directory, 'progress.txt'), 'utf8').catch:b1f7303dc5ce75f2b496:f8b72ee319a9facb034e","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/plugins/action-media.ts","key":"generateMedia/followProgress(directory, AbortSignal.any([signal, end.signal]), publish).catch:b1f7303dc5ce75f2b496:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/plugins/action-media.ts","key":"generateMedia/rm(directory, { recursive: true, force: true }).catch:b1f7303dc5ce75f2b496:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/plugins/action-media.ts","key":"generateMedia/saveOutput({ access, directory, result, signal }).catch:b1f7303dc5ce75f2b496:e8d5c5ede7f230dd4355","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/plugins/action-media.ts","key":"generateMedia/show(items).catch:b1f7303dc5ce75f2b496:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/plugins/actions.ts","key":"pluginAction/available:b81f367d235d2aaaf5bc","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/plugins/actions.ts","key":"prepareAction/apply/credentials.secrets.resolve({ id: keyId }).catch:b1f7303dc5ce75f2b496:1193b7f146e455598bb4","related":[],"value":1},
@@ -116,2 +88,0 @@
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/plugins/skill-learning.ts","key":"bindSkillLearning/mark/generate({ runId, exchange, agentId: reply.agentId }).catch:b1f7303dc5ce75f2b496:caccd5fcf735e7cba8a2","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/main/plugins/skill-learning.ts","key":"reviewTurn/host.lifecycle.cancel({ runId, reason: 'Skill review stopped.' }).catch:b1f7303dc5ce75f2b496:5fa8c711247d70f5c653","related":[],"value":1},
@@ -123 +93,0 @@
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/audio/VoiceSettings.tsx","key":"82b3cd7c7167bd57322b:a192f8ead5a8a7d107eb","related":[],"value":1},
@@ -125 +94,0 @@
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/audio/use-push-to-talk.ts","key":"useCapture/stop:5a6d087a4c49e8024ce2","related":[],"value":1},
@@ -127,6 +95,0 @@
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/ChatDataView.tsx","key":"DataForm/copy:1c72f3aad6e19cb8dae1","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/ChatDataView.tsx","key":"ExternalLink/open/bridge.openPublicLink({ url }).catch:b1f7303dc5ce75f2b496:33de8db6712a6cba9709","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/ChatDataView.tsx","key":"d3d861f30afa7e7a6dac:5fa8c711247d70f5c653","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/ChatQueue.tsx","key":"useProtectedSend/ReturnStatement:5643f76e9d7f47392bc6:8d5a92d1438d2c82a3cb","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/ChatSecretCard.tsx","key":"ChatSecretForm/send/bridge.answer({ id, ...input }).then(() => onAnswered?.()).catch:b1f7303dc5ce75f2b496:c05e13e792bc6a5e97ee","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/ChatSecretCard.tsx","key":"CredentialLinks/JsxExpression:b1f7303dc5ce75f2b496/keys.open().catch:b1f7303dc5ce75f2b496:5fa8c711247d70f5c653","related":[],"value":1},
@@ -135 +97,0 @@
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/LinkedText.tsx","key":"shortUrl:1ef528471c8e8d53d958","related":[],"value":1},
@@ -142,3 +103,0 @@
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/components/use-agent-plugin-exclusions.ts","key":"440cac75a4c6b1f1c1a8:16ea01407e7aed101d8d","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/hooks/use-agent-inventory.ts","key":"useAgentInventory/rescan:ade3b677d682ace8b005","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/hooks/use-agent-picker.ts","key":"useAgentPicker/useCallback:1723f6a80057a6027996/bridge.saveSelection(next).catch:b1f7303dc5ce75f2b496:ea086f5872ebf7fc0156","related":[],"value":1},
@@ -148,4 +106,0 @@
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/hooks/use-session-chats.ts","key":"a7d9df2149eb15858966:8e31a75cc24b625d5851","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/hooks/use-session-chats.ts","key":"useChatActions/change:5dccd992b5e05f4ff5ee","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/hooks/use-session-chats.ts","key":"useChatActions/rename:0c2612d6dd202bdff509","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/hooks/use-session-chats.ts","key":"useInitialChats/useEffect:b1f7303dc5ce75f2b496/loadInitial({ store: history })\n      .catch:b1f7303dc5ce75f2b496:3850a9cf2e11db0f897a","related":[],"value":1},
@@ -155,3 +109,0 @@
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/pages/AgentSettings.tsx","key":"159ff113a4b41a9a3c3b:9b5a7e5d2508c5119cab","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/pages/AgentSettings.tsx","key":"ApiEngineSettings/openKeys/invoke(openKeysToolId, {}).catch:b1f7303dc5ce75f2b496:8b071e65f9157d6c9af1","related":[],"value":1},
-    {"rule":"errors/catch-uses-error","file":"apps/desktop/src/renderer/pages/AgentSettings.tsx","key":"useGeminiTools/setup:96f7c15ca2ff29a0344c","related":[],"value":1},
diff --git a/development/quality/guard-baseline.json b/development/quality/guard-baseline.json
index cfb7a777c90d3c6deb7b97800f6f8a83849d5587..71f0f72e05ed9dcda50586fe3d6a10bf9215f997 100644
--- a/development/quality/guard-baseline.json
+++ b/development/quality/guard-baseline.json
@@ -1173,84 +1172,0 @@
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/audio/ChatAudio.tsx",
-      "key": "[\"Microphone\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/audio/ChatAudio.tsx",
-      "key": "[\"ReplyControls\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/audio/ChatAudio.tsx",
-      "key": "[\"VoiceStatus\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/audio/VoiceSettings.tsx",
-      "key": "[\"PrepareBrowser\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/audio/VoiceSettings.tsx",
-      "key": "[\"ProviderPicker\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/audio/VoiceSettings.tsx",
-      "key": "[\"ReplyFields\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/audio/VoiceSettings.tsx",
-      "key": "[\"ReplyFields\",\"useVoices\",\"e3bb3ff37588085835e2\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/audio/VoiceSettings.tsx",
-      "key": "[\"VaultFields\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/audio/VoiceSettings.tsx",
-      "key": "[\"VaultFields\",\"useVault\",\"ddb7daf35af2437a2de8\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/audio/VoiceSettings.tsx",
-      "key": "[\"VoiceForm\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/audio/VoiceSettings.tsx",
-      "key": "[\"VoiceForm\",\"useVoiceForm\",\"33a168d8ef34dabe6701\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/audio/VoiceSettings.tsx",
-      "key": "[\"VoiceSettings\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
@@ -1376,301 +1291,0 @@
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatCharts.tsx",
-      "key": "[\"CartesianPlot\",\"useFormats\",\"fa0356981c83b2ba316f\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatCharts.tsx",
-      "key": "[\"CircularPlot\",\"useFormats\",\"fa0356981c83b2ba316f\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatCharts.tsx",
-      "key": "[\"NumericChart\",\"useChartWidth\",\"07e1f13569cca22c6553\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatCharts.tsx",
-      "key": "[\"NumericChart\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatDataView.tsx",
-      "key": "[\"ChatDataView\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatDataView.tsx",
-      "key": "[\"DataForm\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatDataView.tsx",
-      "key": "[\"ExternalLink\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatDataView.tsx",
-      "key": "[\"LibraryImage\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantChat\",\"useAgentPicker\",\"e305c8c3bfa55eb81354\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantChat\",\"useAgentPluginExclusions\",\"e3bfb5fcede3a8d6048d\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantChat\",\"useHistoryView\",\"6cd2d581addecb56cc48\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantChat\",\"useI18n\",\"9cb7a23f6e7fda679fb9\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantChat\",\"useLinkedChat\",\"74206b3529cf03d4a292\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantChat\",\"useSampleChat\",\"66a4b065d4c236845238\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantChat\",\"useSessionChats\",\"af6f0b4a6aede19f37fc\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantContextBadge\",\"useAssistantObject\",\"eea545f2a0f916f4968d\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantContextBadge\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantPane\",\"useAssistantEngines\",\"37ccab1786379d1d3bea\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantPane\",\"useAttachmentAccess\",\"0e99310107424878d2d2\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantPane\",\"useChatAudio\",\"6245ec45b21137a42e9f\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantPane\",\"useChatDiscovery\",\"915ce724c1c8701917fd\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantPane\",\"useComposeRequests\",\"9beeba0ade490b190970\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"AssistantPane\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"ChatNotices\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "[\"ChatPanel\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatQueue.tsx",
-      "key": "[\"ChatLengthNote\",\"useI18n\",\"9cb7a23f6e7fda679fb9\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatQueue.tsx",
-      "key": "[\"ChatQueueBoundary\",\"useQueueControls\",\"68f024184d9022420292\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatQueue.tsx",
-      "key": "[\"ChatQueueFooter\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatQueue.tsx",
-      "key": "[\"ChatRetry\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatReferencePicker.tsx",
-      "key": "[\"ChatReferencePicker\",\"useReferenceDraft\",\"369106ecba951910a9dc\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatReferencePicker.tsx",
-      "key": "[\"ChatReferencePicker\",\"useReferenceResults\",\"1fe8b5332787704f67da\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatReferencePicker.tsx",
-      "key": "[\"ChatReferencePicker\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatReferencePicker.tsx",
-      "key": "[\"ReferenceChoices\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatSecretCard.tsx",
-      "key": "[\"ChatSecretCard\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatSecretCard.tsx",
-      "key": "[\"ChatSecretForm\",\"useFieldBox\",\"cf4342630cbaac375adb\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatSecretCard.tsx",
-      "key": "[\"ChatSecretForm\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatSecretCard.tsx",
-      "key": "[\"CredentialLinks\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatSkillFeedback.tsx",
-      "key": "[\"MarkButton\",\"useMark\",\"1c129351c9b29f3f9c5e\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatSkillFeedback.tsx",
-      "key": "[\"MarkButton\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatSurfaces.tsx",
-      "key": "[\"DesktopChatSurfaces\",\"useI18n\",\"9cb7a23f6e7fda679fb9\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatSurfaces.tsx",
-      "key": "[\"McpCard\",\"useApprovalCardFocus\",\"63edeca2bb71e0bbfe88\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatSurfaces.tsx",
-      "key": "[\"McpCard\",\"useSandboxProxyUrl\",\"28fd928a9f76efd9fdf3\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/ChatSurfaces.tsx",
-      "key": "[\"McpCard\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
@@ -1705,14 +1319,0 @@
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/DockPastChats.tsx",
-      "key": "[\"DockPastChats\",\"useDismiss\",\"0f2e577d01cce2c2fc34\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/DockPastChats.tsx",
-      "key": "[\"DockPastChats\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
@@ -1740,42 +1340,0 @@
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/PastChats.tsx",
-      "key": "[\"ChatList\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/PastChats.tsx",
-      "key": "[\"ChatRow\",\"useI18n\",\"9cb7a23f6e7fda679fb9\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/PastChats.tsx",
-      "key": "[\"MessageMatches\",\"useSearch\",\"3b4f61169cab359c8963\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/PastChats.tsx",
-      "key": "[\"MessageMatches\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/PastChats.tsx",
-      "key": "[\"PastChats\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/components/PastChats.tsx",
-      "key": "[\"RenameChat\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
@@ -1915,70 +1473,0 @@
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/AgentSettings.tsx",
-      "key": "[\"AgentSettings\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/AgentSettings.tsx",
-      "key": "[\"AntigravityCard\",\"useGeminiTools\",\"362aa559f9e1da10e3e3\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/AgentSettings.tsx",
-      "key": "[\"ApiEngineSettings\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/AgentSettings.tsx",
-      "key": "[\"CliAction\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/AgentSettings.tsx",
-      "key": "[\"CliCard\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/AgentSettings.tsx",
-      "key": "[\"CliHelp\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/AgentSettings.tsx",
-      "key": "[\"CliInventory\",\"useAgentPicker\",\"e305c8c3bfa55eb81354\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/AgentSettings.tsx",
-      "key": "[\"CliInventory\",\"useCliStatus\",\"947a72fc1997ff594343\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/AgentSettings.tsx",
-      "key": "[\"CliInventory\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "hooks/not-injected",
-      "file": "apps/desktop/src/renderer/pages/AgentSettings.tsx",
-      "key": "[\"GeminiStatus\",\"useT\",\"8194346b15aa4dd78726\"]",
-      "related": [],
-      "value": 1
-    },
@@ -2673,2 +2162,2 @@
-      "file": "apps/desktop/src/renderer/components/published-chat-i18n.ts",
-      "key": "[\"es\",\"Running {name}…\",[\"name\"],[]]",
+      "file": "apps/desktop/src/renderer/i18n/dictionaries.ts",
+      "key": "[\"en\",\"Running {name}…\",[\"name\"],[]]",
@@ -2680,2 +2169,2 @@
-      "file": "apps/desktop/src/renderer/i18n/dictionaries.ts",
-      "key": "[\"en\",\"Running {name}…\",[\"name\"],[]]",
+      "file": "features/chat/src/core/published-chat-i18n.ts",
+      "key": "[\"es\",\"Running {name}…\",[\"name\"],[]]",
@@ -3315,7 +2803,0 @@
-    {
-      "rule": "lint/difm/dialog-close",
-      "file": "apps/desktop/src/renderer/components/DockPastChats.tsx",
-      "key": "DockPastChats:control:Render a visible close control wired to the dialog dismissal.:defc40a45fa42c059126",
-      "related": [],
-      "value": 1
-    },
@@ -3392,7 +2873,0 @@
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/audio/VoiceSettings.tsx",
-      "key": "useVoiceForm/save:bypass:Use the typed command port for this effect (bridge.save).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
@@ -3406,63 +2880,0 @@
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/audio/use-push-to-talk.ts",
-      "key": "startCapture/transcribe:bypass:Use the typed command port for this effect (bridge.transcribe).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/ChatDataView.tsx",
-      "key": "ExternalLink/open:bypass:Use the typed command port for this effect (bridge.openPublicLink).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/ChatDataView.tsx",
-      "key": "ExternalLink/open:bypass:Use the typed command port for this effect (bridge.openPublicLink).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "AssistantChat:bypass:Use the typed command port for this effect (bridge.redact).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/ChatPanel.tsx",
-      "key": "AssistantChat:bypass:Use the typed command port for this effect (bridge.redact).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/ChatSecretCard.tsx",
-      "key": "ChatSecretForm/send:bypass:Use the typed command port for this effect (bridge.answer).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/ChatSecretCard.tsx",
-      "key": "CredentialLinks/JsxExpression:b1f7303dc5ce75f2b496:bypass:Use the typed command port for this effect (bridge.open).:48a53f0774c8ceff574a",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/ChatSkillFeedback.tsx",
-      "key": "useMark/mark:bypass:Use the typed command port for this effect (bridge.request/mark).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/ChatSurfaces.tsx",
-      "key": "DesktopChatSurfaces/redeem:bypass:Use the typed command port for this effect (bridge.recordDecision).:4481c86dedce107c35e0",
-      "related": [],
-      "value": 1
-    },
@@ -3525,42 +2936,0 @@
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/use-agent-plugin-exclusions.ts",
-      "key": "useAgentPluginExclusions/useEffect:b1f7303dc5ce75f2b496:bypass:Use the typed command port for this effect (bridge.excludeAgentPlugins).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/components/use-agent-plugin-exclusions.ts",
-      "key": "useAgentPluginExclusions/useEffect:b1f7303dc5ce75f2b496:bypass:Use the typed command port for this effect (bridge.excludeAgentPlugins).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/hooks/use-agent-picker.ts",
-      "key": "useAgentPicker/useCallback:1723f6a80057a6027996:bypass:Use the typed command port for this effect (bridge.saveSelection).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/hooks/use-agent-picker.ts",
-      "key": "useAgentPicker/useEffect:b1f7303dc5ce75f2b496/refresh:bypass:Use the typed command port for this effect (bridge.readSelection).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/hooks/use-agent-picker.ts",
-      "key": "useAgentPicker/useEffect:b1f7303dc5ce75f2b496:bypass:Use the typed command port for this effect (bridge.readSelection).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/hooks/use-attachment-access.ts",
-      "key": "createAttachmentAccess/uploadAttachments:bypass:Use the typed command port for this effect (bridge.upload).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
@@ -3588,42 +2957,0 @@
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/hooks/use-session-chats.ts",
-      "key": "trashAction/ReturnStatement:c2354208dba031efaa9a/work:bypass:Use the typed command port for this effect (bridge.create).:17f29b073143d8cd97b5",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/hooks/use-session-chats.ts",
-      "key": "trashAction:bypass:Use the typed command port for this effect (bridge.remove).:259aa8ef98a8b91de574",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/hooks/use-session-chats.ts",
-      "key": "trashAction:bypass:Use the typed command port for this effect (bridge.remove).:259aa8ef98a8b91de574",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/hooks/use-session-chats.ts",
-      "key": "useChatActions/create/work:bypass:Use the typed command port for this effect (bridge.create).:259aa8ef98a8b91de574",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/hooks/use-session-chats.ts",
-      "key": "useChatActions/rename:bypass:Use the typed command port for this effect (bridge.rename).:259aa8ef98a8b91de574",
-      "related": [],
-      "value": 1
-    },
-    {
-      "rule": "lint/difm/renderer-effects",
-      "file": "apps/desktop/src/renderer/hooks/use-session-chats.ts",
-      "key": "useInitialChats/useEffect:b1f7303dc5ce75f2b496/loadInitial:bypass:Use the typed command port for this effect (bridge.create).:824d80d71985f082a269",
-      "related": [],
-      "value": 1
-    },
@@ -4134,7 +3461,0 @@
-    {
-      "rule": "lint/max-depth",
-      "file": "apps/desktop/src/main/plugins/post-write.ts",
-      "key": "textFields:tooDeeply:ada6aebd654a9473b034",
-      "related": [],
-      "value": 4
-    },
@@ -4204,7 +3524,0 @@
-    {
-      "rule": "lint/sonarjs/cognitive-complexity",
-      "file": "apps/desktop/src/main/plugins/post-write.ts",
-      "key": "textFields:refactorFunction",
-      "related": [],
-      "value": 13
-    },
diff --git a/development/scripts/lib/guard-boundaries.mjs b/development/scripts/lib/guard-boundaries.mjs
index 1c03e37ee08df0206f0ab02f29c918afb526773d..07d197a67a848241fb2359ee906398fa5a7e272a 100644
--- a/development/scripts/lib/guard-boundaries.mjs
+++ b/development/scripts/lib/guard-boundaries.mjs
@@ -18,0 +19,3 @@ const loaders = new Map([
+  ['fast-api-executor.ts', [
+    ["pathToFileURL(join(root, 'executor.mjs')).href", ['fast-api/executor.mts']],
+  ]],
@@ -36,0 +40,2 @@ const optionalLoaders = new Map([
+  [`${appRoot}/src/main/composition/bridges/chat-startup.ts\0pathToFileURL(entry).href`,
+    ['codex', 'startup.mts', 'session-store.mts']],
@@ -65 +70 @@ function expandEdge(edge, resolve, knownFiles, root) {
-    if (!knownFiles.has(folder + '/plugin.json')) return [];
+    if (!knownFiles.has(folder + '/' + (optional[2] ?? 'plugin.json'))) return [];
diff --git a/packages/contracts/src/chat-chart.ts b/packages/contracts/src/chat-chart.ts
new file mode 100644
index 0000000000000000000000000000000000000000..c85bf9fc985fbaa230b5f63f240327da3b1a08ca
--- /dev/null
+++ b/packages/contracts/src/chat-chart.ts
@@ -0,0 +1,21 @@
+import { z } from 'zod/v3';
+
+export const renderUiToolId = 'assistant_render_ui';
+export const pieChartComponentId = 'recharts.pie-chart';
+
+const sliceSchema = z.object({
+  name: z.string().trim().min(1).max(80),
+  value: z.number().finite().nonnegative(),
+}).strict();
+
+export const pieChartProps = z.object({
+  title: z.string().trim().min(1).max(120).optional(),
+  data: z.array(sliceSchema).min(1).max(24).refine((data) => {
+    const total = data.reduce((sum, { value }) => sum + value, 0);
+    return total > 0 && Number.isFinite(total);
+  }, 'Slice values must add up to a finite, positive total.'),
+}).strict();
+
+export const pieChartSurface = z.object({
+  components: z.tuple([pieChartProps.extend({ id: z.literal('root'), component: z.literal(pieChartComponentId) })]),
+}).strict();
diff --git a/packages/contracts/src/index.ts b/packages/contracts/src/index.ts
index 6c1dcabc62c5b831372b418c390a9b4303cbaa95..fbbcfb2d587483f1aac8045c7e693c6934e1a152 100644
--- a/packages/contracts/src/index.ts
+++ b/packages/contracts/src/index.ts
@@ -129,0 +130,2 @@ export * from './stickies.ts';
+
+export * from './chat-chart.ts';
diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml
index 9c166365186c2e4b6d31958aa0899ce3e445cb09..4d88107ff1ff48fc9ab9dce48949e9dc95b08373 100644
--- a/pnpm-lock.yaml
+++ b/pnpm-lock.yaml
@@ -492,0 +493,3 @@ importers:
+      '@jini-ai/agentic':
+        specifier: 0.7.8
+        version: 0.7.8(@jini-ai/core@0.7.8)(@jini-ai/protocol@0.7.8)(react@19.3.1)
@@ -525,0 +529,3 @@ importers:
+      recharts:
+        specifier: 3.8.1
+        version: 3.8.1(@types/react@19.3.3)(react-dom@19.3.1(react@19.3.1))(react-is@19.3.1)(react@19.3.1)(redux@5.0.1)
```

</details>

import { vaultReferenceUse } from './bridges/vault-ports.ts';
import type { bindWorkspaceCredentials } from './bridges/vault-extensions.ts';
import { slices } from './manifest.ts';
import { viewDocumentSources } from './bridges/views-documents.ts';
import { wireComputerUse } from '../computer-use/wiring.ts';
import { registerCommandIpc } from './transport/renderer-invocation.ts';
import { userCall, type DesktopCommands, type DesktopRegistry } from '../commands/service.ts';
import type { IpcMainInvokeEvent } from 'electron';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { bindTaskQuery } from '@difm/tasks';
import { startDesktopMessaging } from './bridges/messaging-resources.ts';
import { wireDesktopNotes } from './bridges/notes-office.ts';
import { MEMORY_CHANNELS } from '../../contracts/memory.ts';
import { wireDesktopMemory } from '../memory-wiring.ts';
import { startLearning } from './slices/learning.ts';
import type { bindTrackerImport } from '@difm/tasks/adapters';
import { registerTaskIpc } from '../tasks/ipc.ts';
import { registerSkillAccess } from '@difm/extensions/tools';
import { bindSkillAccess } from '@difm/extensions/adapters';
import { createAppValues } from '../app-values.ts';
import { registerExternalMcpIpc } from '../external-mcp-ipc.ts';
import { loginsChanged } from '../../contracts/logins.ts';
import type { PluginSetup } from './bridges/extensions-adapters.ts';
import { assertChatSender } from './transport/sender.ts';
import { createDesktopAgentRuntime } from '../desktop-agent-runtime.ts';
import { registerGeminiToolCommands } from '../commands/gemini-tools.ts';
import { createAgentSelectionStore } from '../desktop-agent-selection.ts';
import { type startDesktopLibrary } from './bridges/library-resources.ts';
import { registerPluginFilePreview } from './bridges/plugin-file-preview.ts';
import { createDesktopSchedules, registerScheduleIpc } from '../scheduler-wiring.ts';
import { displayAuditRows } from './bridges/audit-display.ts';
import { wireActionModeIpc } from '../action-modes/wiring.ts';
import type { ServicePorts } from './ports.ts';
import { type wirePdf } from './slices/documents.ts';
import type { bindCommands } from './slices/tasks.ts';
import { wireTrashCollections } from './bridges/admin-trash.ts';
import type { createDesktopIntegrations } from './integrations.ts';

export async function prepareWorkspace({ ports, integrations, library, commands, registry, values, selection }: {
  ports: ServicePorts; integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>;
  library: Awaited<ReturnType<typeof startDesktopLibrary>>; commands: ReturnType<typeof bindCommands>['commands']; registry: DesktopRegistry;
  values: ReturnType<typeof createAppValues>; selection: ReturnType<typeof createAgentSelectionStore>;
}) {
  const { db, file, tasks, packages, mcp, secrets, fastApi, pluginRefs, scoped, trash } = integrations;
  const { userData, window, ipcMain, sender, publishChange } = ports;
  const { dialog } = integrations;
  registerSkillAccess({ registry, access: bindSkillAccess({ packages, userData, workDir: path.join(userData, 'chat-work') }) });
  const pluginTools = { packages, mcp, call: mcp.callPlugin, credentials: { secrets: vaultReferenceUse(secrets), pluginRefs }, scoped, router: integrations.modes.router };
  const postWrite = slices.extensions.wirePostWrite({ db, registry, packages, call: mcp.callPlugin, report: ports.diagnostics?.record });
  const { readyRuntime, inventory } = slices.chat.wireAgentRuntime({ ...ports, values, fastApi });
  registerGeminiToolCommands({ registry, tools: async () => (await readyRuntime).geminiTools, evaluation: Boolean(ports.evalBrowser) });
  const { chats, conversations, runs, historyReady } = slices.chat.openChatHistory({ userData, packages, report: ports.diagnostics?.record, diagnostics: ports.diagnostics });
  const pdf = slices.documents.wirePdf({ db, library: library.pdf, publishChange, systemLocale: ports.systemLocale });
  const memory = wireDesktopMemory({ db, trash, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: MEMORY_CHANNELS.changed }) });
  const learning = await startLearning({ db, file, memory, runs, registry, loadMessages: conversations.loadMessages, changed: () => publishChange({ channel: MEMORY_CHANNELS.changed }) });
  const notes = slices.bindNotesOffice({ db, file, trash, library, pdf, packages, tasks, dialog, window, stickyDesktop: ports.stickyDesktop, publishChange, report: ports.diagnostics?.record });
  const views = slices.viewsDesign.wireViews({ ...ports, db, tasks, packages, mcp, registry, pluginTools, trash,
    ...viewDocumentSources(library, notes.service) });
  const cleanup = wireTrashCollections({ db, trash, library, chats, runs, publishChange, packages, mcp, report: ports.diagnostics?.record });
  await packages.ready;
  ports.startupPhase?.('bundledPackagesReady');
  const assertSender = ({ event }: { event: IpcMainInvokeEvent }) => assertChatSender({ event, ports: sender });
  registerCommandIpc({
    ipcMain, assertSender, state: commands.state, answer: commands.answer,
    invoke: (id, input) => registry.invoke(id, input, userCall()),
    navigate: (input) => registry.invoke('navigation.open', input, userCall()),
  });
  const auditDisplay = displayAuditRows({ registry, tasks, packages, mcp, conversations, runs, diagnostics: ports.diagnostics });
  const activity = slices.admin.wireActivity({ db, registry, ipcMain, assertSender, display: auditDisplay.activity });
  const browser = await integrations.startBrowser();
  if (ports.evalBrowser && (packages.enabled({ id: 'ainsep' }) !== Boolean(ports.evalBrowser.ainsep) ||
    browser.chromeIntegration('claude') || browser.enabled())) throw new Error('Eval browser isolation did not start.');
  const computer = await wireComputerControl({ ports, integrations, registry, assertSender, readyRuntime });
  const closeLogins = slices.secretsVault.bindVaultLogins({
    ipcMain, assertSender, registry, secrets, cards: integrations.cards, unshareableOrigin: ports.unshareableOrigin,
    changed: () => publishChange({ channel: loginsChanged }),
    target: async ({ usernameRef, passwordRef, submitRef, computer: target }, chatId, signal) => target
      ? computer.loginTarget?.(target, chatId, signal)
      : browser.loginTarget(chatId, { usernameRef, passwordRef, submitRef }),
  });
  integrations.modes.attach({ stop: (mode) => {
    if (mode === 'computer') computer.stop();
    if (mode === 'browser-tab') browser.stop();
  }, computer: computer.granted });
  wireActionModeIpc({ registry, modes: integrations.modes, ipcMain, assertSender, runLink: runs.link, display: auditDisplay.actions });
  return { pluginTools, postWrite, views, readyRuntime, inventory, chats, conversations, runs, historyReady, pdf, memory, learning, notes,
    assertSender, activity, browser, cleanup, computer, closeLogins };
}

/** The computer-use provider plugin: owner app grants, native Stop controls and the provider's MCP server. */
async function wireComputerControl({ ports, integrations, registry, assertSender, readyRuntime }: {
  ports: ServicePorts; integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>; registry: DesktopRegistry;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void; readyRuntime: ReturnType<typeof createDesktopAgentRuntime>;
}) {
  const { db, packages, observePluginChange, modes, approveActive } = integrations;
  const computer = await wireComputerUse({ db, packages, registry, assertSender, userData: ports.userData, ipcMain: ports.ipcMain,
    publishChange: ports.publishChange, env: ports.runtimeEnv, modes, readPath: async () => (await readyRuntime).readPath(), controls: ports.computerControls, approveActive, providerOverride: ports.computerProvider });
  observePluginChange(computer.refresh);
  return computer;
}

function registerWorkspaceIpc({ registry, commands, ipcMain, assertSender, mcp, secrets, cards, mcpRefs, pluginRefs,
  apiKeys, publishChange, tasks, tracker, memory, notes, fastApi, keysChanged, controlStore, scoped, trash }: Pick<Awaited<ReturnType<typeof createDesktopIntegrations>>,
    'db' | 'packages' | 'mcp' | 'secrets' | 'cards' | 'mcpRefs' | 'pluginRefs' | 'tasks' | 'fastApi' | 'controlStore' | 'scoped' | 'trash'> &
  Pick<ServicePorts, 'ipcMain' | 'publishChange'> & {
    registry: DesktopRegistry; commands: DesktopCommands; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
    apiKeys: ReturnType<typeof bindWorkspaceCredentials>['apiKeys']; messaging: ReturnType<typeof startDesktopMessaging>; tracker: ReturnType<typeof bindTrackerImport>;
    memory: ReturnType<typeof wireDesktopMemory>; notes: ReturnType<typeof wireDesktopNotes>; keysChanged: () => void;
  }) {
  slices.bindSecretsVault({ registry, ipcMain, assertSender, apiKeys, publishChange, secrets, cards, mcpRefs,
    pluginRefs, mcp, fastApi, keysChanged, controlStore, scoped });
  registerExternalMcpIpc({ registry, ipcMain, mcp, assertSender, trash });
  registerTaskIpc({ registry, ipcMain, tasks, tracker, assertSender, trash, queryTasks: bindTaskQuery(tasks) });
  memory.registerIpc({ registry, ipcMain, assertSender });
  notes.registerIpc({ registry, ipcMain, assertSender, navigate: (page) => { commands.navigate({ page }); } });
}

export function registerWorkspaceSurfaces(ports: Parameters<typeof registerWorkspaceIpc>[0] &
  Pick<ServicePorts, 'dialog' | 'window' | 'protocol' | 'runtimeEnv' | 'platform' | 'downloads'> & {
    library: Awaited<ReturnType<typeof startDesktopLibrary>>;
    commands: ReturnType<typeof bindCommands>['commands'];
    schedules: ReturnType<typeof createDesktopSchedules>;
    pdf: ReturnType<typeof wirePdf>;
    pluginsChanged: () => void;
    pluginSetup: PluginSetup;
  }) {
  const { registry, commands, ipcMain, assertSender, library, tasks, dialog, protocol, window, runtimeEnv, schedules, packages, mcp, pluginsChanged, scoped } = ports;
  registerWorkspaceIpc(ports);
  slices.bindDocuments(ports);
  const libraryIpc = slices.bindLibraryMedia({ ...library, registry, trash: ports.trash, ipcMain, assertSender, tasks, dialog, protocol, getWindow: window, downloads: ports.downloads, env: runtimeEnv, platform: ports.platform });
  registerScheduleIpc({ commands: ports.commands, ipcMain, schedules, assertSender });
  slices.bindExtensions({ registry, ipcMain, packages, mcp, assertSender, changed: pluginsChanged, scoped, setup: ports.pluginSetup });
  registerPluginFilePreview({ registry, packages, library });
  return libraryIpc;
}

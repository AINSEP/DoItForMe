import { vaultReferenceUse } from './bridges/vault-ports.ts';
import type { bindWorkspaceCredentials } from './bridges/vault-extensions.ts';
import { slices } from './manifest.ts';
import { viewDocumentSources } from './bridges/views-documents.ts';
import { wireComputerUse } from '../computer-use/wiring.ts';
import { rendererInvocation } from '../../features/command-gate/main/index.ts';
import { registerCommandIpc, userCall, type DesktopCommands, type DesktopRegistry } from '../commands/service.ts';
import type { IpcMainInvokeEvent } from 'electron';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { bindTaskQuery } from '../../features/page-check/main/index.ts';
import { startDesktopMessaging } from '../messaging-wiring.ts';
import { PDF_CHANNELS } from '../../contracts/pdf.ts';
import { wireDesktopNotes } from './bridges/notes-office.ts';
import { MEMORY_CHANNELS } from '../../contracts/memory.ts';
import { wireDesktopMemory } from '../memory-wiring.ts';
import { bindTrackerImport } from '../tasks/tracker.ts';
import { registerTaskIpc } from '../tasks/ipc.ts';
import { registerSkillAccess } from '../skills/access.ts';
import { createAppValues } from '../app-values.ts';
import { registerExternalMcpIpc } from '../external-mcp-ipc.ts';
import { loginsChanged } from '../../contracts/logins.ts';
import { type PluginSetup } from '../plugins/setup-status.ts';
import { assertChatSender } from './transport/sender.ts';
import { createDesktopAgentRuntime } from '../desktop-agent-runtime.ts';
import { registerGeminiToolCommands } from '../commands/gemini-tools.ts';
import { createAgentSelectionStore } from '../desktop-agent-selection.ts';
import { type startDesktopLibrary } from './bridges/library-resources.ts';
import { createDesktopSchedules, registerScheduleIpc } from '../scheduler-wiring.ts';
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
  const { userData, word, window, ipcMain, sender, publishChange } = ports;
  const { dialog } = integrations;
  registerSkillAccess({ registry, packages, userData, workDir: path.join(userData, 'chat-work') });
  const pluginTools = { packages, call: mcp.callPlugin, credentials: { secrets: vaultReferenceUse(secrets), pluginRefs }, scoped, router: integrations.modes.router };
  const postWrite = slices.extensions.wirePostWrite({ db, registry, packages, call: mcp.callPlugin });
  const { readyRuntime, inventory } = slices.chat.wireAgentRuntime({ ...ports, values, fastApi });
  registerGeminiToolCommands({ registry, tools: async () => (await readyRuntime).geminiTools, evaluation: Boolean(ports.evalBrowser) });
  const { chats, conversations, runs, historyReady } = slices.chat.openChatHistory({ userData, packages, report: ports.diagnostics?.record });
  const pdf = slices.documents.wirePdf({ db, library: library.pdf, publishChange });
  const memory = wireDesktopMemory({ db, trash, now: Date.now, newId: randomUUID, changed: () => publishChange({ channel: MEMORY_CHANNELS.changed }) });
  const notes = slices.bindNotesOffice({ db, file, trash, library, pdf, packages, tasks, dialog, word, window, publishChange, report: ports.diagnostics?.record });
  const views = slices.viewsDesign.wireViews({ ...ports, db, tasks, packages, mcp, registry, pluginTools, trash,
    ...viewDocumentSources(library, notes.service) });
  const cleanup = wireTrashCollections({ db, trash, library, chats, runs, publishChange, packages, mcp, logger: ports.logger });
  await packages.ready;
  const assertSender = ({ event }: { event: IpcMainInvokeEvent }) => assertChatSender({ event, ports: sender });
  registerCommandIpc({ commands, ipcMain, assertSender, invoke: rendererInvocation((id, input) => registry.invoke(id, input, userCall())) });
  const activity = slices.admin.wireActivity({ db, registry, ipcMain, assertSender });
  const browser = await integrations.startBrowser();
  if (ports.evalBrowser && (packages.enabled({ id: 'ainsep' }) || browser.chromeIntegration('claude') ||
    browser.enabled() !== Boolean(ports.evalBrowser.origin))) throw new Error('Eval browser isolation did not start.');
  const computer = await wireComputerControl({ ports, integrations, registry, assertSender, readyRuntime });
  const closeLogins = slices.secretsVault.bindVaultLogins({
    ipcMain, assertSender, registry, secrets, cards: integrations.cards, unshareableOrigin: ports.unshareableOrigin,
    changed: () => publishChange({ channel: loginsChanged }),
    target: async ({ usernameRef, passwordRef, submitRef, computer: target }, chatId, signal) => target
      ? computer.loginTarget?.(target, chatId, signal)
      : browser.loginTarget(chatId, { usernameRef, passwordRef, submitRef }),
  });
  const { modes } = integrations;
  modes.attach({ stop: (mode) => {
    if (mode === 'computer') computer.stop();
    if (mode === 'browser-tab') browser.stop();
  }, computer: computer.granted });
  wireActionModeIpc({ registry, modes, ipcMain, assertSender, runLink: runs.link });
  return { pluginTools, postWrite, views, readyRuntime, inventory, chats, conversations, runs, historyReady, pdf, memory, notes,
    assertSender, activity, browser, cleanup, computer, closeLogins };
}

/** The computer-use provider plugin: owner app grants, native Stop controls and the provider's MCP server. */
async function wireComputerControl({ ports, integrations, registry, assertSender, readyRuntime }: {
  ports: ServicePorts; integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>; registry: DesktopRegistry;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void; readyRuntime: ReturnType<typeof createDesktopAgentRuntime>;
}) {
  const { db, packages, observePluginChange, modes } = integrations;
  const computer = await wireComputerUse({ db, packages, registry, assertSender, userData: ports.userData, ipcMain: ports.ipcMain,
    publishChange: ports.publishChange, env: ports.runtimeEnv, modes, readPath: async () => (await readyRuntime).readPath(), controls: ports.computerControls, providerOverride: ports.computerProvider });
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
  Pick<ServicePorts, 'dialog' | 'window' | 'protocol' | 'runtimeEnv' | 'platform'> & {
    library: Awaited<ReturnType<typeof startDesktopLibrary>>;
    commands: ReturnType<typeof bindCommands>['commands'];
    schedules: ReturnType<typeof createDesktopSchedules>;
    pdf: ReturnType<typeof wirePdf>;
    pluginsChanged: () => void;
    pluginSetup: PluginSetup;
  }) {
  const { registry, commands, ipcMain, assertSender, library, tasks, dialog, protocol, window, runtimeEnv, schedules, pdf, packages, mcp, pluginsChanged, scoped } = ports;
  registerWorkspaceIpc(ports);
  slices.documents.mountDocumentSurfaces(ports);
  slices.viewsDesign.mountDesign({ ...ports, library });
  const libraryIpc = slices.bindLibraryMedia({ ...library, registry, trash: ports.trash, ipcMain, assertSender, tasks, dialog, protocol, getWindow: window, env: runtimeEnv, platform: ports.platform });
  slices.documents.mountSheets({ registry, ipcMain, assertSender, sheets: library.sheets, library: library.library });
  registerScheduleIpc({ commands: ports.commands, ipcMain, schedules, assertSender });
  slices.documents.mountPdf({ registry, ipcMain, assertSender, ...pdf, dialog, window, items: library.library, changed: () => ports.publishChange({ channel: PDF_CHANNELS.viewChanged }), navigate: (page) => { commands.navigate({ page }); } });
  slices.extensions.wirePluginCommands({ registry, ipcMain, packages, mcp, assertSender, changed: pluginsChanged, scoped, setup: ports.pluginSetup });
  return libraryIpc;
}

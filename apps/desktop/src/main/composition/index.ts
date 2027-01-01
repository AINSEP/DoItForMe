import { bindObservabilityIpc } from './diagnostics/observability-routes.ts';
import { assertChatSender } from './transport/sender.ts';
import { registerLocalAccess } from '../local-access.ts';
import { APP_DATA_CHANNELS } from '../../contracts/app-data.ts';
import path from 'node:path';
import { wireRouteAddresses } from './transport/route-addresses.ts';
import type { ChatDelivery } from '../../contracts/chat-delivery.ts';
import { userCall } from '../commands/service.ts';
import { bindServiceLifecycle, bindServiceShutdown } from './lifecycle.ts';
import { assistantPage, assistantSlugTitle, assistantTrashItems } from './bridges/assistant-tasks.ts';
import { stageChat } from './chat-runtime.ts';
import { slices } from './manifest.ts';
import { bindTasksChat } from './bridges/tasks-chat.ts';
import { connectSkillChanges } from './bridges/skill-changes.ts';
import { libraryDocumentChanged } from './bridges/library-documents.ts';
import { chatApprovalHref } from '../../contracts/chat-approval.ts';
import { viewChannels } from '../../contracts/views.ts';
import { createAgentSelectionStore } from '../desktop-agent-selection.ts';
import { bindScanVision } from './bridges/library-vision.ts';
import { bindHostFileReader } from './bridges/library-reader.ts';
import { readWord } from './bridges/notes-word.ts';
import { scheduleChangedChannel } from '../../contracts/schedules.ts';
import { bindRecipeToolAvailability, bindScheduledEngine } from './bridges/tasks-schedules.ts';
import { bindEvalWorkspace } from './eval-workspace.ts';
import type { ServicePorts } from './ports.ts';
import { bindWorkspaceCredentials } from './bridges/vault-extensions.ts';
import { bindDownloadCommands } from '../commands/downloads.ts';
import { createDownloadReceipts } from '../download-receipts.ts';
import { identifyLibraryFile } from './bridges/library-io.ts';
import { wireAppData } from './bridges/admin-settings.ts';
import { bindChatFiles } from './bridges/library-chat.ts';
import { createDesktopIntegrations } from './integrations.ts';
import { prepareWorkspace, registerWorkspaceSurfaces } from './workspace.ts';
import { dispatchIpc } from './transport/dispatch-ipc.ts';
import { createDiagnostics } from './diagnostics/index.ts';
import { startSelfLearning } from '../learning/engine.ts';
import { bindObservabilityTools } from './diagnostics/observability-tools.ts';
import { bindDiagnosticsCommands } from './diagnostics/commands.ts';
import { withAppearance } from '../appearance/commands.ts';
import type { WebContents } from 'electron';

export type { ServicePorts } from './ports.ts';

export type CompositionServices = {
  chat: ChatDelivery;
  closeWindow: (contents: WebContents) => Promise<unknown> | undefined;
  stickyDesktop: { store: Awaited<ReturnType<typeof prepareWorkspace>>['notes']['stickies']; locale: () => string; unpin: (input: { id: string }) => Promise<unknown>; edit: (input: unknown) => Promise<unknown> };
  widgetFrame: Awaited<ReturnType<typeof prepareWorkspace>>['views']['widgetFrame'];
  close: () => Promise<void>;
};

const startupMilestone = (phase: string, record: ServicePorts['startupPhase']) => <T,>(result: T) => {
  record?.(phase);
  return result;
};

/** Composition root shared by Electron and the loopback web host. */
export async function startServices(input: ServicePorts): Promise<CompositionServices> {
  const diagnostics = input.diagnostics ?? await createDiagnostics({ userData: input.userData, version: input.appVersion });
  const ports = { ...input, diagnostics, fetch: diagnostics.observeFetch(input.fetch), ipcMain: dispatchIpc({ ipcMain: input.ipcMain, dispatch: diagnostics.dispatch }) };
  const { userData, publishChange, word, ipcMain, logger, startupPhase } = ports;
  const approval = slices.chat.bindChatApproval(ports);
  const integrations = await createDesktopIntegrations({ ...ports, approve: approval.request, approveActive: approval.approveActive }).then(startupMilestone('integrationsReady', startupPhase));
  const { db, file, values, trash, trashChanged, tasks, packages, skills, mcp, secrets, fastApi, cards, mcpRefs, pluginRefs, pluginsChanged, controlStore, scoped } = integrations;
  const selection = createAgentSelectionStore({ userData, values });
  const library = await slices.libraryMedia.startDesktopLibrary({ db, file, userData, changed: libraryDocumentChanged({ publishChange }),
    report: diagnostics.record, readWord, readExcerpt: bindHostFileReader(word, diagnostics.record), vision: bindScanVision({ current: selection.read, chat: () => ready, userData, report: diagnostics.record }) }).then(startupMilestone('libraryReady', startupPhase));
  const { commands, registry } = await withAppearance(bindCommands(integrations, diagnostics, ports), { userData, values, changed: () => publishChange({ channel: APP_DATA_CHANNELS.changed }) });
  const navigate = (href: string) => commands.navigate({ page: href.slice(1) });
  const workspace = await prepareWorkspace({ ports, integrations, library, commands, registry, values, selection }).then(startupMilestone('workspaceReady', startupPhase));
  const { pluginTools, views, readyRuntime, inventory, chats, conversations, runs, historyReady, pdf, memory, learning: selfLearning, notes,
    assertSender, browser, cleanup, computer, closeLogins } = workspace;
  const communication = slices.messagingNotify.wireChannelRuns({ ports, integrations, values, conversations, db: chats.db,
    library, history: historyReady, selection, chat: () => ready, assertSender, registry, navigate });
  const { incoming, phone, audio, messaging } = communication;
  const pluginsUpdated = () => { pluginsChanged(); views.refreshPageAccess(); publishChange({ channel: viewChannels.changed }); };
  const { apiKeys, credentialRequests, pluginSetup } = bindWorkspaceCredentials({ ...integrations, registry, messaging, pluginsChanged: pluginsUpdated, report: diagnostics.record, observability: diagnostics.queryObservability,
    health: [{ id: 'computer-use', check: (plugin) => plugin.contributions?.computerUse ? computer.setupIssue() : undefined }] });
  const notifications = slices.messagingNotify.wireDesktopNotifications({ ...ports, db, messaging, assertSender, registry, t: integrations.t, tasks });
  const schedules = slices.schedules.startSchedules({ db, chats, historyReady, tasks, skills, createDocument: views.editors.createDocument, protectedChats: runs.protectedChats,
    trash, packages, recipeToolAvailable: bindRecipeToolAvailability(mcp), call: mcp.callPlugin, notifications, feedReader: ports.feedReader, deliveryTargets: messaging.deliveryTargets, channelName: messaging.channelName, locale: integrations.locale, background: ports.background?.(values), engines: inventory.available, runEngine: bindScheduledEngine({ chat: () => ready, tokenLimit: diagnostics.tokenLimit, report: diagnostics.record }),
    report: diagnostics.record, observability: diagnostics.queryObservability, jobSignals: diagnostics.jobSignals, changed: () => publishChange({ channel: scheduleChangedChannel }) }, { registry, t: integrations.t, schedulePower: ports.schedulePower });
  slices.libraryMedia.registerTranscriptionCommands({ registry, ...library, ...pluginTools, fetch: ports.fetch, fixture: ports.transcriptionFixture, locale: integrations.locale });
  const { binding: calendar, routing: calendarRouting } = await slices.calendar.bindCalendar({ ports, assertSender, commands, integrations, schedules });
  const { references, recording } = await slices.meeting.wireRecording({ ...ports, registry, commands, assertSender, library, notes, chats, trash });
  const { ready, startChat } = stageChat({ ports, integrations, workspace, communication, library, credentialRequests, schedules, diagnostics, calendarRouting });
  const chatFiles = bindChatFiles({ ...ports, library, conversations, references, registry });
  wireAppData({ db, ipcMain, assertSender, values, registry, views, publishChange, commands, tasks, library, trash, calendar, report: diagnostics.record, dialogs: { dialog: integrations.dialog, getWindow: ports.window, downloads: ports.downloads } });
  const closeBackups = await slices.admin.wireWorkspaceManagement({ ...ports, dialog: integrations.dialog, locale: integrations.locale }, assertSender, registry, values, readyRuntime);
  const { tracker, drainTasks, goals, eventLinks } = bindTasksChat({ ...ports, locale: integrations.locale, registry, assertSender, db, notifications, tasks, packages, mcp, ready, selection, inventory, library, notes, navigate, fastApi });
  const libraryIpc = registerWorkspaceSurfaces({ ...ports, dialog: integrations.dialog, db, registry, commands, assertSender, packages, mcp, secrets,
    cards, mcpRefs, pluginRefs, messaging, apiKeys, trash, tasks, tracker, memory, notes, library, schedules, pdf, pluginsChanged: pluginsUpdated, pluginSetup, fastApi, controlStore, scoped,
    keysChanged: slices.secretsVault.bindKeyChange({ selection, fastApi, inventory, publishChange }) });
  const learning = connectSkillChanges({ learning: selfLearning, skills, packages, changed: pluginsUpdated, skillLearning: slices.extensions.wireSkillLearning({ ipcMain, assertSender, registry, skills, packages, conversations, runs,
    eventLog: historyReady, chat: () => ready, publishChange, pluginsChanged: pluginsUpdated, sharedFiles: library }) });
  const { chat, detachReaders } = approval.bindChat({ turnSettled: goals.chatSettled, typed: selfLearning.service.typedMessage, canonicalPage: commands.canonicalPage, assistantPage: assistantPage(tasks), credentialRequests, openApproval: (notice) => navigate(chatApprovalHref(notice)),
    ipcMain, assertSender, ready, registry, conversations, runs, historyReady, forkChat: conversations.fork, openFork: (id) => navigate('/chat?conversation=' + id), testAgentSelfApprove: ports.env['DIFM_TEST_AGENT_SELF_APPROVE'] === '1', report: diagnostics.record, search: chats.search, usage: chats.usage, selection,
    fastModelAvailable: fastApi.supports, files: chatFiles, references, trashChat: (id, caller) => { trash.move('chat', [id], caller); },
  }, integrations);
  slices.admin.mountDashboard({ commands, db, chatDb: chats.db, tasks, notifications, calendar, actionItems: notes.actionItems, pendingChat: () => chat.pendingApprovalSummaries(), pendingLearning: () => selfLearning.service.feed({ status: 'pending' }), report: diagnostics.record });
  const close = bindShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications,
    messaging, incoming, phone, learning: startSelfLearning({ chat: () => ready, available: inventory.available, selection: selection.read, learning: selfLearning, skills: learning }), browser, audio, stopTracker: tracker.stop, stopGoals: goals.stop, logger, closeBackups },
  { registry, ipcMain, assertSender, trash, values, changed: trashChanged, cleanup, logger, historyReady, report: diagnostics.record, assistantItem: assistantTrashItems(tasks) },
  [eventLinks.close, audio.stop, detachReaders, () => recording?.close(), commands.close, closeLogins, () => computer.close(), () => integrations.modes.close()]);
  await startWorkspaceChat(startChat, { db, file, chatDb: chats.db, chatFile: path.join(userData, 'chats.db'), commands, ipcMain, assertSender, pendingApproval: () => chat.pendingApproval(), slugTitle: assistantSlugTitle(tasks) });
  return publishServices(ports, { chat, commands, db, chatDb: chats.db, schedules, notifications }, { stickyDesktop: bindStickyDesktop(notes.stickies, integrations.locale, registry), widgetFrame: views.widgetFrame }, [close, audio.closeWindow, () => values.read({ key: 'stopOnExit' }) === true ? chat.stopAppRuns() : undefined, recording]);
}

function publishServices(ports: Pick<ServicePorts, 'bindEvalWorkspace'>, workspace: Parameters<typeof bindEvalWorkspace>[0],
  services: Pick<CompositionServices, 'stickyDesktop' | 'widgetFrame'>, [close, closeAudio, stopChat, recording]: Parameters<typeof bindServiceLifecycle>): CompositionServices {
  ports.bindEvalWorkspace?.(bindEvalWorkspace(workspace));
  const closeWindowRuns = () => {
    workspace.commands.close();
    return stopChat();
  };
  return { chat: workspace.chat, ...services, ...bindServiceLifecycle(close, closeAudio, closeWindowRuns, recording) };
}

async function startWorkspaceChat(startChat: () => void, routes: Parameters<typeof wireRouteAddresses>[0]) {
  await wireRouteAddresses(routes);
  startChat();
}

function bindStickyDesktop(store: CompositionServices['stickyDesktop']['store'], locale: () => string, registry: ReturnType<typeof bindCommands>['registry']) {
  return { store, locale,
    unpin: (input: { id: string }) => registry.invoke('stickies.unpin', input, userCall()),
    edit: (input: unknown) => registry.invoke('stickies.update', input, userCall()) };
}

function bindDownloadReceipts({ db, downloads, diagnostics }: Pick<Parameters<typeof createDownloadReceipts>[0], 'db'> & {
  downloads: ServicePorts['downloads']; diagnostics: Awaited<ReturnType<typeof createDiagnostics>>;
}) {
  downloads?.bindReceipts(createDownloadReceipts({ db, identify: identifyLibraryFile,
    report: (error) => diagnostics.record({ operation: 'downloads.receipt', error }) }));
}

function bindCommands(integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>, diagnostics: Awaited<ReturnType<typeof createDiagnostics>>, ports: ServicePorts) {
  const bound = slices.bindTasks(integrations);
  diagnostics.bindTraceDatabase?.(integrations.db, integrations.file);
  bindDownloadReceipts({ db: integrations.db, downloads: ports.downloads, diagnostics });
  bindDownloadCommands(bound.commands, ports.downloads);
  registerLocalAccess({ registry: bound.registry, values: integrations.values, host: ports.localAccess, changed: () => ports.publishChange({ channel: APP_DATA_CHANNELS.changed }) });
  bindDiagnosticsCommands({ registry: bound.registry, diagnostics, values: integrations.values });
  if (diagnostics.localObservability) {
    if (!ports.browserUrl) bindObservabilityIpc({ ipcMain: ports.ipcMain, assertSender: ({ event }) => assertChatSender({ event, ports: ports.sender }) }, diagnostics);
    bindObservabilityTools(bound.registry, diagnostics.localObservability, () => integrations.values.read({ key: 'aiErrorDetails' }) !== false);
  }
  return bound;
}

function bindShutdown(
  resources: Parameters<typeof bindServiceShutdown>[0],
  trash: Parameters<typeof slices.admin.wireTrashMaintenance>[0] & { cleanup: () => Promise<void> },
  detach: readonly (() => unknown)[],
) {
  const close = bindServiceShutdown(resources);
  const stopTrash = slices.admin.wireTrashMaintenance(trash);
  const stops = [...detach, stopTrash, trash.cleanup, close];
  return async () => {
    for (const stop of stops) await stop();
  };
}

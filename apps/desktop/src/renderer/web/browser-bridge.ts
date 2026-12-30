import { eventLinkChannel } from '../../contracts/event-links.ts';
import { approvalChannels } from '../../contracts/chat-approval.ts';
import { openBrowserLink } from '../external-link.ts';
import { openExternalSafe } from '../../contracts/external-link.ts';
import { calendarChanged, calendarChannel } from '@difm/contracts/calendar';
import { agentSelectionChanged, stickyPatch, taskOpenChannel } from '@difm/contracts';
import { LIBRARY_CHANNELS } from '../../contracts/library.ts';
import { recordingChannels } from '@difm/contracts/recording';
import { loginChannel, loginsChanged } from '../../contracts/logins.ts';
import { actionModeChannels } from '../../contracts/action-modes.ts';
import { TRASH_CHANNELS } from '../../contracts/trash.ts';
import { computerUseChannels } from '../../contracts/computer-use.ts';
import { COMMAND_CHANNELS } from '../../contracts/commands.ts';
import { API_KEY_CHANNELS } from '../../contracts/api-keys.ts';
import { activityChannel } from '../../contracts/activity.ts';
import { chatSearchChannel } from '../../contracts/chat-search.ts';
import { audioChannels } from '../../contracts/audio.ts';
import { APP_VERSION_CHANNEL, BRIDGE_GLOBAL, CHAT_CHANNELS, type DifmBridge } from '../../contracts/bridge.ts';
import { setupChannels } from '../../contracts/workspace-setup.ts';
import { APP_DATA_CHANNELS } from '../../contracts/app-data.ts';
import { agUiAccept, agUiPath } from '../../contracts/chat-ag-ui.ts';
import { chatFileChannels } from '../../contracts/chat-files.ts';
import { MCP_CHANNELS } from '../../contracts/external-mcp.ts';
import { MEMORY_CHANNELS } from '../../contracts/memory.ts';
import { phoneRunsChannel, phoneRunsChanged } from '../../contracts/phone-runs.ts';
import { messagingChannel } from '../../contracts/messaging.ts';
import { notificationChannel, notificationsChangedChannel } from '../../contracts/notifications.ts';
import { SKILL_CHANNELS } from '../../contracts/skill-import.ts';
import { PLUGIN_CHANNELS } from '../../contracts/plugins.ts';
import { scheduleChangedChannel, scheduleChannel } from '../../contracts/schedules.ts';
import { SECRET_CHANNELS } from '../../contracts/secrets.ts';
import { skillsChannel, skillsChangedChannel } from '../../contracts/skills.ts';
import { SHEETS_CHANNEL } from '../../contracts/sheets.ts';
import { taskExecutionChannel } from '../../contracts/task-execution.ts';
import { TASK_CHANNELS } from '../../contracts/tasks.ts';
import { deckChannels } from '../../contracts/slides.ts';
import { FILES_CHANNELS } from '@difm/contracts/files';
import { viewChannels } from '../../contracts/views.ts';
import { webBridge } from '../../contracts/web-transport.ts';
import { buildBackupBridge, buildLibraryBridge, buildNotesBridge, buildPdfBridge } from './browser-bridge-files.ts';
import { createBrowserEvents } from './browser-events.ts';
import { createBrowserRpc, type BrowserTransport } from './browser-rpc.ts';

function buildChatBridge({ call, subscribe, token }: BrowserTransport & { token: string }): DifmBridge['chat'] {
  return {
    approvals: {
      recordDecision: (input) => call({ channel: approvalChannels.answer, input }),
      readPending: () => call({ channel: approvalChannels.pending }),
      onChanged: ({ listener }) => subscribe({ channel: approvalChannels.changed, listener }),
    },
    redact: (text) => call({ channel: CHAT_CHANNELS.redact, input: text }),
    excludeAgentPlugins: (input) => call({ channel: CHAT_CHANNELS.agentPluginExclusions, input }),
    agUiHttp: ({ input, signal }) => fetch(agUiPath, {
      method: 'POST', headers: { Accept: agUiAccept, 'Content-Type': 'application/json', ...(token && { [webBridge.authHeader]: token }) },
      body: JSON.stringify(input), signal,
    }),
    stop: async (input) => {
      const response = await fetch(agUiPath + '/stop', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { [webBridge.authHeader]: token }) },
        body: JSON.stringify(input),
      });
      if (!response.ok) throw new Error('Could not stop the assistant reply.');
    },
    liveDocument: (input) => call({ channel: CHAT_CHANNELS.liveDocument, input }),
    listAgents: () => call({ channel: CHAT_CHANNELS.inventory }),
    rescanAgents: () => call({ channel: CHAT_CHANNELS.rescan }),
    onAgentsChanged: ({ listener }) => subscribe({ channel: CHAT_CHANNELS.inventoryChanged, listener }),
    readSelection: () => call({ channel: CHAT_CHANNELS.readSelection }),
    onSelectionChanged: ({ listener }) => subscribe({ channel: agentSelectionChanged, listener }),
    saveSelection: (input) => call({ channel: CHAT_CHANNELS.saveSelection, input }),
    history: {
      search: (input) => call({ channel: chatSearchChannel, input }),
      list: () => call({ channel: CHAT_CHANNELS.listConversations }),
      create: () => call({ channel: CHAT_CHANNELS.createConversation }),
      load: (input) => call({ channel: CHAT_CHANNELS.loadConversation, input }),
      rename: (input) => call({ channel: CHAT_CHANNELS.renameConversation, input }),
      remove: (input) => call({ channel: CHAT_CHANNELS.deleteConversation, input }),
      onChanged: ({ listener }) => subscribe({ channel: CHAT_CHANNELS.historyChanged, listener }),
    },
    files: {
      upload: ({ conversationId, files }) => call({
        channel: chatFileChannels.upload,
        input: { conversationId, files: files.map(({ name, bytes }) => ({ name, bytes: new Uint8Array(bytes) })) },
      }),
      resolve: (input) => call({ channel: chatFileChannels.resolve, input }),
      references: (input) => call({ channel: chatFileChannels.references, input }),
      saveReferences: (input) => call({ channel: chatFileChannels.saveReferences, input }),
    },
    openPublicLink: (input) => openExternalSafe(input?.url, openBrowserLink),
  };
}

function buildTasksBridge({ call, subscribe }: BrowserTransport): DifmBridge['tasks'] {
  return {
    open: (input) => call({ channel: taskOpenChannel, input }),
    list: (input) => call({ channel: TASK_CHANNELS.list, input }),
    types: () => call({ channel: TASK_CHANNELS.types }),
    detail: (input) => call({ channel: TASK_CHANNELS.detail, input }),
    remove: (input) => call({ channel: TASK_CHANNELS.delete, input }),
    create: (input) => call({ channel: TASK_CHANNELS.create, input }),
    update: (input) => call({ channel: TASK_CHANNELS.update, input }),
    step: (input) => call({ channel: TASK_CHANNELS.step, input }),
    approve: (input) => call({ channel: TASK_CHANNELS.approve, input }),
    execute: (input) => call({ channel: taskExecutionChannel, input }),
    references: (input) => call({ channel: TASK_CHANNELS.references, input }),
    saveReference: (input) => call({ channel: TASK_CHANNELS.saveReference, input }),
    previewTracker: (input) => call({ channel: TASK_CHANNELS.previewTracker, input }),
    confirmTracker: (input) => call({ channel: TASK_CHANNELS.confirmTracker, input }),
    onChanged: ({ listener }) => subscribe({ channel: TASK_CHANNELS.changed, listener }),
  };
}

function buildLoginsBridge({ call, subscribe }: BrowserTransport): NonNullable<DifmBridge['logins']> {
  return {
    request: (input) => call({ channel: loginChannel, input }),
    subscribe: (listener) => subscribe({ channel: loginsChanged, listener }),
  };
}

function buildIntegrations(transport: BrowserTransport): Pick<DifmBridge, 'plugins' | 'mcp' | 'secrets' | 'apiKeys' | 'logins'> {
  const { call, subscribe } = transport;
  return {
    plugins: {
      skillCatalog: (input) => call({ channel: SKILL_CHANNELS.catalog, input }),
      importSkill: (input) => call({ channel: SKILL_CHANNELS.import, input }),
      enableSkill: (input) => call({ channel: SKILL_CHANNELS.enable, input }),
      previewBundled: (input) => call({ channel: PLUGIN_CHANNELS.bundled, input }),
      searchCatalog: (input) => call({ channel: PLUGIN_CHANNELS.search, input }),
      onChanged: ({ listener }) => subscribe({ channel: PLUGIN_CHANNELS.changed, listener }),
      list: () => call({ channel: PLUGIN_CHANNELS.list }),
      preview: (input) => call({ channel: PLUGIN_CHANNELS.preview, input }),
      layers: (input) => call({ channel: PLUGIN_CHANNELS.layers, input }),
      saveNotes: (input) => call({ channel: PLUGIN_CHANNELS.saveNotes, input }),
      saveImprovement: (input) => call({ channel: PLUGIN_CHANNELS.improvement, input }),
      removeImprovement: (input) => call({ channel: PLUGIN_CHANNELS.removeImprovement, input }),
      remove: (input) => call({ channel: PLUGIN_CHANNELS.remove, input }),
      purge: (input) => call({ channel: PLUGIN_CHANNELS.purge, input }),
      install: (input) => call({ channel: PLUGIN_CHANNELS.install, input }),
      toggle: (input) => call({ channel: PLUGIN_CHANNELS.toggle, input }),
      file: (input) => call({ channel: PLUGIN_CHANNELS.file, input }),
      connect: (input) => call({ channel: PLUGIN_CHANNELS.connect, input }),
      controlSettings: (input) => call({ channel: PLUGIN_CHANNELS.controlSettings, input }),
    },
    mcp: {
      list: () => call({ channel: MCP_CHANNELS.list }),
      add: (input) => call({ channel: MCP_CHANNELS.add, input }),
      check: (input) => call({ channel: MCP_CHANNELS.check, input }),
      credential: (input) => call({ channel: MCP_CHANNELS.credential, input }),
      remove: (input) => call({ channel: MCP_CHANNELS.remove, input }),
    },
    apiKeys: {
      open: () => call({ channel: API_KEY_CHANNELS.open }),
      list: () => call({ channel: API_KEY_CHANNELS.request, input: { action: 'list' } }),
      update: (input) => call({ channel: API_KEY_CHANNELS.request, input }),
      test: (input) => call({ channel: API_KEY_CHANNELS.request, input: { ...input, action: 'test' } }),
      onOpen: ({ listener }) => subscribe({ channel: API_KEY_CHANNELS.open, listener }),
    },
    logins: buildLoginsBridge(transport),
    secrets: {
      list: () => call({ channel: SECRET_CHANNELS.list }),
      create: (input) => call({ channel: SECRET_CHANNELS.create, input }),
      rotate: (input) => call({ channel: SECRET_CHANNELS.rotate, input }),
      delete: (input) => call({ channel: SECRET_CHANNELS.delete, input }),
      answer: (input) => call({ channel: SECRET_CHANNELS.answer, input }),
      cardStatus: (input) => call({ channel: SECRET_CHANNELS.cardStatus, input }),
    },
  };
}

function buildRunBridges({ call, subscribe }: BrowserTransport): Pick<DifmBridge, 'phoneRuns' | 'skills'> {
  return {
    phoneRuns: {
      open: (input) => call({ channel: phoneRunsChannel, input: { action: 'open', ...input } }),
      list: (input) => call({ channel: phoneRunsChannel, input: { action: 'list', ...input } }),
      detail: (input) => call({ channel: phoneRunsChannel, input: { action: 'detail', ...input } }),
      stop: (input) => call({ channel: phoneRunsChannel, input: { action: 'stop', ...input } }),
      decide: (input) => call({ channel: phoneRunsChannel, input: { action: 'decide', ...input } }),
      onChanged: ({ listener }) => subscribe({ channel: phoneRunsChanged, listener }),
    },
    skills: {
      request: (input) => call({ channel: skillsChannel, input }),
      onChanged: ({ listener }) => subscribe({ channel: skillsChangedChannel, listener }),
    },
  };
}

function buildAudioBridge({ call, subscribe }: BrowserTransport): NonNullable<DifmBridge['audio']> {
  return {
    read: () => call({ channel: audioChannels.request, input: { action: 'read' } }),
    save: (input) => call({ channel: audioChannels.request, input: { ...input, action: 'save' } }),
    transcribe: (input) => call({ channel: audioChannels.request, input: { ...input, action: 'transcribe' } }),
    synthesize: (input) => call({ channel: audioChannels.request, input: { ...input, action: 'synthesize' } }),
    onChanged: ({ listener }) => subscribe({ channel: audioChannels.changed, listener }),
  };
}

function buildSetupBridge({ call }: BrowserTransport): NonNullable<DifmBridge['setup']> {
  return {
    read: () => call({ channel: setupChannels.read }),
    engines: () => call({ channel: setupChannels.engines }),
    complete: () => call({ channel: setupChannels.complete }),
  };
}

async function requestNotificationPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    await Notification.requestPermission().catch(() => {});
  }
}

function buildNotificationsBridge({ call, subscribe }: BrowserTransport): DifmBridge['notifications'] {
  return {
    request: async (input) => {
      if (input.action === 'retry' || input.action === 'save') await requestNotificationPermission();
      return call({ channel: notificationChannel, input });
    },
    onChanged: ({ listener }) => subscribe({ channel: notificationsChangedChannel, listener }),
  };
}

function buildComputerUseBridge({ call, subscribe }: BrowserTransport): NonNullable<DifmBridge['computerUse']> {
  return {
    request: (input) => call({ channel: computerUseChannels.request, input }),
    onChanged: ({ listener }) => subscribe({ channel: computerUseChannels.changed, listener }),
  };
}

function buildTrashBridge({ call, subscribe }: BrowserTransport): NonNullable<DifmBridge['trash']> {
  return {
    list: () => call({ channel: TRASH_CHANNELS.request, input: { action: 'list' } }),
    retention: () => call({ channel: TRASH_CHANNELS.request, input: { action: 'retention' } }),
    setRetention: (input) => call({ channel: TRASH_CHANNELS.request, input: { action: 'setRetention', input } }),
    restore: (input) => call({ channel: TRASH_CHANNELS.request, input: { action: 'restore', input } }),
    purge: (input) => call({ channel: TRASH_CHANNELS.request, input: { action: 'purge', input } }),
    empty: () => call({ channel: TRASH_CHANNELS.request, input: { action: 'empty' } }),
    audit: (input) => call({ channel: TRASH_CHANNELS.request, input: { action: 'audit', input } }),
    onChanged: ({ listener }) => subscribe({ channel: TRASH_CHANNELS.changed, listener }),
  };
}

function buildActionModesBridge({ call, subscribe }: BrowserTransport): NonNullable<DifmBridge['actionModes']> {
  return {
    request: (input) => call({ channel: actionModeChannels.request, input }),
    onChanged: ({ listener }) => subscribe({ channel: actionModeChannels.changed, listener }),
  };
}

function filesBridge({ call, subscribe }: BrowserTransport): DifmBridge['files'] {
  return {
    drop: ({ files, folderId }) => call({ channel: FILES_CHANNELS.drop, input: { folderId }, files }),
    request: (input) => call({ channel: FILES_CHANNELS.request, input }),
    onChanged: ({ listener }) => subscribe({ channel: FILES_CHANNELS.changed, listener }),
  };
}

function buildCommandBridge({ call, subscribe }: BrowserTransport): DifmBridge['commands'] {
  return {
    invoke: async (input) => {
      if (input.id === 'notification.test') await requestNotificationPermission();
      // The sticky editor also saves its dirty draft on pagehide. Let that bounded write finish after unload.
      const keepalive = input.id === 'stickies.update' && stickyPatch.safeParse(input.input).data?.text !== undefined;
      return call({ channel: COMMAND_CHANNELS.invoke, input, keepalive });
    },
    state: () => call({ channel: COMMAND_CHANNELS.state }),
    answer: (input) => call({ channel: COMMAND_CHANNELS.answer, input }),
    navigate: (input) => call({ channel: COMMAND_CHANNELS.navigate, input }),
    resolveRouteAddress: (input) => call({ channel: COMMAND_CHANNELS.resolveRouteAddress, input }),
    onChanged: ({ listener }) => subscribe({ channel: COMMAND_CHANNELS.changed, listener }),
  };
}

function buildRecordingBridge({ call, subscribe, onDisconnect }: BrowserTransport & Pick<ReturnType<typeof createBrowserEvents>, 'onDisconnect'>): NonNullable<DifmBridge['recording']> {
  return {
    request: (input) => call({ channel: recordingChannels.request, input }),
    renderer: (input) => call({ channel: recordingChannels.renderer, input }),
    onCapture: (listener) => subscribe({ channel: recordingChannels.capture, listener }),
    onChanged: (listener) => {
      const off = subscribe({ channel: recordingChannels.changed, listener });
      const offLibrary = subscribe({ channel: LIBRARY_CHANNELS.changed, listener });
      return () => { off(); offLibrary(); };
    },
    onDisconnect,
  };
}

function buildBrowserBridge(transport: BrowserTransport & { token: string; onDisconnect: (listener: () => void) => () => void }): DifmBridge {
  const { call, subscribe } = transport;
  return {
    ...buildIntegrations(transport),
    ...buildRunBridges(transport),
    backups: buildBackupBridge(transport),
    setup: buildSetupBridge(transport),
    chat: buildChatBridge(transport),
    activity: { list: (input) => call({ channel: activityChannel, input }) },
    tasks: buildTasksBridge(transport),
    notes: buildNotesBridge(transport),
    library: buildLibraryBridge(transport),
    pdf: buildPdfBridge(transport),
    getAppVersion: () => call({ channel: APP_VERSION_CHANNEL }),
    sheets: { request: (input) => call({ channel: SHEETS_CHANNEL, input }) },
    audio: buildAudioBridge(transport),
    recording: buildRecordingBridge(transport),
    messaging: { list: () => call({ channel: messagingChannel, input: { action: 'list' } }), request: (input) => call({ channel: messagingChannel, input }) },
    decks: { request: (input) => call({ channel: deckChannels.request, input }), onChanged: ({ listener }) => subscribe({ channel: deckChannels.changed, listener }) },
    files: filesBridge(transport),
    views: { request: (input) => call({ channel: viewChannels.request, input }), onChanged: ({ listener }) => subscribe({ channel: viewChannels.changed, listener }) },
    trash: buildTrashBridge(transport),
    computerUse: buildComputerUseBridge(transport),
    actionModes: buildActionModesBridge(transport),
    commands: buildCommandBridge(transport),
    appData: {
      onDisplayChanged: ({ listener }) => subscribe({ channel: APP_DATA_CHANNELS.changed, listener }),
      readDisplay: (input) => call({ channel: APP_DATA_CHANNELS.readDisplay, input }),
      saveDisplay: (input) => call({ channel: APP_DATA_CHANNELS.saveDisplay, input }),
      changeSidebar: (input) => call({ channel: APP_DATA_CHANNELS.changeSidebar, input }),
      onChartsChanged: ({ listener }) => subscribe({ channel: APP_DATA_CHANNELS.chartsChanged, listener }),
      changeChart: (input) => call({ channel: APP_DATA_CHANNELS.changeChart, input }),
      listCharts: () => call({ channel: APP_DATA_CHANNELS.listCharts }),
      saveChart: (input) => call({ channel: APP_DATA_CHANNELS.saveChart, input }),
    },
    memory: {
      list: (input) => call({ channel: MEMORY_CHANNELS.list, input }),
      mutate: (input) => call({ channel: MEMORY_CHANNELS.mutate, input }),
      onChanged: ({ listener }) => subscribe({ channel: MEMORY_CHANNELS.changed, listener }),
    },
    calendar: { request: (input) => call({ channel: calendarChannel, input }), onChanged: ({ listener }) => subscribe({ channel: calendarChanged, listener }) },
    eventLinks: { request: (input) => call({ channel: eventLinkChannel, input }) },
    schedules: { request: (input) => call({ channel: scheduleChannel, input }), onChanged: ({ listener }) => subscribe({ channel: scheduleChangedChannel, listener }) },
    notifications: buildNotificationsBridge(transport),
  };
}

const browserWindows = new WeakSet<Window>();
export const hasBrowserBridge = (win: Window) => browserWindows.has(win);

export function installBrowserBridge({ win }: { win: Window }) {
  const target = win as Window & { difm?: DifmBridge };
  if (target[BRIDGE_GLOBAL]) return;
  const metadata = win.document.querySelector<HTMLMetaElement>(`meta[name="${webBridge.token}"]`);
  if (!metadata) return;
  const token = metadata.content;
  metadata.remove();
  const events = createBrowserEvents({ token });
  const bridge = buildBrowserBridge({ call: createBrowserRpc({ token, events }), subscribe: events.subscribe, onDisconnect: events.onDisconnect, token });
  Object.defineProperty(win, BRIDGE_GLOBAL, { value: bridge });
  browserWindows.add(win);
  return events.reload;
}

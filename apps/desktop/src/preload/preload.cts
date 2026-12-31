/**
 * @file Sandboxed preload: exposes the narrow `window.difm` bridge and nothing else.
 *
 * Sandboxed preloads may only `require('electron')`, so the channel and global names are repeated
 * here as literals rather than imported. `src/main/main.test.ts` fails if they drift from
 * `src/contracts/bridge.ts`. The type import is erased at compile time.
 */
import type { ChatAgUiFrame } from '../contracts/chat-ag-ui.ts';
import type { DesktopAgentSummary, DifmBridge } from '../contracts/bridge.ts';

const { contextBridge, ipcRenderer, webUtils } = require('electron') as typeof import('electron');
// `scripts/build-preload.ts` inlines this package, so the sandboxed preload still requires only `electron`.
const { exposeNativeSpeechBridge } = require('@jini-ai/voice/macos/desktop/preload') as
  typeof import('@jini-ai/voice/macos/desktop/preload');

const library: DifmBridge['library'] = {
  request: (input) => ipcRenderer.invoke('difm:library:request', input),
  drop: async ({ files, taskId }) => {
    if (!files.length || files.length > 20) throw new Error('Drop up to 20 local files at a time.');
    const filePaths = files.map((file) => webUtils.getPathForFile(file));
    if (filePaths.some((path) => !path)) throw new Error('Drop files from your computer.');
    return ipcRenderer.invoke('difm:library:drop', { filePaths, taskId });
  },
  onChanged: ({ listener }) => {
    const receive = () => listener();
    ipcRenderer.on('difm:library:changed', receive);
    return () => { ipcRenderer.removeListener('difm:library:changed', receive); };
  },
};

const notes: DifmBridge['notes'] = {
  search: (input) => ipcRenderer.invoke('difm:notes:search', input),
  get: (input) => ipcRenderer.invoke('difm:notes:get', input),
  mutate: (input) => ipcRenderer.invoke('difm:notes:mutate', input),
  links: (input) => ipcRenderer.invoke('difm:notes:links', input),
  backlinks: (input) => ipcRenderer.invoke('difm:notes:backlinks', input),
  listLibrary: (input) => ipcRenderer.invoke('difm:library:list', input),
  getDocument: (input) => ipcRenderer.invoke('difm:library:get-document', input),
  deleteDocument: (input) => ipcRenderer.invoke('difm:library:delete-document', input),
  importFile: () => ipcRenderer.invoke('difm:library:import'),
  preview: (input) => ipcRenderer.invoke('difm:library:preview', input),
  image: (input) => ipcRenderer.invoke('difm:library:image', input),
  editTaskDraft: (input) => ipcRenderer.invoke('difm:notes:edit-task-draft', input),
  inspectReview: (input) => ipcRenderer.invoke('difm:action-items:inspect', input),
  listReview: (input) => ipcRenderer.invoke('difm:action-items:list', input),
  decide: (input) => ipcRenderer.invoke('difm:action-items:decide', input),
  onChanged: ({ listener }) => {
    const receive = () => listener();
    ipcRenderer.on('difm:notes:changed', receive);
    return () => { ipcRenderer.removeListener('difm:notes:changed', receive); };
  },
};

const bridge: DifmBridge = {
  observability: (input) => ipcRenderer.invoke('difm:observability:request', input),
  notes,
  activity: { list: (input) => ipcRenderer.invoke('difm:activity:list', input) },
  library,
  sheets: { request: (input) => ipcRenderer.invoke('difm:sheets:request', input) },
  getAppVersion: () => ipcRenderer.invoke('difm:app:get-version') as Promise<string>,
  unload: { settled: (input) => ipcRenderer.send('difm:window:unload-settled', input) },
  decks: {
    request: (input) => ipcRenderer.invoke('difm:decks:request', input),
    onChanged: ({ listener }) => {
      const channel = 'difm:decks:changed';
      const receive = () => listener();
      ipcRenderer.on(channel, receive);
      return () => { ipcRenderer.removeListener(channel, receive); };
    },
  },
  files: {
    drop: async ({ files, folderId }) => {
      if (!files.length || files.length > 20) throw new Error('Drop up to 20 local files at a time.');
      const paths = files.map((file) => webUtils.getPathForFile(file));
      if (paths.some((path) => !path)) throw new Error('Drop files from your computer.');
      return ipcRenderer.invoke('difm:files:drop', { paths, folderId });
    },
    request: (input) => ipcRenderer.invoke('difm:files:request', input),
    onChanged: ({ listener }) => {
      const receive = () => listener();
      ipcRenderer.on('difm:files:changed', receive);
      return () => { ipcRenderer.removeListener('difm:files:changed', receive); };
    },
  },
  views: {
    request: (input) => ipcRenderer.invoke('difm:views:request', input),
    onChanged: ({ listener }) => {
      const receive = () => listener();
      ipcRenderer.on('difm:views:changed', receive);
      return () => { ipcRenderer.removeListener('difm:views:changed', receive); };
    },
  },
  trash: {
    list: () => ipcRenderer.invoke('difm:trash:request', { action: 'list' }),
    retention: () => ipcRenderer.invoke('difm:trash:request', { action: 'retention' }),
    setRetention: (input) => ipcRenderer.invoke('difm:trash:request', { action: 'setRetention', input }),
    restore: (input) => ipcRenderer.invoke('difm:trash:request', { action: 'restore', input }),
    purge: (input) => ipcRenderer.invoke('difm:trash:request', { action: 'purge', input }),
    empty: () => ipcRenderer.invoke('difm:trash:request', { action: 'empty' }),
    audit: (input) => ipcRenderer.invoke('difm:trash:request', { action: 'audit', input }),
    onChanged: ({ listener }) => {
      const receive = () => listener();
      ipcRenderer.on('difm:trash:changed', receive);
      return () => { ipcRenderer.removeListener('difm:trash:changed', receive); };
    },
  },
  actionModes: {
    request: (input) => ipcRenderer.invoke('difm:action-modes:request', input),
    onChanged: ({ listener }) => {
      const receive = () => listener();
      ipcRenderer.on('difm:action-modes:changed', receive);
      return () => { ipcRenderer.removeListener('difm:action-modes:changed', receive); };
    },
  },
  computerUse: {
    request: (input) => ipcRenderer.invoke('difm:computer-use:request', input),
    onChanged: ({ listener }) => {
      const receive = () => listener();
      ipcRenderer.on('difm:computer-use:changed', receive);
      return () => { ipcRenderer.removeListener('difm:computer-use:changed', receive); };
    },
  },
  commands: {
    invoke: (call) => ipcRenderer.invoke('difm:commands:invoke', call),
    state: () => ipcRenderer.invoke('difm:commands:state'),
    answer: (input) => ipcRenderer.invoke('difm:commands:answer', input),
    navigate: (input) => ipcRenderer.invoke('difm:commands:navigate', input),
    resolveRouteAddress: (hash) => ipcRenderer.invoke('difm:navigation:resolve-address', hash),
    onChanged: ({ listener }) => {
      const handler = () => listener();
      ipcRenderer.on('difm:commands:changed', handler);
      return () => { ipcRenderer.removeListener('difm:commands:changed', handler); };
    },
  },
  setup: {
    read: () => ipcRenderer.invoke('difm:setup:read'),
    engines: () => ipcRenderer.invoke('difm:setup:engines'),
    complete: () => ipcRenderer.invoke('difm:setup:complete'),
  },
  backups: {
    list: () => ipcRenderer.invoke('difm:backup:list'),
    create: (input) => ipcRenderer.invoke('difm:backup:create', input),
    schedule: (input) => ipcRenderer.invoke('difm:backup:schedule', input),
    download: (input) => ipcRenderer.invoke('difm:backup:download', input),
    restore: (input) => ipcRenderer.invoke('difm:backup:restore', input),
    cancelRestore: () => ipcRenderer.invoke('difm:backup:cancel-restore'),
    onChanged: ({ listener }) => {
      const notify = () => listener();
      ipcRenderer.on('difm:backup:changed', notify);
      return () => { ipcRenderer.removeListener('difm:backup:changed', notify); };
    },
  },
  appData: {
    onDisplayChanged: ({ listener }) => {
      const handler = () => listener();
      ipcRenderer.on('difm:app:display-changed', handler);
      return () => { ipcRenderer.removeListener('difm:app:display-changed', handler); };
    },
    readDisplay: (legacy) => ipcRenderer.invoke('difm:app:read-display', legacy),
    saveDisplay: (settings) => ipcRenderer.invoke('difm:app:save-display', settings),
    changeSidebar: (request) => ipcRenderer.invoke('difm:app:change-sidebar', request),
    onChartsChanged: ({ listener }) => {
      const channel = 'difm:app:charts-changed';
      const receive = () => listener();
      ipcRenderer.on(channel, receive);
      return () => { ipcRenderer.removeListener(channel, receive); };
    },
    changeChart: (change) => ipcRenderer.invoke('difm:app:change-chart', change),
    listCharts: () => ipcRenderer.invoke('difm:app:list-charts'),
    saveChart: (spec) => ipcRenderer.invoke('difm:app:save-chart', spec),
  },
  memory: {
    list: (input) => ipcRenderer.invoke('difm:memory:list', input),
    mutate: (input) => ipcRenderer.invoke('difm:memory:mutate', input),
    onChanged: ({ listener }) => {
      const receive = () => listener();
      ipcRenderer.on('difm:memory:changed', receive);
      return () => { ipcRenderer.removeListener('difm:memory:changed', receive); };
    },
  },
  calendar: {
    request: (input) => ipcRenderer.invoke('difm:calendar:request', input),
    onChanged: ({ listener }) => {
      const channel = 'difm:calendar:changed';
      const receive = () => listener();
      ipcRenderer.on(channel, receive);
      return () => { ipcRenderer.removeListener(channel, receive); };
    },
  },
  eventLinks: {
    request: (input) => ipcRenderer.invoke('difm:event-links:request', input),
    reveal: (input) => ipcRenderer.invoke('difm:event-links:reveal', input),
  },
  schedules: {
    request: (input) => ipcRenderer.invoke('difm:schedules:request', input),
    onChanged: ({ listener }) => {
      const channel = 'difm:schedules:changed';
      const receive = () => listener();
      ipcRenderer.on(channel, receive);
      return () => { ipcRenderer.removeListener(channel, receive); };
    },
  },
  recording: {
    request: (input) => ipcRenderer.invoke('difm:recording:request', input),
    renderer: (input) => ipcRenderer.invoke('difm:recording:renderer', input),
    onCapture: (listener) => {
      const receive = (_: Electron.IpcRendererEvent, instruction: Parameters<typeof listener>[0]) => listener(instruction);
      ipcRenderer.on('difm:recording:capture', receive);
      return () => { ipcRenderer.removeListener('difm:recording:capture', receive); };
    },
    onChanged: (listener) => {
      const receive = () => listener();
      ipcRenderer.on('difm:recording:changed', receive);
      const offLibrary = library.onChanged({ listener });
      return () => { ipcRenderer.removeListener('difm:recording:changed', receive); offLibrary(); };
    },
  },
  audio: {
    read: () => ipcRenderer.invoke('difm:audio:request', { action: 'read' }),
    save: (input) => ipcRenderer.invoke('difm:audio:request', { ...input, action: 'save' }),
    transcribe: (input) => ipcRenderer.invoke('difm:audio:request', { ...input, action: 'transcribe' }),
    synthesize: (input) => ipcRenderer.invoke('difm:audio:request', { ...input, action: 'synthesize' }),
    onChanged: ({ listener }) => {
      const channel = 'difm:audio:changed';
      const receive = () => listener();
      ipcRenderer.on(channel, receive);
      return () => { ipcRenderer.removeListener(channel, receive); };
    },
  },
  messaging: { list: () => ipcRenderer.invoke('difm:messaging:request', { action: 'list' }), request: (input) => ipcRenderer.invoke('difm:messaging:request', input) },
  phoneRuns: {
    open: (input) => ipcRenderer.invoke('difm:phone-runs:request', { action: 'open', ...input }),
    list: (input) => ipcRenderer.invoke('difm:phone-runs:request', { action: 'list', ...input }),
    detail: (input) => ipcRenderer.invoke('difm:phone-runs:request', { action: 'detail', ...input }),
    stop: (input) => ipcRenderer.invoke('difm:phone-runs:request', { action: 'stop', ...input }),
    decide: (input) => ipcRenderer.invoke('difm:phone-runs:request', { action: 'decide', ...input }),
    onChanged: ({ listener }) => {
      const receive = () => listener();
      ipcRenderer.on('difm:phone-runs:changed', receive);
      return () => { ipcRenderer.removeListener('difm:phone-runs:changed', receive); };
    },
  },
  notifications: {
    request: (input) => ipcRenderer.invoke('difm:notifications:request', input),
    onChanged: ({ listener }) => {
      const channel = 'difm:notifications:changed';
      const receive = () => listener();
      ipcRenderer.on(channel, receive);
      return () => { ipcRenderer.removeListener(channel, receive); };
    },
  },
  pdf: {
    signing: {
      state: (input) => ipcRenderer.invoke('difm:pdf:sign-state', input),
      detect: (input) => ipcRenderer.invoke('difm:pdf:sign-detect', input),
      update: (input) => ipcRenderer.invoke('difm:pdf:sign-update', input),
      adopt: (input) => ipcRenderer.invoke('difm:pdf:sign-adopt', input),
      finish: (input) => ipcRenderer.invoke('difm:pdf:sign-finish', input),
    },
    list: (input) => ipcRenderer.invoke('difm:pdf:list', input),
    onChanged: ({ listener }) => {
      const receive = () => listener();
      ipcRenderer.on('difm:pdf:changed', receive);
      return () => { ipcRenderer.removeListener('difm:pdf:changed', receive); };
    },
    import: (input) => ipcRenderer.invoke('difm:pdf:import', input),
    read: (input) => ipcRenderer.invoke('difm:pdf:read', input),
    open: (input) => ipcRenderer.invoke('difm:pdf:open', input),
    find: (input) => ipcRenderer.invoke('difm:pdf:find', input),
    view: (input) => ipcRenderer.invoke('difm:pdf:view', input),
    viewState: (input) => ipcRenderer.invoke('difm:pdf:view-state', input),
    onViewChanged: ({ listener }) => {
      const receive = () => listener();
      ipcRenderer.on('difm:pdf:view-changed', receive);
      return () => { ipcRenderer.removeListener('difm:pdf:view-changed', receive); };
    },
    startSigning: (input) => ipcRenderer.invoke('difm:pdf:sign-start', input),
    share: (input) => ipcRenderer.invoke('difm:pdf:share', input),
    rename: (input) => ipcRenderer.invoke('difm:pdf:rename', input),
    preview: (input) => ipcRenderer.invoke('difm:pdf:preview', input),
    save: (input) => ipcRenderer.invoke('difm:pdf:save', input),
    loadAsset: (input) => ipcRenderer.invoke('difm:pdf:load-asset', input),
  },
  tasks: {
    open: (input) => ipcRenderer.invoke('difm:tasks:open', input),
    list: (input) => ipcRenderer.invoke('difm:tasks:list', input),
    types: () => ipcRenderer.invoke('difm:tasks:types'),
    detail: (input) => ipcRenderer.invoke('difm:tasks:detail', input),
    remove: (input) => ipcRenderer.invoke('difm:tasks:delete', input),
    create: (input) => ipcRenderer.invoke('difm:tasks:create', input),
    update: (input) => ipcRenderer.invoke('difm:tasks:update', input),
    step: (input) => ipcRenderer.invoke('difm:tasks:step', input),
    approve: (input) => ipcRenderer.invoke('difm:tasks:approve', input),
    execute: (input) => ipcRenderer.invoke('difm:tasks:execute', input),
    references: (input) => ipcRenderer.invoke('difm:tasks:references', input),
    saveReference: (input) => ipcRenderer.invoke('difm:tasks:save-reference', input),
    previewTracker: (input) => ipcRenderer.invoke('difm:tasks:preview-tracker', input),
    confirmTracker: (input) => ipcRenderer.invoke('difm:tasks:confirm-tracker', input),
    onChanged: ({ listener }) => {
      const receive = () => listener();
      ipcRenderer.on('difm:tasks:changed', receive);
      return () => { ipcRenderer.removeListener('difm:tasks:changed', receive); };
    },
  },
  apiKeys: {
    open: () => ipcRenderer.invoke('difm:api-keys:open'),
    list: () => ipcRenderer.invoke('difm:api-keys:request', { action: 'list' }),
    update: (input) => ipcRenderer.invoke('difm:api-keys:request', input),
    test: (input) => ipcRenderer.invoke('difm:api-keys:request', { ...input, action: 'test' }),
    onOpen: ({ listener }) => {
      const receive = () => listener();
      ipcRenderer.on('difm:api-keys:open', receive);
      return () => { ipcRenderer.removeListener('difm:api-keys:open', receive); };
    },
  },
  skills: {
    request: (input) => ipcRenderer.invoke('difm:skills:request', input),
    onChanged: ({ listener }) => {
      const relay = () => listener();
      ipcRenderer.on('difm:skills:changed', relay);
      return () => { ipcRenderer.removeListener('difm:skills:changed', relay); };
    },
  },
  logins: {
    request: (input) => ipcRenderer.invoke('difm:logins:request', input),
    subscribe: (listener) => {
      const receive = () => listener();
      ipcRenderer.on('difm:logins:changed', receive);
      return () => { ipcRenderer.removeListener('difm:logins:changed', receive); };
    },
  },
  secrets: {
    list: () => ipcRenderer.invoke('difm:secrets:list'),
    create: (input) => ipcRenderer.invoke('difm:secrets:create', input),
    rotate: (input) => ipcRenderer.invoke('difm:secrets:rotate', input),
    delete: (input) => ipcRenderer.invoke('difm:secrets:delete', input),
    answer: (input) => ipcRenderer.invoke('difm:secrets:answer', input),
    cardStatus: (input) => ipcRenderer.invoke('difm:secrets:card-status', input),
  },
  plugins: {
    skillCatalog: (input) => ipcRenderer.invoke('difm:skills:catalog', input),
    importSkill: (input) => ipcRenderer.invoke('difm:skills:import', input),
    enableSkill: (input) => ipcRenderer.invoke('difm:skills:enable', input),
    previewBundled: (input) => ipcRenderer.invoke('difm:plugins:preview-bundled', input),
    searchCatalog: (input) => ipcRenderer.invoke('difm:plugins:search', input),
    onChanged: ({ listener }) => {
      const handler = () => listener();
      ipcRenderer.on('difm:plugins:changed', handler);
      return () => { ipcRenderer.removeListener('difm:plugins:changed', handler); };
    },
    list: () => ipcRenderer.invoke('difm:plugins:list'),
    preview: (input) => ipcRenderer.invoke('difm:plugins:preview', input),
    layers: (input) => ipcRenderer.invoke('difm:plugins:layers', input),
    saveNotes: (input) => ipcRenderer.invoke('difm:plugins:save-notes', input),
    saveImprovement: (input) => ipcRenderer.invoke('difm:plugins:save-improvement', input),
    removeImprovement: (input) => ipcRenderer.invoke('difm:plugins:remove-improvement', input),
    remove: (input) => ipcRenderer.invoke('difm:plugins:remove', input),
    purge: (input) => ipcRenderer.invoke('difm:plugins:purge', input),
    install: (input) => ipcRenderer.invoke('difm:plugins:install', input),
    toggle: (input) => ipcRenderer.invoke('difm:plugins:toggle', input),
    file: (input) => ipcRenderer.invoke('difm:plugins:file', input),
    connect: (input) => ipcRenderer.invoke('difm:plugins:connect', input),
    controlSettings: (input) => ipcRenderer.invoke('difm:plugins:control-settings', input),
  },
  mcp: {
    list: () => ipcRenderer.invoke('difm:mcp:list'),
    add: (input) => ipcRenderer.invoke('difm:mcp:add', input),
    check: (input) => ipcRenderer.invoke('difm:mcp:check', input),
    credential: (input) => ipcRenderer.invoke('difm:mcp:credential', input),
    remove: (input) => ipcRenderer.invoke('difm:mcp:remove', input),
  },
  chat: {
    approvals: {
      recordDecision: (input) => ipcRenderer.invoke('difm:chat:answer-approval', input),
      readPending: () => ipcRenderer.invoke('difm:chat:pending-approval'),
      onChanged: ({ listener }) => {
        ipcRenderer.on('difm:chat:approval-changed', listener);
        return () => { ipcRenderer.removeListener('difm:chat:approval-changed', listener); };
      },
    },
    redact: (text) => ipcRenderer.invoke('difm:chat:redact', text),
    excludeAgentPlugins: (input) => ipcRenderer.invoke('difm:chat:agent-plugin-exclusions', input),
    openPublicLink: (input) => ipcRenderer.invoke('difm:chat:open-public-link', input),
    files: {
      upload: (input) => ipcRenderer.invoke('difm:chat:upload-files', input),
      resolve: (input) => ipcRenderer.invoke('difm:chat:resolve-files', input),
      references: (input) => ipcRenderer.invoke('difm:chat:references', input),
      saveReferences: (input) => ipcRenderer.invoke('difm:chat:save-references', input),
    },
    agUiIpc: {
      start: (input) => ipcRenderer.invoke('difm:chat:start', input),
      detach: (input) => ipcRenderer.invoke('difm:chat:detach', input),
      onEvent: ({ listener }) => {
        const receive = (_event: Electron.IpcRendererEvent, frame: ChatAgUiFrame) => listener(frame);
        ipcRenderer.on('difm:chat:event', receive);
        return () => { ipcRenderer.removeListener('difm:chat:event', receive); };
      },
    },
    stop: (input) => ipcRenderer.invoke('difm:chat:stop', input),
    liveDocument: (input) => ipcRenderer.invoke('difm:chat:live-document', input),
    listAgents: () => ipcRenderer.invoke('difm:chat:inventory'),
    rescanAgents: () => ipcRenderer.invoke('difm:chat:rescan-agents'),
    onAgentsChanged: ({ listener }) => {
      const receive = (_event: Electron.IpcRendererEvent, agents: DesktopAgentSummary[]) => listener(agents);
      ipcRenderer.on('difm:chat:inventory-changed', receive);
      return () => { ipcRenderer.removeListener('difm:chat:inventory-changed', receive); };
    },
    readSelection: () => ipcRenderer.invoke('difm:chat:read-selection'),
    onSelectionChanged: ({ listener }) => {
      ipcRenderer.on('difm:chat:selection-changed', listener);
      return () => { ipcRenderer.removeListener('difm:chat:selection-changed', listener); };
    },
    saveSelection: (input) => ipcRenderer.invoke('difm:chat:save-selection', input),
    history: {
      search: (input) => ipcRenderer.invoke('difm:chat:search', input),
      list: () => ipcRenderer.invoke('difm:chat:list-conversations'),
      create: () => ipcRenderer.invoke('difm:chat:create-conversation'),
      load: (input) => ipcRenderer.invoke('difm:chat:load-conversation', input),
      rename: (input) => ipcRenderer.invoke('difm:chat:rename-conversation', input),
      remove: (input) => ipcRenderer.invoke('difm:chat:delete-conversation', input),
      onChanged: ({ listener }) => {
        const receive = () => listener();
        ipcRenderer.on('difm:chat:history-changed', receive);
        return () => { ipcRenderer.removeListener('difm:chat:history-changed', receive); };
      },
    },
  },
};

contextBridge.exposeInMainWorld('difm', bridge);
// The page uses macOS recognition where this exists, and the browser's recognizer everywhere else.
if (process.platform === 'darwin') exposeNativeSpeechBridge({ globalName: 'difmSpeech', channelNamespace: 'difm:speech' });

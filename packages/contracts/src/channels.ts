/** IPC channel answering with the app's version string. */
export const APP_VERSION_CHANNEL = 'difm:app:get-version';

/** Global the preload installs on `window` (via `contextBridge.exposeInMainWorld`). */
export const BRIDGE_GLOBAL = 'difm';

export const CHAT_CHANNELS = {
  start: 'difm:chat:start',
  redact: 'difm:chat:redact',
  stop: 'difm:chat:stop',
  liveDocument: 'difm:chat:live-document',
  detach: 'difm:chat:detach',
  event: 'difm:chat:event',
  inventory: 'difm:chat:inventory',
  inventoryChanged: 'difm:chat:inventory-changed',
  rescan: 'difm:chat:rescan-agents',
  readSelection: 'difm:chat:read-selection',
  saveSelection: 'difm:chat:save-selection',
  listConversations: 'difm:chat:list-conversations',
  createConversation: 'difm:chat:create-conversation',
  loadConversation: 'difm:chat:load-conversation',
  renameConversation: 'difm:chat:rename-conversation',
  deleteConversation: 'difm:chat:delete-conversation',
  historyChanged: 'difm:chat:history-changed',
  agentPluginExclusions: 'difm:chat:agent-plugin-exclusions',
} as const;

export const COMMAND_CHANNELS = {
  state: 'difm:commands:state',
  invoke: 'difm:commands:invoke',
  answer: 'difm:commands:answer',
  changed: 'difm:commands:changed',
  navigate: 'difm:commands:navigate',
  resolveRouteAddress: 'difm:navigation:resolve-address',
} as const;

export type PageHistoryDirection = 'back' | 'forward';
export type PageNavigation = { id: string } & ({ page: string } | { direction: PageHistoryDirection; fallbackPage?: string } | { reload: true });

export const TASK_CHANNELS = {
  delete: 'difm:tasks:delete',
  list: 'difm:tasks:list', types: 'difm:tasks:types', detail: 'difm:tasks:detail',
  create: 'difm:tasks:create', update: 'difm:tasks:update', step: 'difm:tasks:step',
  approve: 'difm:tasks:approve', references: 'difm:tasks:references', saveReference: 'difm:tasks:save-reference',
  changed: 'difm:tasks:changed',
  previewTracker: 'difm:tasks:preview-tracker', confirmTracker: 'difm:tasks:confirm-tracker',
} as const;

export const MAX_CHAT_PROMPT_LENGTH = 64_000;
export const maxLibraryImportFiles = 40;
export const maxPdfOpenFiles = 20;

import { scheduleChangedChannel, agentSelectionChanged, type LibraryItem } from '@difm/contracts';
import { type DesktopRegistry } from '../../commands/service.ts';
import { type ChatVaultKeys as FastApiKeys } from './vault-chat.ts';
import type { IpcMainInvokeEvent } from 'electron';
import { wireDesktopNotes } from './notes-office.ts';
import type { TaskService } from './tasks-persistence.ts';
import { registerTaskReferences, registerTodoImport, supportsTaskRuns } from '@difm/tasks/tools';
import { bindTrackerFile, bindTrackerImport, readTodoTable } from '@difm/tasks/adapters';
import { visibleItem } from '@difm/library-media/tools';
import { registerTaskRunnerIpc } from './tasks-ipc.ts';
import { bindGoals } from './goals.ts';
import { createPluginPackages } from './extensions-adapters.ts';
import { bindDesktopMcp } from '../../desktop-mcp-wiring.ts';
import { createAgentSelectionStore, readAgentSelection } from '../../desktop-agent-selection.ts';
import { startDesktopInventory } from '../../desktop-inventory-cache.ts';
import { startDesktopLibrary } from './library-resources.ts';
import { mountTasks, openEventLinks } from '../slices/tasks.ts';
import { registerAgentPickerCommands } from '@difm/chat/tools';
import type { ServicePorts } from '../ports.ts';
import { workspaceFileGrants } from '../../workspace-files.ts';

export function bindTasksChat({ userData, browserUrl, env, registry, ipcMain, publishChange, diagnostics, assertSender, tasks, packages, mcp, ready, selection, inventory, library, notes, navigate, fastApi, db, notifications, locale }:
  { locale: () => string; db: Parameters<typeof bindGoals>[0]['db']; notifications: Parameters<typeof bindGoals>[0]['notifications']; tasks: TaskService; packages: ReturnType<typeof createPluginPackages>; mcp: ReturnType<typeof bindDesktopMcp>; fastApi: FastApiKeys } &
  Pick<ServicePorts, 'userData' | 'browserUrl' | 'env' | 'ipcMain' | 'publishChange' | 'diagnostics'> & {
    registry: DesktopRegistry; assertSender: (input: { event: IpcMainInvokeEvent }) => void; ready: Parameters<typeof registerTaskRunnerIpc>[0]['ready'];
    selection: ReturnType<typeof createAgentSelectionStore>; inventory: ReturnType<typeof startDesktopInventory>;
    library: Awaited<ReturnType<typeof startDesktopLibrary>>; notes: ReturnType<typeof wireDesktopNotes>; navigate: (href: string) => void;
  }) {
  mountTasks({ ipcMain, assertSender, registry, tasks, navigate, notes });
  const goals = bindGoals({ db, registry, tasks, publishChange, notifications, report: diagnostics?.record });
  const drainTasks = registerTaskRunnerIpc({ registry, ipcMain, tasks, packages, ready, report: diagnostics?.record, available: inventory.available, listAgents: () => inventory.listAgents({ rescan: false }), locale, selected: selection.readCli, validateSelection: (input) => readAgentSelection({ input }), assertSender, onStart: goals.onStart, afterRun: goals.afterRun, exposeContinue: goals.exposeContinue });
  const tracker = bindTrackerImport({ tasks, packages, call: mcp.callPlugin });
  registerTodoImport({ registry, tasks, readTodoTable, read: async (reference, { chatScope }) => {
    const chatId = chatScope?.libraryChatId;
    if (!chatId) throw new Error('Use a Library reference from chat or paste the task list.');
    const item = visibleItem({ library: library.library, reference, chatId, approved: workspaceFileGrants(chatScope) });
    const bytes = await library.files.read({ ...item, limit: item.size });
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } });
  const readTracker = bindTrackerFile<LibraryItem>({ read: library.files.read, find: (input) => visibleItem({ ...input, library: library.library }) });
  registerTaskReferences({ registry, tasks, tracker, readTracker: (reference, { chatScope }) =>
    readTracker(reference, { chatId: chatScope?.libraryChatId, approved: workspaceFileGrants(chatScope) }) });
  registerAgentPickerCommands({ registry, supportsTaskRuns, listAgents: inventory.listAgents, ...selection, validate: (input) => readAgentSelection({ input }),
    fastModelAvailable: fastApi.supports, changed: () => publishChange({ channel: agentSelectionChanged }) });
  const eventLinks = openEventLinks({ db, tasks, userData, diagnostics, report: diagnostics?.record, configuredPort: env['DIFM_EVENT_LINK_PORT'], registry, nativeReveal: browserUrl === undefined, ipc: { ipcMain, assertSender },
    changed: () => publishChange({ channel: scheduleChangedChannel }) });
  return { tracker, drainTasks, goals, eventLinks };
}

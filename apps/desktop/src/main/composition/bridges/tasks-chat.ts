import { agentSelectionChanged } from '../../../features/tasks-run/contracts/index.ts';
import { type DesktopRegistry } from '../../commands/service.ts';
import { type ChatVaultKeys as FastApiKeys } from './vault-chat.ts';
import type { IpcMainInvokeEvent } from 'electron';
import { wireDesktopNotes } from './notes-office.ts';
import { type TaskService } from '../../tasks/service.ts';
import { registerTaskReferences, registerTaskRunnerIpc, supportsTaskRuns } from '../../../features/tasks-run/main/index.ts';
import { bindTrackerImport, readTrackerFile } from '../../tasks/tracker.ts';
import { createPluginPackages } from '../../plugins/packages.ts';
import { bindDesktopMcp } from '../../desktop-mcp-wiring.ts';
import { type DesktopChat } from '../../desktop-chat-main.ts';
import { createAgentSelectionStore, readAgentSelection } from '../../desktop-agent-selection.ts';
import { startDesktopInventory } from '../../desktop-inventory-cache.ts';
import { startDesktopLibrary } from './library-resources.ts';
import { mountTasks } from '../slices/tasks.ts';
import { registerAgentPickerCommands } from '@difm/chat/tools';
import type { ServicePorts } from '../ports.ts';

export function bindTasksChat({ registry, ipcMain, publishChange, diagnostics, assertSender, tasks, packages, mcp, ready, selection, inventory, library, notes, navigate, fastApi }:
  { tasks: TaskService; packages: ReturnType<typeof createPluginPackages>; mcp: ReturnType<typeof bindDesktopMcp>; fastApi: FastApiKeys } &
  Pick<ServicePorts, 'ipcMain' | 'publishChange' | 'diagnostics'> & {
    registry: DesktopRegistry; assertSender: (input: { event: IpcMainInvokeEvent }) => void; ready: Promise<DesktopChat>;
    selection: ReturnType<typeof createAgentSelectionStore>; inventory: ReturnType<typeof startDesktopInventory>;
    library: Awaited<ReturnType<typeof startDesktopLibrary>>; notes: ReturnType<typeof wireDesktopNotes>; navigate: (href: string) => void;
  }) {
  mountTasks({ ipcMain, assertSender, registry, tasks, navigate, notes });
  const drainTasks = registerTaskRunnerIpc({ registry, ipcMain, tasks, packages, ready, report: diagnostics?.record, available: inventory.available, selected: selection.readCli, validateSelection: (input) => readAgentSelection({ input }), assertSender });
  const tracker = bindTrackerImport({ tasks, packages, call: mcp.callPlugin });
  registerTaskReferences({ registry, tasks, tracker, readTracker: (reference, caller) => readTrackerFile(library, reference, caller) });
  registerAgentPickerCommands({ registry, supportsTaskRuns, listAgents: inventory.listAgents, ...selection, validate: (input) => readAgentSelection({ input }),
    fastModelAvailable: fastApi.supports, changed: () => publishChange({ channel: agentSelectionChanged }) });
  return { tracker, drainTasks };
}

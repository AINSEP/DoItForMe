import type { DatabaseDiagnostics } from '../../desktop-database.ts';
import { mountEventLinkSettings } from '../bridges/task-event-settings.ts';
import { bindTaskEventLinks } from '../bridges/task-event-links.ts';
import { bindEventLinkVault } from '../bridges/vault-event-links.ts';
import { buildTaskTools, buildTaskRunTools, registerTaskEdit, registerActionItemCommands, registerTaskDraftCommands } from '@difm/tasks/tools';
import type { ChatScopeReader, TaskInvocationScope } from '@difm/contracts';
import { registerPageControls } from '../../commands/page-controls.ts';
import { type DesktopCommands } from '../../commands/service.ts';
import type { ActionReview, TaskService } from '../bridges/tasks-persistence.ts';
import { registerTaskNavigationIpc } from '../bridges/tasks-ipc.ts';

export function bindTasks({ commands, tasks }: { commands: DesktopCommands; tasks: TaskService }) {
  const { registry } = commands;
  registerPageControls(registry);
  registerTaskEdit({ registry, tasks });
  return { commands, registry };
}

export function mountTasks({ ipcMain, assertSender, registry, tasks, navigate, notes }: Parameters<typeof registerTaskNavigationIpc>[0] & {
  notes: { actionItems: { review: ActionReview; enabled: () => boolean } };
}) {
  registerTaskNavigationIpc({ ipcMain, assertSender, registry, tasks, navigate });
  registerTaskDraftCommands({ registry, tasks });
  registerActionItemCommands({ registry, ...notes.actionItems });
}

export function taskCommands({ tasks, packages, scopeOf, stop }: Pick<Parameters<typeof buildTaskRunTools>[0], 'tasks' | 'packages' | 'stop'> & {
  scopeOf: ChatScopeReader<Pick<TaskInvocationScope, 'task'>>;
}) {
  return [...buildTaskTools({ tasks }), ...buildTaskRunTools({ tasks, packages, stop, taskScope: (input) => scopeOf(input)?.task })];
}

export { bindTasks as bindCommands };

export function openEventLinks({ userData, ipc, registry, nativeReveal, diagnostics, ...ports }: Omit<Parameters<typeof bindTaskEventLinks>[0], 'secrets'> & {
  userData: string; nativeReveal: boolean; diagnostics?: DatabaseDiagnostics; ipc: Parameters<typeof mountEventLinkSettings>[0]['ipc']; registry: Parameters<typeof mountEventLinkSettings>[0]['registry'];
}) {
  const vault = bindEventLinkVault({ userData, diagnostics });
  try {
    const runtime = bindTaskEventLinks({ ...ports, secrets: vault.keys });
    mountEventLinkSettings({ ipc, registry, tasks: ports.tasks, runtime, vault, changed: ports.changed, nativeReveal });
    return { close: async () => { try { await runtime.close(); } finally { vault.close(); } } };
  } catch (error) {
    vault.close();
    throw error;
  }
}

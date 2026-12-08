import { buildTaskTools } from '../../tasks/tools.ts';
import { buildTaskRunTools } from '../../task-runner-tools.ts';
import type { DesktopRunScope } from '../../desktop-agent-turn-policy.ts';
import { registerPageControls } from '../../commands/page-controls.ts';
import { type DesktopCommands } from '../../commands/service.ts';
import { registerTaskEdit } from '../../commands/edits.ts';
import type { ActionReview } from '../bridges/tasks-persistence.ts';
import { type TaskService } from '../../tasks/service.ts';
import { registerActionItemCommands, registerTaskDraftCommands } from '@difm/tasks/tools';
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
  scopeOf: (input: { runId: string }) => DesktopRunScope | null;
}) {
  return [...buildTaskTools({ tasks }), ...buildTaskRunTools({ tasks, packages, stop, taskScope: (input) => scopeOf(input)?.task })];
}

export { bindTasks as bindCommands };

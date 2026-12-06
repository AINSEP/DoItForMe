import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { taskHash, taskOpenChannel, taskOpenInput } from '../contracts/index.ts';
import { registerAction, emptyInput } from '../../../main/commands/actions.ts';
import { userCall, type DesktopRegistry } from '../../../main/commands/service.ts';
import type { TaskService } from '../../../main/tasks/service.ts';

export function registerTaskNavigation({ ipcMain, assertSender, registry, tasks, navigate }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  registry: DesktopRegistry; tasks: TaskService; navigate: (href: string) => void;
}) {
  registerAction(registry, { id: 'task.open', description: 'Open a task, All Tasks, a task type page, the Inbox, reference data, or the Stickies board (panel: stickies, optional stickyId from stickies.list). Set status, type filter, List or Board layout, and offset for the requested page (50 tasks per list page).',
    input: taskOpenInput, risk: 'local-reversible', apply: (input, caller) => {
      const { actor } = caller;
      if (input.typeId) {
        if (actor === 'agent') tasks.types.requireEnabled({ id: input.typeId });
        else tasks.types.get({ id: input.typeId });
      }
      if (input.id) tasks.typeFor({ id: input.id, actor });
      const href = taskHash(input);
      if (actor === 'agent') navigate(href);
      return { href };
    } });
  registerAction(registry, { id: 'task.context', description: 'Read the Tasks or Inbox page, active filters, selected task, and its latest run and review at the start of this desktop turn.',
    input: emptyInput, risk: 'read', apply: (_, { chatScope }) => {
      const workspace = chatScope?.workspace;
      if (!workspace || !['tasks', 'task-type', 'work-inbox'].includes(workspace.page)) return { page: workspace?.page ?? null };
      if (!workspace.recordId || workspace.phoneRunId) return workspace;
      tasks.typeFor({ id: workspace.recordId, actor: 'agent' });
      return { ...workspace, ...tasks.runner.view({ id: workspace.recordId }) };
    } });
  ipcMain.handle(taskOpenChannel, (event, input: unknown) => {
    assertSender({ event });
    return registry.invoke('task.open', input, userCall());
  });
}

import { registerPageControls } from '../../commands/page-controls.ts';
import { type DesktopCommands } from '../../commands/service.ts';
import { registerTaskEdit } from '../../commands/edits.ts';
import { wireDesktopNotes } from '../../notes-wiring.ts';
import { type TaskService } from '../../tasks/service.ts';
import { registerActionItemCommands, registerTaskDraftCommands, registerTaskNavigation } from '../../../features/tasks-run/main/index.ts';

export function bindCommands({ commands, tasks }: { commands: DesktopCommands; tasks: TaskService }) {
  const { registry } = commands;
  registerPageControls(registry);
  registerTaskEdit({ registry, tasks });
  return { commands, registry };
}

export function mountTasks({ ipcMain, assertSender, registry, tasks, navigate, notes }: Parameters<typeof registerTaskNavigation>[0] & {
  notes: Pick<ReturnType<typeof wireDesktopNotes>, 'actionItems'>;
}) {
  registerTaskNavigation({ ipcMain, assertSender, registry, tasks, navigate });
  registerTaskDraftCommands({ registry, tasks });
  registerActionItemCommands({ registry, ...notes.actionItems });
}

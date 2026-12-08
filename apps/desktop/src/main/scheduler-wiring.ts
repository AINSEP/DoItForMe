import { registerScheduleCatalog } from '@difm/tasks/tools';
import { scheduleAction, scheduleChannel } from '@difm/contracts';
import { userCall, type DesktopCommands } from './commands/service.ts';
import { moveToTrashReview } from './trash/ipc.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { createDesktopSchedules } from './composition/bridges/tasks-schedules.ts';

export { createDesktopSchedules } from './composition/bridges/tasks-schedules.ts';
type Schedules = ReturnType<typeof createDesktopSchedules>;

export function registerScheduleIpc({ ipcMain, schedules, assertSender, commands }: {
  ipcMain: Pick<IpcMain, 'handle'>; schedules: Schedules; commands: DesktopCommands; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { registry } = commands;
  registerScheduleCatalog(schedules, { registry, navigate: commands.navigate, watchTrashPreview: (title) => moveToTrashReview('watch', title) });
  ipcMain.handle(scheduleChannel, (event, raw: unknown) => {
    assertSender({ event });
    const request = scheduleAction.parse(raw);
    const caller = userCall();
    if (request.action === 'confirm') {
      const proposal = schedules.proposals.list().find(({ id }) => id === request.id);
      if (!proposal) throw new Error('This schedule proposal expired.');
      return registry.invoke('schedule.confirm', { ...request, input: proposal.input }, caller);
    }
    const { action, ...input } = request;
    if (action === 'list') return registry.invoke('schedule.overview', input, caller);
    if (action === 'dismiss') return registry.invoke('schedule.dismiss', request, caller);
    if (action === 'save') return registry.invoke(request.id ? 'schedule.update' : 'schedule.create', request.id ? input : { input: request.input }, caller);
    const changes = { 'retry-delivery': 'retryDelivery', 'open-run': 'openRun', pause: 'setPaused' } as const;
    return registry.invoke('schedule.' + (action in changes ? changes[action as keyof typeof changes] : action), input, caller);
  });
}

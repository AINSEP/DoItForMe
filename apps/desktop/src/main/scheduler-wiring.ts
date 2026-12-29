import { createCheckedIpc } from './composition/transport/handle-ipc.ts';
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
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  const { registry } = commands;
  registerScheduleCatalog(schedules, { registry, navigate: commands.navigate, watchTrashPreview: (title) => moveToTrashReview('watch', title) });
  ipc.handleIpc(scheduleChannel, (raw) => {
    const request = scheduleAction.parse(raw);
    const caller = userCall();
    if (request.action === 'confirm') {
      return registry.invoke('schedule.confirm', { ...request, input: scheduleProposalInput(schedules, request.id) }, caller);
    }
    const { action, ...input } = request;
    if (action === 'list') return registry.invoke('schedule.overview', input, caller);
    if (action === 'dismiss') return registry.invoke('schedule.dismiss', request, caller);
    if (action === 'save') return registry.invoke(request.id ? 'schedule.update' : 'schedule.create', request.id ? input : { input: request.input }, caller);
    // recipes and previewRecipe already match their command names.
    const changes = { 'retry-delivery': 'retryDelivery', 'open-run': 'openRun', pause: 'setPaused',
      'allow-approval': 'allowApproval', 'remove-approval': 'removeApproval', 'dismiss-approval': 'dismissApproval', 'approval-content': 'setApprovalContent' } as const;
    return registry.invoke('schedule.' + (action in changes ? changes[action as keyof typeof changes] : action), input, caller);
  });
}

function scheduleProposalInput(schedules: Schedules, proposalId: string) {
  const proposal = schedules.proposals.list().find(({ id }) => id === proposalId);
  if (!proposal) throw new Error('This schedule proposal expired.');
  return proposal.input;
}

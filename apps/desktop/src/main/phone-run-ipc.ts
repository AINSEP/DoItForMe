import { registerAction } from './commands/actions.ts';
import { userCall, type DesktopRegistry } from './commands/service.ts';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { phoneRunRequest, phoneRunsChannel } from '../contracts/phone-runs.ts';
import type { bindPhoneChat } from './phone-chat.ts';
import type { PhoneRunStore } from './phone-run-store.ts';

export function registerPhoneRunIpc({ registry, ipcMain, assertSender, store, incoming }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  registry: DesktopRegistry; store: PhoneRunStore; incoming: ReturnType<typeof bindPhoneChat>;
}) {
  const apply = (request: ReturnType<typeof phoneRunRequest.parse>) => {
    switch (request.action) {
      case 'list': return store.list(request.before);
      case 'detail': return store.detail(request.id);
      case 'stop': return incoming.stopRun(request.id);
      case 'decide': return incoming.reviews.decide({ id: request.approvalId, runId: request.id, decision: request.decision });
    }
  };
  for (const input of phoneRunRequest.options) {
    const action = input.shape.action.value;
    registerAction(registry, { id: 'phone.' + action, description: 'Read or manage a paired phone run.', input,
      risk: action === 'list' || action === 'detail' ? 'read' : 'local-reversible', uiOnly: true, apply });
  }
  ipcMain.handle(phoneRunsChannel, (event, raw: unknown) => {
    assertSender({ event });
    const request = phoneRunRequest.parse(raw);
    return registry.invoke('phone.' + request.action, request, userCall());
  });
}

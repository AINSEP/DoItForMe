import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { phoneRunRequest, phoneRunsChannel } from '../contracts/phone-runs.ts';
import type { bindIncomingChat } from './messaging-chat.ts';
import type { PhoneRunStore } from './phone-run-store.ts';

export function registerPhoneRunIpc({ ipcMain, assertSender, store, incoming }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  store: PhoneRunStore; incoming: ReturnType<typeof bindIncomingChat>;
}) {
  ipcMain.handle(phoneRunsChannel, (event, raw: unknown) => {
    assertSender({ event });
    const request = phoneRunRequest.parse(raw);
    switch (request.action) {
      case 'list': return store.list(request.before);
      case 'detail': return store.detail(request.id);
      case 'stop': return incoming.stopRun(request.id);
      case 'decide': return incoming.reviews.decide({ id: request.approvalId, runId: request.id, decision: request.decision });
    }
  });
}

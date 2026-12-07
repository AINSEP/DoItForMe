import { phoneRunRequest, phoneRunsChannel } from '@difm/contracts';
import { registerPhoneRunCommands } from '@difm/chat/tools';
import { userCall, type DesktopRegistry } from '../../commands/service.ts';
import { createCheckedIpc } from './handle-ipc.ts';

export function registerPhoneRunIpc({ registry, ipcMain, assertSender, ...ports }:
  Omit<Parameters<typeof registerPhoneRunCommands>[0], 'registry'> &
  Parameters<typeof createCheckedIpc>[0] & { registry: DesktopRegistry }) {
  registerPhoneRunCommands({ registry, ...ports });
  createCheckedIpc({ ipcMain, assertSender }).handlePort(phoneRunsChannel, phoneRunRequest, ({ action, ...request }) =>
    registry.invoke('phone.' + action, request, userCall()));
}

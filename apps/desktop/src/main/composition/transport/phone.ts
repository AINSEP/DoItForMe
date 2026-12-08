import type { z } from 'zod';
import { phoneRunRequest, phoneRunsChannel } from '@difm/contracts';
import { registerPhoneRunCommands } from '@difm/chat/tools';
import { userCall, type DesktopRegistry } from '../../commands/service.ts';
import { createCheckedIpc } from './handle-ipc.ts';

export const phoneCommandAliases = {
  list: 'phone.list', detail: 'phone.detail', open: 'phone.open', stop: 'phone.stop', decide: 'phone.decide',
} as const satisfies Record<z.output<typeof phoneRunRequest>['action'], string>;

export function registerPhoneRunIpc({ registry, ipcMain, assertSender, ...ports }:
  Omit<Parameters<typeof registerPhoneRunCommands>[0], 'registry'> &
  Parameters<typeof createCheckedIpc>[0] & { registry: DesktopRegistry }) {
  registerPhoneRunCommands({ registry, ...ports });
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  ipc.handlePort(phoneRunsChannel, phoneRunRequest, ({ action, ...request }) =>
    registry.invoke(phoneCommandAliases[action], request, userCall()));
}

import type { IpcMain } from 'electron';
import { z } from 'zod';
import { COMMAND_CHANNELS } from '@difm/contracts';
import { createRouteAddresses, type RouteAddresses } from '../../route-addresses.ts';
import type { AssertSender } from './handle-ipc.ts';

const routeHash = z.string().max(8192).regex(/^#?\//u);

function registerRouteAddressIpc({ ipcMain, assertSender, addresses }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: AssertSender; addresses: RouteAddresses;
}) {
  ipcMain.handle(COMMAND_CHANNELS.resolveRouteAddress, (event, raw: unknown) => {
    assertSender({ event });
    return addresses.translate(routeHash.parse(raw));
  });
}

export async function wireRouteAddresses({ commands, ipcMain, assertSender, ...storage }: Parameters<typeof createRouteAddresses>[0] &
  Omit<Parameters<typeof registerRouteAddressIpc>[0], 'addresses'> & { commands: { setRouteAddresses: (value: RouteAddresses) => void } }) {
  const addresses = await createRouteAddresses(storage);
  commands.setRouteAddresses(addresses);
  registerRouteAddressIpc({ ipcMain, assertSender, addresses });
}

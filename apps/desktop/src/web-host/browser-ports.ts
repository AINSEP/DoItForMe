import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { BrowserWindow, Dialog, MessageBoxOptions, Protocol, SaveDialogOptions } from 'electron';
import open from 'open';
import { approvalLifetimeMs } from '@difm/contracts';
import { openExternalSafe } from '../contracts/external-link.ts';
import type { BrowserAction } from '../contracts/web-transport.ts';
import type { NotificationHost } from '../main/composition/bridges/notification-native.ts';
import type { createBrowserClients } from './browser-clients.ts';
import type { createIpcAdapter } from './ipc-adapter.ts';

type Clients = ReturnType<typeof createBrowserClients>;
type Ipc = ReturnType<typeof createIpcAdapter>;
type DialogPort = Pick<Dialog, 'showOpenDialog' | 'showSaveDialog' | 'showMessageBox'>;

function confirmation({ title, message, detail, buttons, type }: MessageBoxOptions): BrowserAction {
  return { type: 'confirm', title, message, detail, accept: buttons?.[1] ?? 'Confirm', cancel: buttons?.[0],
    ...(type === 'question' ? { presentation: 'dialog' } : {}) };
}

function bindDialog({ ipc, clients }: { ipc: Ipc; clients: Clients }) {
  const showOpenDialog: DialogPort['showOpenDialog'] = async () => {
    const filePaths = ipc.current()?.files ?? [];
    return { canceled: filePaths.length === 0, filePaths };
  };
  const showSaveDialog: DialogPort['showSaveDialog'] = async (first, second?) => {
    const invocation = ipc.current();
    const name = ((second ?? first) as SaveDialogOptions).defaultPath;
    if (!invocation?.directory || !name) return { canceled: true, filePath: '' };
    const directory = path.join(invocation.directory, 'download');
    await mkdir(directory, { mode: 0o700 });
    const filePath = path.join(directory, 'file' + path.extname(name));
    invocation.download = { name, path: filePath };
    return { canceled: false, filePath };
  };
  const showMessageBox: DialogPort['showMessageBox'] = async (first, second?) => {
    const options = (second ?? first) as MessageBoxOptions;
    const client = ipc.current()?.client ?? clients.latest();
    const approved = await client?.action({ action: confirmation(options), signal: options.signal ?? AbortSignal.timeout(approvalLifetimeMs) });
    return { response: approved ? 1 : 0, checkboxChecked: false };
  };
  return { showOpenDialog, showSaveDialog, showMessageBox };
}

function bindNotifications({ clients }: { clients: Clients }): NotificationHost {
  return { bindNative: ({ open: click }) => {
    clients.onClick(click);
    return {
      activate: () => {},
      channel: {
        send: async ({ deliveryId, event }) => {
          const client = clients.latest();
          if (!client) return { kind: 'inbox-only' };
          const accepted = await client.action({ action: { type: 'notify', id: deliveryId, title: event.title, ...(event.scheduleDelivery || event.target.kind === 'inbox' ? { body: (event.bannerBody ?? event.body).slice(0, 240) } : {}) },
            signal: AbortSignal.timeout(6000) });
          if (accepted === undefined) return { kind: 'uncertain' };
          return { kind: accepted ? 'delivered' : 'inbox-only' };
        },
      },
    };
  } };
}

export function createBrowserPorts({ ipc, clients }: { ipc: Ipc; clients: Clients }, { openUrl = open } = {}) {
  // The dialog adapters use the authenticated tab as their owner. No Electron runtime is loaded.
  const owner = { isDestroyed: () => false } as BrowserWindow;
  const media = new Map<string, Parameters<Protocol['handle']>[1]>();
  return {
    dialog: bindDialog({ ipc, clients }), window: () => owner,
    protocol: { handle: (...[scheme, handler]: Parameters<Protocol['handle']>) => { media.set(scheme, handler); } },
    media: ({ url, signal }: { url: string; signal: AbortSignal }) =>
      media.get(new URL(url).protocol.slice(0, -1))?.(new Request(url, { signal })),
    shell: { openExternal: (url: string) => openExternalSafe(url, openUrl) },
    notification: bindNotifications({ clients }),
  };
}

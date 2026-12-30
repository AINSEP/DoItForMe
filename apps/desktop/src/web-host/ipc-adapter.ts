import { AsyncLocalStorage } from 'node:async_hooks';
import { EventEmitter } from 'node:events';
import type { IpcMain } from 'electron';
import type { BrowserClient } from './browser-clients.ts';

export type Invocation = {
  client: BrowserClient;
  response: import('node:http').ServerResponse;
  files: string[];
  directory?: string;
  download?: { name: string; path: string };
};

export function createIpcAdapter({ url }: { url: string }) {
  const invocations = new AsyncLocalStorage<Invocation>();
  const handlers = new Map<string, Parameters<IpcMain['handle']>[1]>();
  const events = new EventEmitter();
  const ipcMain = {
    handle: (...[channel, handler]: Parameters<IpcMain['handle']>) => {
      if (handlers.has(channel)) throw new Error(`Duplicate Do It For Me handler for ${channel}.`);
      handlers.set(channel, handler);
    },
    on: events.on.bind(events),
    removeHandler: (channel: string) => { handlers.delete(channel); },
  };
  return {
    ipcMain,
    sender: { ownContents: () => invocations.getStore()?.client.sender, isTrustedFrame: ({ frameUrl }: { frameUrl: string }) => frameUrl === url },
    current: () => invocations.getStore(),
    has: ({ channel }: { channel: string }) => handlers.has(channel),
    invoke: ({ channel, input, scope }: { channel: string; input: unknown; scope: Invocation }) => {
      const handler = handlers.get(channel);
      if (!handler || scope.client.sender.isDestroyed()) throw new Error('Do It For Me bridge is unavailable.');
      return invocations.run(scope, () => handler(scope.client.event, input));
    },
  };
}

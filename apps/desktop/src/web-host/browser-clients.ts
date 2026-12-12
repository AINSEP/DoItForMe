import { randomUUID } from 'node:crypto';
import { decode, encode } from '@msgpack/msgpack';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import type { BrowserAction, BrowserEvent, BrowserReply } from '../contracts/web-transport.ts';
import { createBrowserSender } from './browser-sender.ts';

type Pending = (accepted: boolean | undefined) => void;
type Click = (input: { deliveryId: string }) => void;

function readReply({ raw }: { raw: RawData }): BrowserReply | undefined {
  if (!Buffer.isBuffer(raw)) return;
  try {
    const message = decode(raw) as Partial<BrowserReply> | null;
    if (!message || typeof message.id !== 'string') return;
    if (message.kind === 'answer' && typeof message.accepted === 'boolean') return { kind: 'answer', id: message.id, accepted: message.accepted };
    if (message.kind === 'notification-click') return { kind: message.kind, id: message.id };
  } catch { /* Invalid client message. */ }
}

function bindBrowserActions({ send, socket, click }: {
  send: (input: BrowserEvent) => boolean; socket: WebSocket; click: Click;
}) {
  const waiting = new Map<string, Pending>();
  const delivered = new Set<string>();
  socket.on('message', (raw) => {
    const reply = readReply({ raw });
    if (reply?.kind === 'answer') waiting.get(reply.id)?.(reply.accepted);
    if (reply?.kind === 'notification-click' && delivered.delete(reply.id)) click({ deliveryId: reply.id });
  });
  socket.once('close', () => { for (const finish of waiting.values()) finish(undefined); });
  return ({ action, signal }: { action: BrowserAction; signal: AbortSignal }) => {
    if (signal.aborted) return Promise.resolve(undefined);
    return new Promise<boolean | undefined>((resolve) => {
      const id = randomUUID();
      const finish: Pending = (accepted) => {
        signal.removeEventListener('abort', abort);
        waiting.delete(id);
        if (accepted && action.type === 'notify') {
          if (delivered.size >= 200) delivered.delete(delivered.values().next().value!);
          delivered.add(action.id);
        }
        resolve(accepted);
      };
      const abort = () => {
        finish(undefined);
        if (action.type === 'confirm') send({ kind: 'action-cancelled', id });
      };
      signal.addEventListener('abort', abort, { once: true });
      waiting.set(id, finish);
      if (!send({ kind: 'action', id, action })) finish(undefined);
    });
  };
}

function connectBrowser({ socket, url, click }: { socket: WebSocket; url: string; click: Click }) {
  const send = (message: BrowserEvent) => {
    if (socket.readyState !== WebSocket.OPEN) return false;
    if (socket.bufferedAmount > 16 * 1024 * 1024) { socket.terminate(); return false; }
    socket.send(encode(message, { ignoreUndefined: true }));
    return true;
  };
  const sender = createBrowserSender({ url, send: (channel, ...args: unknown[]) => { send({ kind: 'event', channel, args }); } });
  const action = bindBrowserActions({ send, socket, click });
  socket.on('error', () => socket.terminate());
  socket.once('close', sender.destroy);
  return { ...sender, socket, send, action };
}

export type BrowserClient = ReturnType<typeof connectBrowser>;

export function createBrowserClients({ url, maxClients = 16 }: { url: string; maxClients?: number }) {
  const clients = new Map<string, BrowserClient>();
  const anonymous = new Set<WebSocket>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  let click: Click = () => {};
  wss.on('connection', (socket) => {
    const id = randomUUID();
    const client = connectBrowser({ socket, url, click: (input) => click(input) });
    socket.once('close', () => { clients.delete(id); });
    clients.set(id, client);
    client.send({ kind: 'ready', tab: id });
  });
  return {
    wss,
    trackAnonymous: (socket: WebSocket) => {
      anonymous.add(socket);
      socket.once('close', () => { anonymous.delete(socket); });
    },
    disconnectAnonymous: () => { for (const socket of anonymous) socket.terminate(); },
    full: () => clients.size >= maxClients,
    get: ({ id }: { id: unknown }) => typeof id === 'string' ? clients.get(id) : undefined,
    latest: () => Array.from(clients.values()).at(-1),
    onClick: (listener: Click) => { click = listener; },
    broadcast: ({ channel, args = [] }: { channel: string; args?: unknown[] }) => {
      for (const client of clients.values()) client.send({ kind: 'event', channel, args });
    },
    close: () => { for (const client of clients.values()) client.socket.terminate(); wss.close(); },
  };
}

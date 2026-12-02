import { decode, encode } from '@msgpack/msgpack';
import { webBridge, type BrowserAction, type BrowserEvent, type BrowserReply } from '../../contracts/web-transport.ts';
import { browserConfirmations } from './browser-confirmations.ts';

type Subscriber = (...args: unknown[]) => void;

function showNotification({ action, send }: { action: Extract<BrowserAction, { type: 'notify' }>; send: (reply: BrowserReply) => void }) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  try {
    const toast = new Notification(action.title, { body: 'Open Do It For Me for details.', tag: action.id });
    toast.onclick = () => {
      window.focus();
      toast.close();
      send({ kind: 'notification-click', id: action.id });
    };
    return true;
  } catch { return false; }
}

function handleAction({ id, action, socket, pending }: Extract<BrowserEvent, { kind: 'action' }> & { socket: WebSocket; pending: Set<string> }) {
  const send = (message: BrowserReply) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(encode(message));
  };
  if (action.type === 'notify') {
    send({ kind: 'answer', id, accepted: showNotification({ action, send }) });
    return;
  }
  pending.add(id);
  browserConfirmations.add({ id, action, answer: (accepted) => {
    pending.delete(id);
    send({ kind: 'answer', id, accepted });
  } });
}

function openSocket({ token, dispatch, onClose }: { token: string; dispatch: (event: BrowserEvent) => void; onClose: () => void }) {
  const url = new URL(webBridge.events, window.location.href);
  url.protocol = 'ws:';
  const socket = new WebSocket(url, webBridge.socketProtocol + token);
  socket.binaryType = 'arraybuffer';
  const pending = new Set<string>();
  const tab = new Promise<string>((resolve, reject) => {
    const timer = window.setTimeout(() => socket.close(), 8000);
    socket.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
      const message = decode(data) as BrowserEvent;
      if (message.kind === 'ready') { window.clearTimeout(timer); resolve(message.tab); }
      if (message.kind === 'action') handleAction({ ...message, socket, pending });
      if (message.kind === 'action-cancelled' && pending.delete(message.id)) browserConfirmations.remove(message.id);
      if (message.kind === 'event') dispatch(message);
    };
    socket.onclose = () => {
      window.clearTimeout(timer);
      for (const id of pending) browserConfirmations.remove(id);
      pending.clear();
      reject(new Error('The local DIFM connection closed. Reload if the browser host restarted.'));
      onClose();
    };
  });
  void tab.catch(() => {});
  return { socket, tab };
}

export function createBrowserEvents({ token }: { token: string }) {
  const listeners = new Map<string, Set<Subscriber>>();
  const disconnectListeners = new Set<() => void>();
  let connection: ReturnType<typeof openSocket> | undefined;
  let stopped = false;
  const connect = () => connection ??= openSocket({
    token, dispatch: (message) => {
      if (message.kind === 'event') for (const listener of listeners.get(message.channel) ?? []) listener(...message.args);
    },
    onClose: () => {
      connection = undefined;
      for (const listener of disconnectListeners) listener();
      window.setTimeout(() => { if (!stopped) connect(); }, 1500);
    },
  });
  window.addEventListener('pagehide', () => { stopped = true; connection?.socket.close(); });
  window.addEventListener('pageshow', () => { stopped = false; connect(); });
  connect();
  return {
    tab: () => connect().tab,
    onDisconnect: (listener: () => void) => {
      disconnectListeners.add(listener);
      return () => { disconnectListeners.delete(listener); };
    },
    subscribe: <T>({ channel, listener }: { channel: string; listener: (message: T) => void }) => {
      const entries = listeners.get(channel) ?? new Set<Subscriber>();
      const receive: Subscriber = (value) => listener(value as T);
      entries.add(receive);
      listeners.set(channel, entries);
      return () => { entries.delete(receive); };
    },
  };
}

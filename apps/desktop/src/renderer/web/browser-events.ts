import { confirmationTitle } from '../i18n/confirmation-text.ts';
import { browserText } from '../i18n/index.ts';
import { decode, encode } from '@msgpack/msgpack';
import { webBridge, type BrowserAction, type BrowserEvent, type BrowserReply } from '../../contracts/web-transport.ts';
import { browserConfirmations } from './browser-confirmations.ts';


type Subscriber = (...args: unknown[]) => void;
const reloadMessage = 'The local DIFM host restarted. Reload to reconnect.';

function showNotification({ action, send }: { action: Extract<BrowserAction, { type: 'notify' }>; send: (reply: BrowserReply) => void }) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  try {
    const toast = new Notification(browserText(action.title), { body: browserText(action.body ?? 'Open Do It For Me for details.'), tag: action.id });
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
  const reload = createHostReloadState();
  let connection: ReturnType<typeof openSocket> | undefined;
  let stopped = false;
  const canReconnect = () => !stopped && !connection && !reload.getSnapshot();
  const reconnect = async () => {
    if (!canReconnect()) return;
    const rejected = await launchTokenRejected(token);
    if (stopped || reload.getSnapshot()) return;
    if (rejected) {
      reload.requireReload();
      connection?.socket.close();
    } else connect();
  };
  const connect = () => connection ??= openSocket({
    token, dispatch: (message) => {
      if (message.kind === 'event') for (const listener of listeners.get(message.channel) ?? []) listener(...message.args);
    },
    onClose: () => {
      connection = undefined;
      for (const listener of disconnectListeners) listener();
      window.setTimeout(() => { void reconnect(); }, 1500);
    },
  });
  window.addEventListener('pagehide', () => { stopped = true; connection?.socket.close(); });
  window.addEventListener('pageshow', () => { stopped = false; void reconnect(); });
  connect();
  return {
    reload,
    tab: () => reload.getSnapshot() ? Promise.reject(new Error(reloadMessage)) : connect().tab,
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

async function launchTokenRejected(token: string) {
  // Browsers do not expose failed WebSocket handshake status codes to the app.
  try {
    const response = await fetch(webBridge.connection, {
      method: 'POST', headers: { [webBridge.authHeader]: token }, mode: 'same-origin',
      credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(2000),
    });
    return response.status === 403;
  } catch { return false; }
}

function createHostReloadState() {
  let required = false;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => required,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    requireReload: () => {
      if (required) return;
      required = true;
      for (const listener of listeners) listener();
    },
  };
}

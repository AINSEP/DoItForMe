import { EventEmitter } from 'node:events';
import type { IpcMainInvokeEvent, WebContents } from 'electron';

export function createBrowserSender({ url, send }: { url: string; send: WebContents['send'] }) {
  const events = new EventEmitter();
  let closed = false;
  const frame = { url, parent: null, get detached() { return closed; } };
  const contents = {
    mainFrame: frame, isDestroyed: () => closed, send,
    once: events.once.bind(events), removeListener: events.removeListener.bind(events),
  };
  // IPC handlers only use this subset of WebContents and IpcMainInvokeEvent.
  const sender = contents as unknown as WebContents;
  const event = { sender, senderFrame: frame } as IpcMainInvokeEvent;
  return {
    sender, event,
    destroy: () => {
      closed = true;
      events.emit('destroyed');
      events.removeAllListeners();
    },
  };
}

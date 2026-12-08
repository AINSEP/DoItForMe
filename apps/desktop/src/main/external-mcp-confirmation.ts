import type { BrowserWindow, Dialog } from 'electron';
import { bindExternalConfirmation, type NativeReview } from './composition/bridges/extensions-adapters.ts';
import type { ChatAgUi } from './chat-ipc.ts';

export function bindMcpConfirmation({ dialog, window, approve, t }: {
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; approve?: ChatAgUi['approve']; t?: (key: string, vars?: Record<string, string>) => string;
}) {
  let busy = false;
  const reviewInWindow: NativeReview = async ({ title, message, detail, signal, reviewLength }) => {
    if (reviewLength > 3_000) return false;
    const parent = window();
    if (!parent || parent.isDestroyed() || busy || signal.aborted) return false;
    busy = true;
    try {
      const { response } = await dialog.showMessageBox(parent, {
        title, message, detail, type: 'warning',
        buttons: ['Cancel', 'Confirm this request'], defaultId: 0, cancelId: 0, signal,
      });
      return response === 1 && !signal.aborted;
    } finally { busy = false; }
  };
  return bindExternalConfirmation({ reviewInWindow, approve, t });
}

export const bindDesktopConfirmation = bindMcpConfirmation;

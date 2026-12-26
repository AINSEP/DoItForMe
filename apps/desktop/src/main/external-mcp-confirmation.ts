import type { ActiveChatApproval } from '@difm/contracts';
import type { BrowserWindow, Dialog } from 'electron';
import { bindExternalConfirmation, type NativeReview } from './composition/bridges/extensions-adapters.ts';
import type { ChatAgUi } from './chat-ipc.ts';

export function bindMcpConfirmation({ dialog, window, approve, approveActive, t }: {
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; approve?: ChatAgUi['approve']; approveActive?: ActiveChatApproval; t?: (key: string, vars?: Record<string, string>) => string;
}) {
  let busy = false;
  const reviewInWindow: NativeReview = async ({ title, message, detail, signal, reviewLength }) => {
    if (reviewLength > 3_000) return undefined;
    const parent = window();
    if (!parent || parent.isDestroyed() || busy || signal.aborted) return undefined;
    busy = true;
    try {
      const { response } = await dialog.showMessageBox(parent, {
        title, message, detail, type: 'warning',
        buttons: ['Cancel', 'Confirm this request'], defaultId: 0, cancelId: 0, signal,
      });
      // Electron uses the same response for Cancel, Escape and window dismissal.
      return response === 1 && !signal.aborted ? true : undefined;
    } finally { busy = false; }
  };
  const reviewInChat: ChatAgUi['approve'] = (request) => request.daemonRunId
    ? approve?.(request)
    : request.proposal && approveActive?.(request.proposal);
  return bindExternalConfirmation({ reviewInWindow, approve: reviewInChat, t });
}

export const bindDesktopConfirmation = bindMcpConfirmation;

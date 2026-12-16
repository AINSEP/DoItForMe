import type { BrowserWindow, Dialog } from 'electron';
import type { AskChatApproval } from '@difm/contracts';

// A chat turn shows the clipboard question as an approval card. The native prompt
// is only for callers with no chat approval available.
export async function approveClipboardShare({ ask, owner, dialog, signal }: {
  ask?: AskChatApproval; owner: () => BrowserWindow | undefined;
  dialog: Pick<Dialog, 'showMessageBox'>; signal: AbortSignal;
}): Promise<boolean> {
  if (ask) return ask({
    signal, timeoutMs: 30_000,
    descriptor: { id: 'computer.readClipboard', metadata: { title: 'Share clipboard text?',
      summary: 'Share the current system clipboard text with the assistant?', actionVerb: 'Share once' } },
    details: [{ label: 'Review', value: 'The system clipboard may contain text copied from another app. Check its contents before sharing.', translateValue: true }],
  });
  const parent = owner();
  if (!parent || parent.isDestroyed()) return false;
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
  if (deadline.aborted) return false;
  const { response } = await dialog.showMessageBox(parent, {
    type: 'question', title: 'Share clipboard text?', message: 'Share the current system clipboard text with the assistant?',
    detail: 'The system clipboard may contain text copied from another app. Check its contents before sharing.',
    buttons: ['Cancel', 'Share once'], defaultId: 0, cancelId: 0, signal: deadline,
  });
  return response === 1 && !deadline.aborted;
}

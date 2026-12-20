import type { BrowserWindow, Dialog } from 'electron';
import type { ComputerControls } from '../composition/bridges/extensions-adapters.ts';

export function bindClipboardApproval({ window, dialog }: {
  window: () => BrowserWindow | undefined; dialog: Pick<Dialog, 'showMessageBox'>;
}): ComputerControls['approveClipboard'] {
  return async (signal, ask) => {
    if (signal.aborted) return false;
    const approval = ask?.({
      signal, timeoutMs: 30_000,
      descriptor: { id: 'computer.readClipboard', metadata: { title: 'Share clipboard text?',
        summary: 'Share the current system clipboard text with the assistant?', actionVerb: 'Share once' } },
      details: [{ label: 'Review', value: 'The system clipboard may contain text copied from another app. Check its contents before sharing.', translateValue: true }],
    });
    if (approval) return await approval && !signal.aborted;
    const owner = window();
    if (!owner || owner.isDestroyed()) return false;
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
    if (deadline.aborted) return false;
    const { response } = await dialog.showMessageBox(owner, {
      type: 'question', title: 'Share clipboard text?', message: 'Share the current system clipboard text with the assistant?',
      detail: 'The system clipboard may contain text copied from another app. Check its contents before sharing.',
      buttons: ['Cancel', 'Share once'], defaultId: 0, cancelId: 0, signal: deadline,
    });
    return response === 1 && !deadline.aborted;
  };
}

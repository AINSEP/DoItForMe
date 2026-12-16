import type { BrowserWindow, Dialog } from 'electron';

// The Chrome companion requests sharing from its own toolbar, outside a chat turn.
export function approveShare({ dialog, window, focus }: {
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; focus: () => void;
}) {
  return async ({ origin, signal: lifetime }: { origin: string; signal: AbortSignal }) => {
    const parent = window();
    if (!parent || parent.isDestroyed() || lifetime.aborted) return false;
    const signal = AbortSignal.any([lifetime, AbortSignal.timeout(120_000)]);
    focus();
    const { response } = await dialog.showMessageBox(parent, {
      type: 'question', title: 'Share Chrome tab', message: 'Let AI assist in this Chrome tab?',
      detail: `${origin}\n\nThe AI can read the page and perform supported actions in this tab. Use Stop in Chrome to revoke access.`,
      buttons: ['Cancel', 'Allow this tab'], defaultId: 0, cancelId: 0, signal,
    });
    return response === 1 && !signal.aborted;
  };
}

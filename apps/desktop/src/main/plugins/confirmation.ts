import type { FederationDeps } from '@jini-ai/mcp/federation';
import type { BrowserWindow, Dialog } from 'electron';

type ConfirmCall = NonNullable<FederationDeps['confirmCall']>;
const defaultPresentation = ({ connectionLabel }: Parameters<ConfirmCall>[0]['request']) => ({
  title: `Confirm ${connectionLabel} request`, message: 'This request takes an action outside Do It For Me.',
});

export function bindMcpConfirmation({ dialog, window, presentation = defaultPresentation }: {
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined;
  presentation?: (request: Parameters<ConfirmCall>[0]['request']) => { title: string; message: string };
}): ConfirmCall {
  let busy = false;
  return async ({ context, request }) => {
    const parent = window();
    if (!parent || parent.isDestroyed() || busy || context.signal.aborted) {
      return { confirmed: false, result: { reason: 'No desktop confirmation was available.' } };
    }
    const review = formatArguments({ args: request.arguments });
    if (review.length > 3_000) return { confirmed: false, result: { reason: 'Use a shorter request so the arguments fit in the confirmation.' } };
    const signal = AbortSignal.any([context.signal, AbortSignal.timeout(120_000)]);
    const report = context.onApprovalStateChange ?? (() => {});
    busy = true;
    let approved = false;
    try {
      report({ pending: true });
      const { response } = await dialog.showMessageBox(parent, {
        ...presentation(request),
        detail: `${request.remoteName}\n\n${review}`, type: 'warning',
        buttons: ['Cancel', 'Confirm this request'], defaultId: 0, cancelId: 0, signal,
      });
      approved = response === 1 && !signal.aborted;
      return approved ? { confirmed: true } : { confirmed: false, result: { cancelled: true } };
    } finally {
      busy = false;
      report({ pending: false, decision: approved ? 'approved' : 'declined' });
    }
  };
}

function formatArguments({ args }: { args: Readonly<Record<string, unknown>> }) {
  return JSON.stringify(args, null, 2).replace(/[\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

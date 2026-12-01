import type { FederationDeps } from '@jini-ai/mcp/federation';
import type { BrowserWindow, Dialog } from 'electron';

type Confirmation = NonNullable<FederationDeps['confirmCall']>;
type Review = Parameters<Confirmation>[0];

export function bindDesktopConfirmation({ dialog, window }: {
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined;
}) {
  let busy = false;
  return ({ label, confirmation }: { label: string; confirmation: string }) => async ({ context, request }: {
    context: Pick<Review['context'], 'signal' | 'onApprovalStateChange'>;
    request: Pick<Review['request'], 'arguments' | 'remoteName'>;
  }): ReturnType<Confirmation> => {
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
        title: `Confirm ${label} request`, message: confirmation,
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

export const bindMcpConfirmation = bindDesktopConfirmation;

function formatArguments({ args }: { args: Readonly<Record<string, unknown>> }) {
  return JSON.stringify(args, null, 2).replace(/[\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

import { redactData, redactSecrets } from '../contracts/redaction.ts';
import type { FederationDeps } from '@jini-ai/mcp/federation';
import type { BrowserWindow, Dialog } from 'electron';
import type { ChatAgUi } from './chat-ipc.ts';

type Confirmation = NonNullable<FederationDeps['confirmCall']>;
type Review = Parameters<Confirmation>[0];
type ConfirmationInput = {
  context: Pick<Review['context'], 'signal' | 'onApprovalStateChange'> & { run?: { id: string } };
  request: Pick<Review['request'], 'arguments' | 'remoteName'>;
};

export function bindMcpConfirmation({ dialog, window, approve }: {
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; approve?: ChatAgUi['approve'];
}) {
  let busy = false;
  async function reviewInWindow({ title, message, detail, signal }: { title: string; message: string; detail: string; signal: AbortSignal }) {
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
  }

  return ({ label, confirmation }: { label: string; confirmation: string }) => async ({ context, request }: ConfirmationInput): ReturnType<Confirmation> => {
    const review = formatArguments({ args: request.arguments });
    if (review.length > 3_000) return { confirmed: false, result: { reason: 'Use a shorter request so the arguments fit in the confirmation.' } };
    if (context.signal.aborted) return { confirmed: false, result: { cancelled: true } };
    const report = context.onApprovalStateChange;
    const detail = `${redactSecrets({ input: request.remoteName })}\n\n${review}`;
    const title = redactSecrets({ input: `Confirm ${label} request` });
    const message = redactSecrets({ input: confirmation });
    const deadline = AbortSignal.timeout(120_000);
    let approved = false;
    try {
      report?.({ pending: true });
      const local = approve?.({ daemonRunId: context.run?.id, title, message, detail, signal: context.signal });
      approved = await (local ?? reviewInWindow({ title, message, detail,
        signal: AbortSignal.any([context.signal, deadline]) }));
      return approved && !context.signal.aborted ? { confirmed: true } : { confirmed: false, result: { cancelled: true } };
    } finally {
      report?.({ pending: false, decision: approvalDecision(approved, context.signal, deadline) });
    }
  };
}

function approvalDecision(approved: boolean, signal: AbortSignal, deadline: AbortSignal) {
  if (signal.aborted) return 'abandoned';
  return approved ? 'approved' : deadline.aborted ? 'expired' : 'declined';
}

export const bindDesktopConfirmation = bindMcpConfirmation;

function formatArguments({ args }: { args: Readonly<Record<string, unknown>> }) {
  return JSON.stringify(redactData(args), null, 2).replace(/[\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

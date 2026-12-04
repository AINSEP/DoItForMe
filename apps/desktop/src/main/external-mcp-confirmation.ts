import { redactData, redactSecrets } from '../contracts/redaction.ts';
import type { FederationDeps } from '@jini-ai/mcp/federation';
import type { BrowserWindow, Dialog } from 'electron';
import type { ApprovalProposal } from './chat-approval-cards.ts';
import type { ChatAgUi } from './chat-ipc.ts';

type Confirmation = NonNullable<FederationDeps['confirmCall']>;
type Review = Parameters<Confirmation>[0];
type ConfirmationInput = {
  context: Pick<Review['context'], 'signal' | 'onApprovalStateChange'> & { run?: { id: string } };
  request: Pick<Review['request'], 'arguments' | 'remoteName'> & Partial<Pick<Review['request'], 'toolId' | 'destructive' | 'connectionLabel' | 'inputSchema'>>;
};

function externalProposal(request: ConfirmationInput['request'], { signal, label, confirmation, t }: {
  signal: AbortSignal; label: string; confirmation: string; t: (key: string, vars?: Record<string, string>) => string;
}): ApprovalProposal {
  return {
    signal, input: request.arguments, danger: request.destructive,
    descriptor: { id: request.toolId ?? request.remoteName, inputSchema: request.inputSchema, metadata: {
      title: t('Allow a request to {connection}?', { connection: request.connectionLabel ?? label }),
      summary: t(confirmation), actionVerb: t('Approve'),
    } },
    details: [{ label: t('Action'), value: request.remoteName }],
  };
}

export function bindMcpConfirmation({ dialog, window, approve, t = (key) => key }: {
  dialog: Pick<Dialog, 'showMessageBox'>; window: () => BrowserWindow | undefined; approve?: ChatAgUi['approve']; t?: (key: string, vars?: Record<string, string>) => string;
}) {
  let busy = false;
  async function reviewInWindow({ title, message, detail, signal, reviewLength }: {
    title: string; message: string; detail: string; signal: AbortSignal; reviewLength: number;
  }) {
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
  }

  return ({ label, confirmation }: { label: string; confirmation: string }) => async ({ context, request }: ConfirmationInput): ReturnType<Confirmation> => {
    const review = formatArguments({ args: request.arguments });
    if (context.signal.aborted) return { confirmed: false, result: { cancelled: true } };
    const report = context.onApprovalStateChange;
    const detail = `${redactSecrets({ input: request.remoteName })}\n\n${review}`;
    const title = redactSecrets({ input: `Confirm ${label} request` });
    const message = redactSecrets({ input: confirmation });
    const deadline = AbortSignal.timeout(120_000);
    let approved = false;
    try {
      report?.({ pending: true });
      const signal = AbortSignal.any([context.signal, deadline]);
      const proposal = externalProposal(request, { signal, label, confirmation, t });
      const local = approve?.({ daemonRunId: context.run?.id, title, message, detail, signal, proposal });
      approved = await (local ?? reviewInWindow({ title, message, detail, signal, reviewLength: review.length }));
      return approved && !signal.aborted ? { confirmed: true } : { confirmed: false, result: { cancelled: true } };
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

import { approvalLifetimeMs, redactData, redactSecrets } from '@difm/contracts';
import type { FederationDeps } from '@jini-ai/mcp/federation';
import type { ToolDescriptor } from '@jini-ai/core';

type Confirmation = NonNullable<FederationDeps['confirmCall']>;
type Review = Parameters<Confirmation>[0];
type ConfirmationInput = {
  context: Pick<Review['context'], 'signal' | 'onApprovalStateChange'> & { run?: { id: string } };
  request: Pick<Review['request'], 'arguments' | 'remoteName'> & Partial<Pick<Review['request'], 'toolId' | 'destructive' | 'connectionLabel' | 'inputSchema'>>;
};

type ExternalApproval = {
  signal: AbortSignal; input: unknown; danger?: boolean;
  descriptor: Pick<ToolDescriptor, 'id' | 'inputSchema' | 'metadata'>;
  details: { label: string; value: string }[];
};
export type NativeReview = (input: { title: string; message: string; detail: string; signal: AbortSignal; reviewLength: number }) => Promise<boolean>;
type ChatReview = (input: Pick<Parameters<NativeReview>[0], 'title' | 'message' | 'detail' | 'signal'> & {
  daemonRunId?: string; proposal: ExternalApproval;
}) => Promise<boolean> | undefined;

function externalProposal(request: ConfirmationInput['request'], { signal, label, confirmation, t }: {
  signal: AbortSignal; label: string; confirmation: string; t: (key: string, vars?: Record<string, string>) => string;
}): ExternalApproval {
  return {
    signal, input: request.arguments, danger: request.destructive,
    descriptor: { id: request.toolId ?? request.remoteName, inputSchema: request.inputSchema, metadata: {
      title: t('Allow a request to {connection}?', { connection: request.connectionLabel ?? label }),
      summary: t(confirmation), actionVerb: t('Approve'),
    } },
    details: [{ label: t('Action'), value: request.remoteName }],
  };
}

export function bindExternalConfirmation({ reviewInWindow, approve, t = (key) => key }: {
  reviewInWindow: NativeReview; approve?: ChatReview; t?: (key: string, vars?: Record<string, string>) => string;
}) {
  return ({ label, confirmation }: { label: string; confirmation: string }) => async ({ context, request }: ConfirmationInput): ReturnType<Confirmation> => {
    const review = formatArguments({ args: request.arguments });
    if (context.signal.aborted) return { confirmed: false, result: { cancelled: true } };
    const report = context.onApprovalStateChange;
    const detail = `${redactSecrets({ input: request.remoteName })}\n\n${review}`;
    const title = redactSecrets({ input: `Confirm ${label} request` });
    const message = redactSecrets({ input: confirmation });
    let nativeDeadline: AbortSignal | undefined;
    let approved = false;
    try {
      report?.({ pending: true });
      // The chat card owns its 90 s deadline and the 5 min retry lifetime after it.
      // Aborting the parent here would close the retry before Run again can be offered.
      const proposal = externalProposal(request, { signal: context.signal, label, confirmation, t });
      const local = approve?.({ daemonRunId: context.run?.id, title, message, detail, signal: context.signal, proposal });
      if (local) {
        approved = await local;
      } else {
        nativeDeadline = AbortSignal.timeout(approvalLifetimeMs);
        const signal = AbortSignal.any([context.signal, nativeDeadline]);
        approved = await reviewInWindow({ title, message, detail, signal, reviewLength: review.length });
      }
      return approved && !context.signal.aborted ? { confirmed: true } : { confirmed: false, result: { cancelled: true } };
    } finally {
      report?.({ pending: false, decision: approvalDecision(approved, context.signal, nativeDeadline) });
    }
  };
}

function approvalDecision(approved: boolean, signal: AbortSignal, nativeDeadline?: AbortSignal) {
  if (signal.aborted) return 'abandoned';
  return approved ? 'approved' : nativeDeadline?.aborted ? 'expired' : 'declined';
}

function formatArguments({ args }: { args: Readonly<Record<string, unknown>> }) {
  return JSON.stringify(redactData(args), null, 2).replace(/[\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

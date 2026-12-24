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
    details: [{ label: t('Action'), value: request.remoteName }, ...argumentRows(request, t('Action'))],
  };
}

// What the request will actually send, visible without opening Details. Every argument gets a row, in full.
function argumentRows({ arguments: args, inputSchema }: ConfirmationInput['request'], actionLabel: string) {
  const { properties } = (inputSchema ?? {}) as { properties?: Record<string, { title?: unknown } | undefined> };
  const reserved = ['action', actionLabel.toLowerCase()];
  return Object.entries(redactData(args)).map(([key, value]) => {
    const name = escapeControls(key);
    const readable = readableName(name);
    const declared = properties && Object.hasOwn(properties, key) ? properties[key]?.title : undefined;
    const title = typeof declared === 'string' ? redactSecrets({ input: escapeControls(declared) }).trim() : '';
    let label = title && title !== readable ? `${title} (${name})` : readable;
    // A title or argument name from the server must not pose as the host's own Action row.
    if (reserved.some((word) => label.toLowerCase().startsWith(word))) label = `Argument: ${name}`;
    return { label, value: argumentText(value) };
  });
}

function readableName(name: string) {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function argumentText(value: unknown) {
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return escapeText(value.join(', '));
  return typeof value === 'string' ? escapeText(value) : escapeInvisible(JSON.stringify(value, null, 2) ?? '');
}

const unicodeEscape = (character: string) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`;
const escapeInvisible = (text: string) => text.replace(/[\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, unicodeEscape);
// Names and titles stay on one line. Values keep their line breaks and tabs.
const escapeControls = (text: string) => escapeInvisible(text.replace(/[\u0000-\u001f]/g, unicodeEscape));
const escapeText = (text: string) => escapeInvisible(text.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f]/g, unicodeEscape));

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
    let deadline: AbortSignal | undefined;
    let approved: boolean | undefined;
    try {
      report?.({ pending: true });
      // The chat card owns its expiry, so the parent can still offer Run again.
      const proposal = externalProposal(request, { signal: context.signal, label, confirmation, t });
      const local = approve?.({ daemonRunId: context.run?.id, title, message, detail, signal: context.signal, proposal });
      let signal = context.signal;
      if (local === undefined) {
        deadline = AbortSignal.timeout(approvalLifetimeMs);
        signal = AbortSignal.any([signal, deadline]);
      }
      approved = await (local ?? reviewInWindow({ title, message, detail, signal, reviewLength: review.length }));
      return approved && !signal.aborted ? { confirmed: true } : { confirmed: false, result: { cancelled: true } };
    } finally {
      report?.({ pending: false, decision: approvalDecision(approved, context.signal, deadline) });
    }
  };
}

function approvalDecision(approved: boolean | undefined, signal: AbortSignal, deadline?: AbortSignal) {
  // Without an answer or a deadline, the review never reached a person.
  if (signal.aborted || (approved === undefined && !deadline?.aborted)) return 'abandoned';
  return approved ? 'approved' : deadline?.aborted ? 'expired' : 'declined';
}

function formatArguments({ args }: { args: Readonly<Record<string, unknown>> }) {
  return escapeInvisible(JSON.stringify(redactData(args), null, 2));
}

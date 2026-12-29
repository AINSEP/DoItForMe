import { approvalLifetimeMs, cancelledApproval, redactData, redactSecrets, type ApprovalCancelReason, type ApprovalSubject, type ReportApprovalRefusal } from '@difm/contracts';
import type { FederationDeps } from '@jini-ai/mcp/federation';
import type { ToolDescriptor } from '@jini-ai/core';

type Confirmation = NonNullable<FederationDeps['confirmCall']>;
type Review = Parameters<Confirmation>[0];
type ConfirmationInput = {
  context: Pick<Review['context'], 'signal' | 'onApprovalStateChange'> & { run?: { id: string } };
  request: Pick<Review['request'], 'arguments' | 'remoteName'> & Partial<Pick<Review['request'], 'toolId' | 'destructive' | 'connectionLabel' | 'inputSchema'>> & { approvalSubject?: ApprovalSubject };
};

type ExternalApproval = {
  signal: AbortSignal; input: unknown; danger?: boolean;
  descriptor: Pick<ToolDescriptor, 'id' | 'inputSchema' | 'metadata'>;
  details: { label: string; value: string }[];
  detailsAreComplete: true;
  refused?: ReportApprovalRefusal;
  approvalSubject?: ApprovalSubject;
};
/** Undefined means the dialog was never shown, so nobody answered it. */
export type NativeReview = (input: { title: string; message: string; detail: string; signal: AbortSignal; reviewLength: number }) => Promise<boolean | undefined>;
type ChatReview = (input: Pick<Parameters<NativeReview>[0], 'title' | 'message' | 'detail' | 'signal'> & {
  daemonRunId?: string; proposal: ExternalApproval; refused?: ReportApprovalRefusal;
}) => Promise<boolean> | undefined;

function externalProposal(request: ConfirmationInput['request'], { signal, label, confirmation, t }: {
  signal: AbortSignal; label: string; confirmation: string; t: (key: string, vars?: Record<string, string>) => string;
}): ExternalApproval {
  return {
    signal, input: request.arguments, danger: request.destructive, approvalSubject: request.approvalSubject,
    descriptor: { id: request.toolId ?? request.remoteName, inputSchema: request.inputSchema, metadata: {
      title: t('Allow a request to {connection}?', { connection: request.connectionLabel ?? label }),
      summary: t(confirmation), actionVerb: t('Approve'),
    } },
    detailsAreComplete: true, details: [{ label: t('Action'), value: request.remoteName }, ...argumentRows(request, t('Action'))],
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

type Answer = { approved?: boolean; inChat: boolean; refusal?: Parameters<ReportApprovalRefusal>[0]; stopped: boolean; expired: boolean };

// A silent `false` from the chat card means the run ended: a decline or an expiry is always reported.
function cancelReason({ approved, inChat, refusal, stopped, expired }: Answer): ApprovalCancelReason | undefined {
  if (approved && !stopped && !expired) return;
  if (refusal) return refusal;
  if (stopped || inChat) return 'stopped';
  if (expired) return 'expired';
  return approved === false ? 'declined' : 'not-shown';
}

// Without an answer or a deadline, the review never reached a person.
function recordedDecision(reason: ApprovalCancelReason | undefined) {
  if (!reason) return 'approved' as const;
  return reason === 'declined' || reason === 'expired' ? reason : 'abandoned' as const;
}

type Ports = { reviewInWindow: NativeReview; approve?: ChatReview; t?: (key: string, vars?: Record<string, string>) => string };
type Subject = { label: string; confirmation: string };
type Recorded = { decision: ReturnType<typeof recordedDecision> };

/** Asks in the live chat, or in the window when no chat owns the run. Resolves to why it must not run. */
async function review({ reviewInWindow, approve, t = (key) => key }: Ports, { label, confirmation }: Subject,
  { context, request }: ConfirmationInput, { detail, reviewLength, record }: { detail: string; reviewLength: number; record: Recorded }) {
  const title = redactSecrets({ input: `Confirm ${label} request` });
  const message = redactSecrets({ input: confirmation });
  let refusal: Answer['refusal'];
  const refused: ReportApprovalRefusal = (why) => { refusal = why; };
  // The chat card owns its expiry, so the parent can still offer Run again.
  const proposal = { ...externalProposal(request, { signal: context.signal, label, confirmation, t }), refused };
  const local = approve?.({ daemonRunId: context.run?.id, title, message, detail, signal: context.signal, proposal, refused });
  const deadline = local === undefined ? AbortSignal.timeout(approvalLifetimeMs) : undefined;
  const signal = deadline ? AbortSignal.any([context.signal, deadline]) : context.signal;
  const expired = () => Boolean(deadline?.aborted);
  try {
    const approved = await (local ?? reviewInWindow({ title, message, detail, signal, reviewLength }));
    return cancelReason({ approved, inChat: local !== undefined, refusal, stopped: context.signal.aborted, expired: expired() });
  } catch (error) {
    // A dialog that closed on its own deadline still expired; any other failure never reached a person.
    if (expired() && !context.signal.aborted) record.decision = 'expired';
    throw error;
  }
}

export function bindExternalConfirmation(ports: Ports) {
  return (subject: Subject) => async (input: ConfirmationInput): ReturnType<Confirmation> => {
    const { context, request } = input;
    const shown = formatArguments({ args: request.arguments });
    if (context.signal.aborted) return cancelledApproval('stopped');
    const detail = `${redactSecrets({ input: request.remoteName })}\n\n${shown}`;
    const report = context.onApprovalStateChange;
    const record: Recorded = { decision: 'abandoned' };
    try {
      report?.({ pending: true });
      const reason = await review(ports, subject, input, { detail, reviewLength: shown.length, record });
      record.decision = recordedDecision(reason);
      return reason ? cancelledApproval(reason) : { confirmed: true };
    } finally {
      report?.({ pending: false, decision: record.decision });
    }
  };
}

function formatArguments({ args }: { args: Readonly<Record<string, unknown>> }) {
  return escapeInvisible(JSON.stringify(redactData(args), null, 2));
}

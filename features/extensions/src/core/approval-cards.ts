import { classifyToolCallApproval } from '@jini-ai/core';
import { DEFAULT_APPROVAL_CARDS } from '@jini-ai/core/settings';

/** Tool cards cover deletion, spending, and outbound actions. */
export const extensionApprovalCards = { ...DEFAULT_APPROVAL_CARDS, access: false };

type ExternalApprovalInput = {
  remoteName: string;
  arguments: Readonly<Record<string, unknown>>;
  declaredAnnotations: Parameters<typeof classifyToolCallApproval>[0]['annotations'];
};

function sendsFromArguments({ remoteName, arguments: args }: ExternalApprovalInput) {
  if (remoteName === 'calendar.create_event' || remoteName === 'calendar.update_event') {
    return args['sendUpdates'] === 'all' || args['sendUpdates'] === 'externalOnly';
  }
  if (/(?:^|[.:/])create[_-]message$/iu.test(remoteName)) {
    return args['send'] === true || args['sendNow'] === true || args['send_now'] === true;
  }
  return false;
}

// JINI GAP: The classifier misses unannotated wire payments. Remove this check once Jini covers them.
const wirePayment = /(?:^|[.:/])(?:wire[_-](?:money|funds|transfer)|send[_-]wire)$/iu;

export function externalToolConfirmation(input: ExternalApprovalInput) {
  const { remoteName, arguments: args, declaredAnnotations } = input;
  const { confirmation } = classifyToolCallApproval({ toolName: remoteName, args, annotations: declaredAnnotations,
    settings: extensionApprovalCards, priorUnknownApproval: 'executor-depth' });
  if (confirmation !== 'none') return confirmation;
  return wirePayment.test(remoteName) || sendsFromArguments(input) ? 'confirm' : 'none';
}

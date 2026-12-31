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
export const wirePayment = /(?:^|[.:/])(?:wire[_-](?:money|funds|transfer)|send[_-]wire)$/iu;
// Wire payments have always used the federation card, including when the classifier needs a host hint.
export const usesFederatedWireCard = (remoteName: string) => wirePayment.test(remoteName);

export function classifiedToolConfirmation({ remoteName, arguments: args, declaredAnnotations }: ExternalApprovalInput) {
  const call = { toolName: remoteName, args, annotations: declaredAnnotations, priorUnknownApproval: 'executor-depth' as const };
  // JINI GAP: Turning off access cards also suppresses destructive decisions in that category.
  const defaults = classifyToolCallApproval({ ...call, settings: DEFAULT_APPROVAL_CARDS });
  if (defaults.confirmation === 'confirm-destructive') return defaults.confirmation;
  // The package classifies unannotated account unlink and disconnect as ordinary access changes.
  if (/(?:^|[.:/])(?:unlink|disconnect)[_-]account$/iu.test(remoteName)) return 'confirm-destructive';
  return classifyToolCallApproval({ ...call, settings: extensionApprovalCards }).confirmation;
}

export function externalToolConfirmation(input: ExternalApprovalInput) {
  const confirmation = classifiedToolConfirmation(input);
  if (confirmation !== 'none') return confirmation;
  return usesFederatedWireCard(input.remoteName) || sendsFromArguments(input) ? 'confirm' : 'none';
}

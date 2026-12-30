import type { ActiveChatApproval, ApprovalProposal, PhoneScope } from '@difm/contracts';
import { approveOnPhone } from './commands/service.ts';

/** A card on the app's own queue, which serves work with no chat window to show one in. */
export type QueueApprovalCard = (proposal: ApprovalProposal, runId?: string) => Promise<boolean>;

const phoneReview = ({ descriptor, details, danger }: ApprovalProposal) => ({
  connectionLabel: 'Do It For Me', remoteName: descriptor.id, title: descriptor.metadata?.title,
  about: descriptor.metadata?.summary, destructive: danger ?? false, arguments: { details },
});

/** Where a command-line approval card shows: on the phone that started the run, else in the run's own chat,
 *  else on the queue, so a scheduled, messaging or task run can still be answered. */
export function bindCliApprovalAsk({ inChat, queue, phoneForRun }: {
  inChat: ActiveChatApproval; queue?: QueueApprovalCard; phoneForRun: (runId: string) => PhoneScope | undefined;
}): ActiveChatApproval {
  return (proposal, runId) => {
    const phone = runId === undefined ? undefined : phoneForRun(runId);
    if (phone) return approveOnPhone(phone, phoneReview(proposal), proposal.signal, proposal.refused);
    return inChat(proposal, runId) ?? queue?.(proposal, runId);
  };
}

import type { ApprovalProposal, ApprovalSubject } from '@difm/contracts';

type Scope = { scheduled?: true; scheduleApproval?: (subject: ApprovalSubject) => boolean };

/** Honours a schedule's grant on its own runs only, never in an interactive chat. */
export function allowedBySchedule(scope: Scope | null | undefined, proposal: ApprovalProposal | undefined) {
  const subject = proposal?.approvalSubject;
  return Boolean(scope?.scheduled && subject && scope.scheduleApproval?.(subject));
}

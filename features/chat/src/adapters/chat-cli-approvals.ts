import type { ActiveChatApproval, ApprovalProposal } from '@difm/contracts';
import type { DeleteApprovalPort, DeleteApprovalProposal } from '@jini-ai/core/contracts/agents/live-chat-session';
import { defaultFederationMessages } from '@jini-ai/mcp/federation';
import { createPersonalToolApprovalGate, type FederatedConfirmationContext, type FederatedConfirmationSpec } from '@jini-ai/mcp/federation/approvals';

type CardContext = FederatedConfirmationContext & { input: unknown; signal: AbortSignal };

const toolCard = (spec: FederatedConfirmationSpec, { input, signal }: CardContext): ApprovalProposal => ({
  descriptor: { id: spec.toolId, metadata: { title: spec.title, summary: spec.description, actionVerb: spec.confirmLabel } },
  input, details: spec.details, danger: spec.danger, batchable: false, signal,
});

function deleteCard(proposal: DeleteApprovalProposal, signal: AbortSignal): ApprovalProposal {
  const details = proposal.mode === 'targets'
    ? proposal.targets.map(({ realPath }) => ({ label: 'Path', value: realPath }))
    : [{ label: 'Command', value: proposal.command }, { label: 'Folder', value: proposal.cwd }];
  return { descriptor: { id: 'chat.cli_delete', metadata: { title: 'Delete files?', summary: 'The assistant’s command line wants to delete files on this computer.', actionVerb: 'Delete' } },
    details, danger: true, batchable: false, signal };
}

/** Jini's approval ports for command-line turns, answered on the app's own cards. The ports cover every
 *  run, so one without Full CLI access (scheduled, phone, messaging) has nobody to ask: it is refused
 *  whatever would need a card, unless Jini finds that call approved with the run's schedule. */
export function createCliApprovals({ ask, restricted }: { ask: ActiveChatApproval; restricted: (runId: string) => boolean }) {
  // No card to show means no.
  const show = async (runId: string, proposal: ApprovalProposal) => !restricted(runId) && (await ask(proposal, runId) ?? false);
  // Jini's own gate is the port; the app only says how its card is shown.
  const personalToolApproval = createPersonalToolApprovalGate<CardContext, null>({
    messages: defaultFederationMessages, fingerprintDomain: 'difm-cli-tools', errorCode: 'CLI_TOOL_REFUSED', surfaceExchanges: null,
    contextFor: ({ call, context }) => ({ principal: { id: context.principalId }, run: { id: context.turnId }, input: call.input, signal: context.signal }),
    humanConfirm: { ask: async ({ context, spec }) => await show(context.run.id, toolCard(spec, context))
      ? { confirmed: true } : { confirmed: false, result: { message: 'The person did not approve this call.' } } },
  });
  // Jini has the contract for delete approval and no card for it yet, so this is the thin connection.
  const nativeDeleteApproval: DeleteApprovalPort = {
    requestApproval: async (proposal, { turnId, signal }) => ({ approved: await show(turnId, deleteCard(proposal, signal)) }),
  };
  return { personalToolApproval, nativeDeleteApproval };
}

export type CliApprovals = ReturnType<typeof createCliApprovals>;

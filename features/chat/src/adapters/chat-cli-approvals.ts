import type { ActiveChatApproval, ApprovalProposal } from '@difm/contracts';
import { createAgentExecutor, type AgentExecutor } from '@jini-ai/daemon';
import type { DeleteApprovalPort, DeleteApprovalProposal } from '@jini-ai/core/contracts/agents/live-chat-session';
import { defaultFederationMessages } from '@jini-ai/mcp/federation';
import { createPersonalToolApprovalGate, type FederatedConfirmationContext, type FederatedConfirmationSpec } from '@jini-ai/mcp/federation/approvals';

type CardContext = FederatedConfirmationContext & { input: unknown; signal: AbortSignal };

const toolCard = (spec: FederatedConfirmationSpec, { input, signal }: CardContext): ApprovalProposal => ({
  descriptor: { id: spec.toolId, metadata: { title: spec.title, summary: spec.description, actionVerb: spec.confirmLabel } },
  // Jini's rows list every argument of the call, so the card has no argument names left to add underneath.
  input, details: spec.details, detailsAreComplete: true, danger: spec.danger, batchable: false, signal,
});

function deleteCard(proposal: DeleteApprovalProposal, signal: AbortSignal): ApprovalProposal {
  const details = proposal.mode === 'targets'
    ? proposal.targets.map(({ realPath }) => ({ label: 'Path', value: realPath }))
    : [{ label: 'Command', value: proposal.command }, { label: 'Folder', value: proposal.cwd }];
  return { descriptor: { id: 'chat.cli_delete', metadata: { title: 'Delete files?', summary: 'The assistant’s command line wants to delete files on this computer.', actionVerb: 'Delete' } },
    details, danger: true, batchable: false, signal };
}

/** Jini's approval ports for command-line turns, answered on the app's own cards, and which runs may
 *  have them: not one without Full CLI access (scheduled, phone, messaging), where nobody can answer. */
export function createCliApprovals({ ask, restricted }: { ask: ActiveChatApproval; restricted: (runId: string) => boolean }) {
  // No card to show means no, also for a run whose switches were turned off after it started.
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
  return { ports: { personalToolApproval, nativeDeleteApproval }, attended: (runId: string) => !restricted(runId) };
}

export type CliApprovals = ReturnType<typeof createCliApprovals>;

/** Jini takes the ports per executor, so every other run gets a second executor without them and
 *  launches as it would with no cards at all. */
export function createAttendedExecutor(approvals: CliApprovals | undefined, create: typeof createAgentExecutor = createAgentExecutor): typeof createAgentExecutor {
  return (required, options) => {
    const unattended = create(required, options);
    return approvals ? splitExecutor(create(required, { ...options, ...approvals.ports }), unattended, approvals.attended) : unattended;
  };
}

function splitExecutor(attended: AgentExecutor, unattended: AgentExecutor, isAttended: CliApprovals['attended']): AgentExecutor {
  const both = [attended, unattended];
  // Remembered when a run starts: its switches can change mid-run, but its process stays where it is.
  const held = new Set<string>();
  const executorOf = (runId: string) => held.has(runId) ? attended : unattended;
  return {
    ...unattended,
    run: async (input, optional) => {
      const [own, other] = isAttended(input.runId) ? [attended, unattended] : [unattended, attended];
      if (own === attended) held.add(input.runId);
      // A chat process the other executor kept has not seen this turn, so it must not answer the next one.
      const chatId = optional?.liveChat ? optional.liveChat.chatId : undefined;
      if (chatId) await other.closeLiveChats?.({ chatId, idleOnly: true });
      return own.run(input, optional);
    },
    sendUserMessage: (input, optional) => executorOf(input.runId).sendUserMessage(input, optional),
    claimUserMessages: (input, options) => executorOf(input.runId).claimUserMessages(input, options),
    closeLiveChats: async (input) => { await Promise.all(both.map((executor) => executor.closeLiveChats?.(input))); },
    closeWarmSessions: async (input) => { await Promise.all(both.map((executor) => executor.closeWarmSessions?.(input))); },
  };
}

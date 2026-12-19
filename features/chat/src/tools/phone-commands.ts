import { phoneQueueHash, phoneRunHash, phoneRunRequest, redactData, redactSecrets,
  type PhoneReview, type PhoneDecision, type PhoneRunQueryPort } from '@difm/contracts';
import { revisionBinding, CommandRefusal } from '@difm/commands';
import { command, jsonOutput, type ChatCommandRegistrar } from './command.js';

export function registerPhoneRunCommands({ registry, store, incoming, navigate }: {
  registry: ChatCommandRegistrar;
  store: PhoneRunQueryPort;
  incoming: { stopRun(id: string): boolean; reviews: {
    isPending(review: PhoneReview): boolean;
    decide(input: { id: string; runId: string; decision: PhoneDecision }): boolean;
  } };
  navigate: (href: string) => void;
}) {
  const [list, detail, stop, decide, open] = phoneRunRequest.options;
  registry.register(command({ output: jsonOutput, id: 'phone.list', description: 'List recent paired phone runs shown on the Needs you tab of All Tasks. Pass next as before for older runs.',
    input: list.omit({ action: true }), risk: 'read', apply: ({ before }, caller) => {
      const page = store.list(before);
      if (caller.actor === 'user') return page;
      return { ...page, runs: page.runs.map((run) => ({ ...redactData(run), href: phoneRunHash(run.id) })) };
    } }));
  registry.register(command({ output: jsonOutput, id: 'phone.detail', description: 'Read the transcript, attachments and reviews for a paired phone run. Pass the exact run id from phone.list (not an attachment, channel, or calendar ID). Available across pages.',
    input: detail.omit({ action: true }), risk: 'read', apply: ({ id }, caller) => {
      const run = store.detail(id);
      return caller.actor === 'agent' ? { ...redactData(run), href: phoneRunHash(id) } : run;
    } }));
  registry.register(command({ output: jsonOutput, id: 'phone.open', description: 'Open the desktop Phone runs queue, or a specific paired run by its ID.',
    input: open.omit({ action: true }), risk: 'local-reversible', apply: ({ id }, { actor }) => {
      if (id) store.detail(id);
      const href = id ? phoneRunHash(id) : phoneQueueHash;
      if (actor === 'agent') navigate(href);
      return { href };
    } }));
  registry.register(command({ output: jsonOutput, id: 'phone.stop', description: 'Stop a running paired phone request.',
    input: stop.omit({ action: true }), risk: 'local-reversible', apply: ({ id }) => incoming.stopRun(id) }));
  const target = ({ id, approvalId }: { id: string; approvalId: string }) => {
    const run = store.detail(id);
    const review = run.reviews.find((entry) => entry.id === approvalId);
    if (!review || run.status !== 'running' || review.state !== 'pending' || review.expiresAt <= Date.now() || !incoming.reviews.isPending(review)) {
      throw new CommandRefusal('UNAVAILABLE');
    }
    return { run, review };
  };
  registry.register(command({ output: jsonOutput, id: 'phone.decide', description: 'Approve or reject an exact pending review on a paired phone run. A chat decision requires the owner’s confirmation.',
    input: decide.omit({ action: true }), risk: 'external', riskFor: (_, { actor }) => actor === 'user' ? 'local-reversible' : 'external',
    approvalBinding: revisionBinding('1', 'phone.decide', decide.omit({ action: true }), (input) => JSON.stringify(target(input).review)),
    approval: (input) => {
      const { run, review } = target(input);
      const title = input.decision === 'approve' ? 'Approve phone action' : 'Deny phone action';
      return { title, detail: redactSecrets({ input: [run.title, review.server + ' · ' + review.tool, review.args].join('\n\n') }), confirmLabel: title };
    },
    apply: (request) => incoming.reviews.decide({ id: request.approvalId, runId: request.id, decision: request.decision }) }));
}

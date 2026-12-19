import { revisionBinding, defineCommand, jsonOutput } from '@difm/commands';
import { messagingRequest, type ChatRunCaller, type MessagingRequest } from '@difm/contracts';
import { z } from 'zod';
import type { startDesktopMessaging } from '../adapters/messaging.ts';

const command = defineCommand<ChatRunCaller>();
const [list, status, connect, pair, unpair, disconnect] = messagingRequest.options;
const description = {
  status: 'Read an enabled messaging channel by plugin ID without disclosing its pairing code.',
  connect: 'Connect a messaging channel with a credential entered privately by the owner.',
  pair: 'Generate a short-lived pairing code for an unpaired messaging channel. The owner copies it from Settings → Messaging and sends it from the account to pair.',
  unpair: 'Remove the paired recipient from a messaging channel. The channel credential stays connected.',
  disconnect: 'Unpair and disconnect a messaging channel and remove its stored credential.',
} as const;

export function bindMessagingSettingsCommands({ settings }: ReturnType<typeof startDesktopMessaging>) {
  const configure = async (input: MessagingRequest, actor: ChatRunCaller['actor']) => {
    const state = await settings.configure(input);
    if (actor === 'user') return state;
    const { challenge, ...safe } = state;
    return { ...safe, pairingCodeReady: Boolean(challenge) };
  };
  return [
    command({ output: jsonOutput, id: 'messaging.connections', input: z.strictObject({}),
      description: 'Check whether messaging channels are connected and how many phone recipients are paired. This checks settings, not recent run history.',
      risk: 'read', apply: settings.connections }),
    command({ output: jsonOutput, id: 'messaging.list', input: list, risk: 'read', uiOnly: true,
      description: 'List enabled messaging plugins with their setup controls.', apply: settings.list }),
    command({ id: 'messaging.status', input: status, output: jsonOutput, description: description.status,
      risk: 'read', apply: (input, caller) => configure(input, caller.actor) }),
    command({ id: 'messaging.connect', input: connect, output: jsonOutput, description: description.connect,
      risk: 'secret', uiOnly: true,
      humanStep: { reason: 'human-secret', hint: 'Enter the credential privately in Settings → Messaging.', assistedBy: 'messaging.connections' },
      apply: (input, caller) => configure(input, caller.actor) }),
    command({ id: 'messaging.pair', input: pair, output: jsonOutput, description: description.pair,
      risk: 'local-reversible', apply: (input, caller) => configure(input, caller.actor) }),
    command({ id: 'messaging.unpair', input: unpair, output: jsonOutput, description: description.unpair,
      risk: 'local-reversible', apply: (input, caller) => configure(input, caller.actor) }),
    command({ id: 'messaging.disconnect', input: disconnect, output: jsonOutput, description: description.disconnect,
    approvalBinding: revisionBinding('1', 'messaging.disconnect', disconnect, ({ id }) => settings.disconnectRevision(id)),
      risk: 'local-reversible', riskFor: (_, caller) => caller.actor === 'agent' ? 'destructive' : 'local-reversible',
      approval: ({ id }) => ({ title: 'Disconnect messaging channel?', detail: id, confirmLabel: 'Disconnect' }),
      apply: (input, caller) => configure(input, caller.actor) }),
  ];
}

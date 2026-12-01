import type { ChannelAdapter } from '@difm/messaging';
import { z } from 'zod';
import type { LocalPluginMcp } from './plugins/local-mcp.ts';

const identifier = z.string().min(1).max(128);
const identity = z.object({ id: identifier, label: identifier });
const peer = { chatId: identifier, userId: identifier };
const received = z.object({ updates: z.array(z.object({ cursor: z.number().int().nonnegative(),
  message: z.object({ ...peer, text: z.string().max(512),
    replyTo: z.object({ messageId: identifier, userId: identifier }).optional() }).optional() })).max(50) });
const delivery = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('delivered'), messageId: identifier }),
  z.object({ kind: z.enum(['permanent-failure', 'confirmed-no-effect', 'uncertain']) }),
]);

export function bindPluginChannel({ call, id, server, enabled }: { call: LocalPluginMcp; id: string; server: string; enabled: () => boolean }): ChannelAdapter {
  const invoke = async (tool: string, { signal, ...args }: Record<string, unknown> & { signal: AbortSignal }) => {
    const result = await call({ id, server, tool, args, signal });
    if (!enabled()) throw new Error('This channel is disabled.');
    return result;
  };
  return {
    inspect: async (args) => {
      try {
        const account = identity.parse(await invoke('channel_inspect', args));
        if (account.label.includes(args.credential)) throw new Error('Invalid account label.');
        return account;
      } catch { throw new Error('Could not connect the channel. Check the credential and connection.'); }
    },
    poll: async (args) => {
      try { return received.parse(await invoke('channel_receive', args)).updates; }
      catch { throw new Error('Could not receive messages. Check the channel connection and vault.'); }
    },
    send: async (args) => {
      try { return delivery.parse(await invoke('channel_deliver', args)); }
      catch { return { kind: 'uncertain' }; }
    },
  };
}

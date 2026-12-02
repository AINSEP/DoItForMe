import type { ChannelAdapter } from '@difm/messaging';
import { z } from 'zod';
import { audioData } from '../contracts/audio.ts';
import type { LocalPluginMcp } from './plugins/local-mcp.ts';

const identifier = z.string().min(1).max(128);
const identity = z.object({ id: identifier, label: identifier });
const peer = { chatId: identifier, userId: identifier };
const at = z.number().int().nonnegative();
const message = z.object({ ...peer, text: z.string().max(512), voice: z.object({ id: identifier, at }).optional(),
  replyTo: z.object({ messageId: identifier, userId: identifier }).optional() });
const received = z.object({ updates: z.array(z.object({ cursor: z.number().int().nonnegative(),
  message: message.optional() })).max(50) });
const webhookResult = z.object({
  status: z.union([z.literal(200), z.literal(400), z.literal(403), z.literal(413), z.literal(503)]),
  body: z.string().max(128).optional(),
  messages: z.array(message.extend({ id: identifier, at })).max(50).optional(),
  receipts: z.array(z.object({ messageId: identifier, chatId: identifier, at,
    state: z.enum(['sent', 'delivered', 'read', 'failed']) })).max(100).optional(),
});
const delivery = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('delivered'), messageId: identifier, confirmation: z.literal('accepted').optional() }),
  z.object({ kind: z.enum(['permanent-failure', 'confirmed-no-effect', 'uncertain']) }),
]);

export function bindPluginChannel({ call, id, server, enabled, useWebhook }: {
  call: LocalPluginMcp; id: string; server: string; enabled: () => boolean; useWebhook?: boolean;
}): ChannelAdapter & { loadAudio: (input: { mediaId: string; credential: string; signal: AbortSignal }) => Promise<z.infer<typeof audioData>> } {
  const invoke = async (tool: string, { signal, ...args }: Record<string, unknown> & { signal: AbortSignal }) => {
    if (!enabled()) throw new Error('This channel is disabled.');
    const limits = tool === 'channel_audio' ? { maxResultBytes: 3 * 1024 * 1024, maxResultChars: 3 * 1024 * 1024 } :
      tool === 'channel_webhook' ? { maxResultBytes: 128_000 } : {};
    const result = await call({ id, server, tool, args, signal, ...limits });
    if (!enabled()) throw new Error('This channel is disabled.');
    return result;
  };
  return {
    loadAudio: async (args) => {
      const result = audioData.safeParse(await invoke('channel_audio', args));
      if (!result.success) throw new Error('The channel returned an invalid or oversized voice note.');
      return result.data;
    },
    inspect: async (args) => {
      try {
        const account = identity.parse(await invoke('channel_inspect', args));
        if (account.label.includes(args.credential)) throw new Error('Invalid account label.');
        return account;
      } catch { throw new Error('Could not connect the channel. Check the credential and connection.'); }
    },
    ...(useWebhook ? { webhook: async (args) => webhookResult.parse(await invoke('channel_webhook', args)) } : { poll: async (args) => {
      try { return received.parse(await invoke('channel_receive', args)).updates; }
      catch { throw new Error('Could not receive messages. Check the channel connection and vault.'); }
    } }),
    send: async (args) => {
      try { return delivery.parse(await invoke('channel_deliver', args)); }
      catch { return { kind: 'uncertain' }; }
    },
  };
}

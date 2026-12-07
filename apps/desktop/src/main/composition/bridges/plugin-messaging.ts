import { rememberSecret, type ChatFailureReporter } from '@difm/contracts';
import type { ChannelAdapter } from '@difm/messaging-notify';
import { z } from 'zod';
import { audioData } from '../../../contracts/audio.ts';
import type { LocalPluginMcp } from '../../plugins/local-mcp.ts';

const identifier = z.string().min(1).max(128);
const identity = z.object({ id: identifier, label: identifier });
const peer = { chatId: identifier, userId: identifier };
const at = z.number().int().nonnegative();
const message = z.object({ ...peer, text: z.string().max(512), voice: z.object({ id: identifier, at }).optional(),
  replyTo: z.object({ messageId: identifier, userId: identifier }).optional() });
const received = z.object({ updates: z.array(z.object({ cursor: at, at: at.optional(),
  message: message.extend({ event: z.object({ id: identifier, at, context: z.string().max(1024).optional() }).optional() }).optional(),
})).max(50), problem: z.boolean().optional() });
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

function bindReceiveLease() {
  let active: { owner: AbortSignal; controller: AbortController; signal: AbortSignal } | undefined;
  const stop = () => { active?.controller.abort(); active = undefined; };
  return {
    stop,
    signal: (owner: AbortSignal) => {
      if (active?.owner !== owner) {
        stop();
        const controller = new AbortController();
        active = { owner, controller, signal: AbortSignal.any([owner, controller.signal]) };
      }
      return active.signal;
    },
  };
}

function resultLimits(tool: string) {
  if (tool === 'channel_receive') return { maxResultBytes: 256_000, maxResultChars: 180_000 };
  if (tool === 'channel_audio') return { maxResultBytes: 3 * 1024 * 1024, maxResultChars: 3 * 1024 * 1024 };
  return tool === 'channel_webhook' ? { maxResultBytes: 128_000 } : {};
}

type LoadAudio = (input: { mediaId: string; credential: string; signal: AbortSignal }) => Promise<z.infer<typeof audioData>>;

const inspectFailure = 'Could not connect the channel. Check the credential and connection.';
const pollFailure = 'Could not receive messages. Check the channel connection and vault.';

function bindInspect(invoke: (tool: string, input: { credential: string; signal: AbortSignal }) => Promise<unknown>, report?: ChatFailureReporter): ChannelAdapter['inspect'] {
  return async (args) => {
      rememberSecret(args.credential);
      try {
        const account = identity.parse(await invoke('channel_inspect', args));
        if (account.label.includes(args.credential)) throw new Error('Invalid account label.');
        return account;
      } catch (error) {
        if (!args.signal.aborted) report?.({ operation: 'messaging.inspect', error });
        throw new Error(inspectFailure);
      }
  };
}

export function bindPluginChannel({ call, id, server, enabled, useWebhook, continuous, attachments, report }: {
  call: LocalPluginMcp; id: string; server: string; enabled: () => boolean; useWebhook?: boolean; continuous?: boolean; attachments?: boolean; report?: ChatFailureReporter;
}): ChannelAdapter & { loadAudio: LoadAudio } {
  const lease = continuous ? bindReceiveLease() : undefined;
  const invoke = async (tool: string, { signal, ...args }: Record<string, unknown> & { signal: AbortSignal }, sessionSignal?: AbortSignal) => {
    if (!enabled()) throw new Error('This channel is disabled.');
    const result = await call({ id, server, tool, args, signal, sessionSignal, ...resultLimits(tool) });
    if (!enabled()) throw new Error('This channel is disabled.');
    return result;
  };
  return {
    loadAudio: async (args) => {
      const result = audioData.safeParse(await invoke('channel_audio', args));
      if (!result.success) throw new Error('The channel returned an invalid or oversized voice note.');
      return result.data;
    },
    inspect: bindInspect(invoke, report),
    ...(useWebhook ? { webhook: async (args) => webhookResult.parse(await invoke('channel_webhook', args)) } : { poll: async (args) => {
      try {
        const { updates, problem } = received.parse(await invoke('channel_receive', args, lease?.signal(args.signal)));
        if (problem && !updates.length) throw new Error('Channel receive is unavailable.');
        return updates;
      }
      catch (error) {
        if (!args.signal.aborted) report?.({ operation: 'messaging.plugin.poll', error });
        throw new Error(pollFailure);
      }
    } }),
    ...(lease ? { stopPolling: lease.stop } : {}),
    ...(attachments ? { attach: async (args) => {
      try { return delivery.parse(await invoke('channel_attach', args)); }
      catch (error) {
        if (!args.signal.aborted) report?.({ operation: 'messaging.attach', error });
        return { kind: 'uncertain' as const };
      }
    } } : {}),
    send: async (args) => {
      try { return delivery.parse(await invoke('channel_deliver', args)); }
      catch (error) {
        if (!args.signal.aborted) report?.({ operation: 'messaging.send', error });
        return { kind: 'uncertain' };
      }
    },
  };
}

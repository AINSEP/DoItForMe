import { rememberSecret, type ChatFailureReporter } from '@difm/contracts';
import type { ChannelAdapter } from '@difm/messaging-notify';
import type { PluginChannel } from '@difm/contracts';
import { z } from 'zod';
import { audioData } from '../../../contracts/audio.ts';
import type { LocalPluginMcp } from './extensions-adapters.ts';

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
  z.object({ kind: z.enum(['permanent-failure', 'confirmed-no-effect']) }),
  // Jini's servers name only the class of an error that left a send unanswered.
  z.object({ kind: z.literal('uncertain'), errorClass: z.enum(['AbortError', 'TimeoutError', 'TypeError', 'SyntaxError', 'Error']).optional() }),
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

type Invocation = { tool: string; args: Record<string, unknown>; signal: AbortSignal; sessionSignal?: AbortSignal };
type Content = Parameters<NonNullable<ChannelAdapter['admit']>>[0];
const writeTools = new Set(['channel_deliver', 'channel_attach']);

function sent({ peer, ...content }: Content) {
  return JSON.stringify([peer.chatId, peer.userId, 'text' in content ? content.text : content.attachment]);
}

/** A grant names one receiver and one content, and is gone once a send has asked for it. */
function bindSendGrants() {
  const grants = new WeakMap<object, string>();
  return {
    admit: (content: Content) => {
      const grant = Object.freeze({});
      grants.set(grant, sent(content));
      return grant;
    },
    consume: (grant: unknown, content: Content) => {
      if (typeof grant !== 'object' || grant === null) return false;
      const admitted = grants.get(grant);
      grants.delete(grant);
      return admitted === sent(content);
    },
  };
}

type HostEnv = NonNullable<PluginChannel['hostEnv']>;
type Grants = ReturnType<typeof bindSendGrants>;

/** A write needs its one-use grant, and text the server's schema takes. */
function admitWrite({ hostEnv, grants, grant, content }: { hostEnv: HostEnv; grants: Grants; grant: unknown; content: Content }) {
  if (!grants.consume(grant, content)) throw new SendRefused();
  if (hostEnv.textLimit && 'text' in content && content.text.length > hostEnv.textLimit) throw new SendRefused();
}

/** Jini's channel servers read the credential and the approval from their environment, never from the arguments. */
function bindScopedInvoke({ call, id, server, hostEnv, grants }: {
  call: LocalPluginMcp; id: string; server: string; hostEnv: HostEnv; grants: Grants;
}) {
  return ({ tool, args, signal, sessionSignal }: Invocation) => {
    const { credential, grant, context, peer, ...rest } = args as Record<string, unknown> & { peer?: Content['peer'] };
    const write = writeTools.has(tool);
    if (write) admitWrite({ hostEnv, grants, grant, content: { ...rest, peer: peer! } as unknown as Content });
    const env = { [hostEnv.credential]: String(credential), ...(write && { [hostEnv.approval]: tool }) };
    const input = { ...rest, ...(peer && { peer: { chatId: peer.chatId, userId: peer.userId } }),
      ...(hostEnv.replyContext && context !== undefined && { context }) };
    // A gateway or socket listener keeps its queue in one process, so that process stays up for the whole receive session.
    if (sessionSignal) return call({ id, server, tool, args: input, env, signal, sessionSignal, ...resultLimits(tool) });
    return call.scoped({ id, server, tool, args: input, env, signal, ...resultLimits(tool) });
  };
}

class SendRefused extends Error {
  constructor() { super('The send has no approval.'); }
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

function settle(result: unknown, unanswered: (error: Error) => void) {
  const outcome = delivery.parse(result);
  if (outcome.kind !== 'uncertain') return outcome;
  if (outcome.errorClass) unanswered(new Error(`The channel send got no usable answer (${outcome.errorClass}).`));
  return { kind: outcome.kind };
}

function refusal(error: unknown) {
  return { kind: error instanceof SendRefused ? 'permanent-failure' as const : 'uncertain' as const };
}

export function bindPluginChannel({ call, id, server, enabled, useWebhook, continuous, attachments, hostEnv, report }: {
  call: LocalPluginMcp; id: string; server: string; enabled: () => boolean; useWebhook?: boolean; continuous?: boolean; attachments?: boolean;
  hostEnv?: PluginChannel['hostEnv']; report?: ChatFailureReporter;
}): ChannelAdapter & { loadAudio: LoadAudio } {
  const lease = continuous ? bindReceiveLease() : undefined;
  const grants = bindSendGrants();
  const scoped = hostEnv && bindScopedInvoke({ call, id, server, hostEnv, grants });
  const invoke = async (tool: string, { signal, ...args }: Record<string, unknown> & { signal: AbortSignal }, sessionSignal?: AbortSignal) => {
    if (!enabled()) throw new Error('This channel is disabled.');
    const result = scoped ? await scoped({ tool, args, signal, sessionSignal }) : await call({ id, server, tool, args, signal, sessionSignal, ...resultLimits(tool) });
    if (!enabled()) throw new Error('This channel is disabled.');
    return result;
  };
  return {
    ...(hostEnv && { admit: grants.admit }),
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
      try { return settle(await invoke('channel_attach', args), (error) => report?.({ operation: 'messaging.attach', error })); }
      catch (error) {
        if (!args.signal.aborted) report?.({ operation: 'messaging.attach', error });
        return refusal(error);
      }
    } } : {}),
    send: async (args) => {
      try { return settle(await invoke('channel_deliver', args), (error) => report?.({ operation: 'messaging.send', error })); }
      catch (error) {
        if (!args.signal.aborted) report?.({ operation: 'messaging.send', error });
        return refusal(error);
      }
    },
  };
}

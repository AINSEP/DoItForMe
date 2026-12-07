import type { MessagingStatus } from '@difm/contracts';
import { bindInbound, type Challenge } from './inbound.js';
import { bindEventMessages, type ReceiveEventMessage } from './event-messages.js';
import { bindAttachment, bindOutbound, type Outbound, type SendResult, type Session } from './outbound.js';
import type { Account, Delivery, Incoming, MessagingPorts, ReceivedMessage } from './ports.js';
import { bindWebhook } from './webhook.js';

const challengeTtl = 5 * 60_000;
function bindSession({ vault, store, now, newCode, signal, enabled = () => true }: MessagingPorts) {
  let controller = new AbortController();
  let sessionSignal = AbortSignal.any([signal, controller.signal]);
  let challenge: Challenge | undefined;
  let paused = false;
  const read = (): Session | undefined => {
    if (paused || signal.aborted || !enabled()) return undefined;
    const account = vault.account({});
    if (!account) return undefined;
    return { account, pairing: store.pairing({ accountId: account.id }), signal: sessionSignal };
  };
  const activeChallenge = () => challenge && challenge.expiresAt > now() ? challenge : undefined;
  const reset = () => {
    controller.abort();
    controller = new AbortController();
    sessionSignal = AbortSignal.any([signal, controller.signal]);
    challenge = undefined;
  };
  return {
    read, reset, activeChallenge,
    pause: ({ value }: { value: boolean }) => { paused = value; },
    consume: () => { challenge = undefined; },
    pair: () => {
      const session = read();
      if (!session || session.pairing) throw new Error('Connect an unpaired account first.');
      const createdAt = now();
      challenge = { accountId: session.account.id, code: newCode(), createdAt, expiresAt: createdAt + challengeTtl };
    },
    unpair: () => {
      const session = read();
      reset();
      if (session) store.unpair({ accountId: session.account.id });
    },
  };
}

type Sessions = ReturnType<typeof bindSession>;

function bindConfiguration({ channel, vault, signal, sessions }: MessagingPorts & { sessions: Sessions }) {
  let busy = false;
  const configure = async ({ work }: { work: () => Promise<void> }) => {
    signal.throwIfAborted();
    if (busy) throw new Error('Messaging settings are already changing.');
    busy = true;
    try { await work(); }
    finally { busy = false; }
  };
  return {
    connect: ({ credential }: { credential: string }) => configure({ work: async () => {
      if (vault.account({})) throw new Error('Disconnect the current account first.');
      const account = await channel.inspect({ credential, signal });
      signal.throwIfAborted();
      await vault.save({ account, credential });
    } }),
    disconnect: () => configure({ work: async () => {
      const account = vault.account({});
      if (!account) return;
      sessions.unpair();
      sessions.pause({ value: true });
      try { await vault.remove({ account }); }
      finally { sessions.pause({ value: false }); }
    } }),
  };
}

function canPollSession(session: Session | undefined, sessions: Sessions): session is Session {
  return Boolean(session && (session.pairing || sessions.activeChallenge()));
}

function canApplyPollUpdate(signal: AbortSignal, ports: Pick<MessagingPorts, 'enabled'>) {
  return !signal.aborted && ports.enabled?.() !== false;
}

function pollMessageEvent(message: Incoming['message'], cursor: number, at: Incoming['at']): ReceivedMessage | undefined {
  if (message?.event) return { ...message, ...message.event };
  if (message && at !== undefined) return { ...message, id: 'poll:' + cursor, at };
}

function bindPolling({ channel, vault, store, now, sessions, sending, receive, report, ...ports }: MessagingPorts & {
  sessions: Sessions; sending: ReadonlySet<Promise<SendResult>>; receive: ReceiveEventMessage;
}) {
  const handle = bindInbound({ store, now, ...ports });
  return async () => {
    const session = sessions.read();
    if (!channel.poll || !canPollSession(session, sessions)) {
      channel.stopPolling?.();
      return;
    }
    const { account, signal } = session;
    const credential = await vault.open({ account }).catch((error: unknown) => {
      if (!signal.aborted) report?.({ operation: 'messaging.vault.open', error });
      return undefined;
    });
    if (signal.aborted) return;
    if (!credential) {
      channel.stopPolling?.();
      throw new Error('The channel credential could not be opened.');
    }
    const cursor = store.cursor({ accountId: account.id, at: now() });
    const updates = await channel.poll({ credential, cursor, signal });
    await Promise.allSettled(sending);
    const voiceSession = { credential, signal };
    for (const { cursor, message, at } of updates) {
      if (!canApplyPollUpdate(signal, ports)) break;
      const event = pollMessageEvent(message, cursor, at);
      if (event) await receive({ account, message: event, signal, voiceSession });
      else handle({ message, account, challenge: sessions.activeChallenge(), consume: sessions.consume });
      store.advance({ accountId: account.id, cursor, at: now() });
    }
  };
}

export function createMessaging(ports: MessagingPorts) {
  const sessions = bindSession(ports);
  const sending = new Set<Promise<SendResult>>();
  const deliver = bindOutbound({ ...ports, read: sessions.read });
  const receive = bindEventMessages({ ...ports, sessions, deliver });
  const poll = bindPolling({ ...ports, sessions, sending, receive });
  const webhook = bindWebhook({ ...ports, sessions, sending, receive });
  let polling: Promise<void> | undefined;
  const sendWithReceipt = (input: Outbound, record?: (receipt: Extract<Delivery, { kind: 'delivered' }>) => void) => {
    const pending = deliver(input).then((delivery) => {
      if (delivery.kind === 'delivered') record?.(delivery);
      return delivery;
    }).finally(() => { sending.delete(pending); });
    sending.add(pending);
    return pending;
  };
  return {
    ...bindConfiguration({ ...ports, sessions }),
    pairing: () => sessions.read()?.pairing,
    pair: sessions.pair,
    unpair: sessions.unpair,
    status: (): MessagingStatus => {
      const account = ports.vault.account({});
      const challenge = sessions.activeChallenge();
      return {
        account: account ? { label: account.label } : null,
        paired: Boolean(sessions.read()?.pairing),
        challenge: challenge ? { code: challenge.code, expiresAt: challenge.expiresAt } : null,
      };
    },
    poll: () => polling ??= poll().finally(() => { polling = undefined; }),
    webhook,
    drainSends: () => Promise.allSettled(sending),
    send: async (input: Outbound) => ({ kind: (await sendWithReceipt(input)).kind }),
    sendWithReceipt,
    attach: bindAttachment({ ...ports, read: sessions.read }),
  };
}

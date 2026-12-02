import { bindInbound, isApprovalReply, type Challenge } from './inbound.js';
import { bindAttachment, bindOutbound, type Outbound, type SendResult, type Session } from './outbound.js';
import type { Account, Delivery, MessagingPorts } from './ports.js';
import { bindWebhook } from './webhook.js';

const challengeTtl = 5 * 60_000;
export type MessagingStatus = {
  account: Pick<Account, 'label'> | null;
  paired: boolean;
  challenge: Pick<Challenge, 'code' | 'expiresAt'> | null;
};

function bindSession({ vault, store, now, newCode, signal, enabled = () => true }: MessagingPorts) {
  let controller = new AbortController();
  let challenge: Challenge | undefined;
  let paused = false;
  const read = (): Session | undefined => {
    if (paused || signal.aborted || !enabled()) return undefined;
    const account = vault.account({});
    if (!account) return undefined;
    return { account, pairing: store.pairing({ accountId: account.id }), signal: AbortSignal.any([signal, controller.signal]) };
  };
  const activeChallenge = () => challenge && challenge.expiresAt > now() ? challenge : undefined;
  const reset = () => {
    controller.abort();
    controller = new AbortController();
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

function bindPolling({ channel, vault, store, now, sessions, sending, ...ports }: MessagingPorts & {
  sessions: Sessions; sending: ReadonlySet<Promise<SendResult>>;
}) {
  const handle = bindInbound({ store, now, ...ports });
  return async () => {
    const session = sessions.read();
    if (!channel.poll || !session || (!session.pairing && !sessions.activeChallenge())) return;
    const { account, signal } = session;
    const credential = await vault.open({ account }).catch(() => undefined);
    if (signal.aborted) return;
    if (!credential) throw new Error('The channel credential could not be opened.');
    const cursor = store.cursor({ accountId: account.id, at: now() });
    const updates = await channel.poll({ credential, cursor, signal });
    await Promise.allSettled(sending);
    for (const { cursor, message, at } of updates) {
      if (signal.aborted) break;
      const pairing = store.pairing({ accountId: account.id });
      const fence = pairing?.pairedAt ?? sessions.activeChallenge()?.createdAt;
      if (at === undefined || (fence !== undefined && at >= Math.floor(fence / 1000) * 1000)) {
        if (ports.events && message && pairing?.chatId === message.chatId && pairing.userId === message.userId && !isApprovalReply(message.text)) {
          const key = { accountId: account.id, id: 'poll:' + cursor };
          if (ports.events.claim({ ...key, at: now() })) {
            try { await ports.events.receive({ pairing, text: message.text, signal }); }
            catch (error) { ports.events.release(key); throw error; }
          }
        } else handle({ message, account, challenge: sessions.activeChallenge(), consume: sessions.consume });
      }
      store.advance({ accountId: account.id, cursor, at: now() });
    }
  };
}

export function createMessaging(ports: MessagingPorts) {
  const sessions = bindSession(ports);
  const sending = new Set<Promise<SendResult>>();
  const deliver = bindOutbound({ ...ports, read: sessions.read });
  const receive = bindPolling({ ...ports, sessions, sending });
  const webhook = bindWebhook({ ...ports, sessions, sending });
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
    poll: () => polling ??= receive().finally(() => { polling = undefined; }),
    webhook,
    drainSends: () => Promise.allSettled(sending),
    send: async (input: Outbound) => ({ kind: (await sendWithReceipt(input)).kind }),
    sendWithReceipt,
    attach: bindAttachment({ ...ports, read: sessions.read }),
  };
}

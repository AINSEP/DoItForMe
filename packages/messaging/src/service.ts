import { bindInbound, type Challenge } from './inbound.js';
import { bindOutbound, type Outbound, type SendResult, type Session } from './outbound.js';
import type { Account, MessagingPorts } from './ports.js';

const challengeTtl = 5 * 60_000;
export type MessagingStatus = {
  account: Pick<Account, 'label'> | null;
  paired: boolean;
  challenge: Pick<Challenge, 'code' | 'expiresAt'> | null;
};

function bindSession({ vault, store, now, newCode, signal }: MessagingPorts) {
  let controller = new AbortController();
  let challenge: Challenge | undefined;
  let paused = false;
  const read = (): Session | undefined => {
    if (paused || signal.aborted) return undefined;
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
      challenge = { accountId: session.account.id, code: newCode(), expiresAt: now() + challengeTtl };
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
    if (!session || (!session.pairing && !sessions.activeChallenge())) return;
    const { account, signal } = session;
    const credential = await vault.open({ account }).catch(() => undefined);
    if (signal.aborted) return;
    if (!credential) throw new Error('The channel credential could not be opened.');
    const cursor = store.cursor({ accountId: account.id, at: now() });
    const updates = await channel.poll({ credential, cursor, signal });
    await Promise.allSettled(sending);
    for (const { cursor, message } of updates) {
      if (signal.aborted) break;
      handle({ message, account, challenge: sessions.activeChallenge(), consume: sessions.consume });
      store.advance({ accountId: account.id, cursor, at: now() });
    }
  };
}

export function createMessaging(ports: MessagingPorts) {
  const sessions = bindSession(ports);
  const sending = new Set<Promise<SendResult>>();
  const deliver = bindOutbound({ ...ports, read: sessions.read });
  const receive = bindPolling({ ...ports, sessions, sending });
  let polling: Promise<void> | undefined;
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
    send: (input: Outbound) => {
      const pending = deliver(input).finally(() => { sending.delete(pending); });
      sending.add(pending);
      return pending;
    },
  };
}

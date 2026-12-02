import type { Account, Incoming, MessagingPorts, Pairing, Peer } from './ports.js';

const recent = 5 * 60_000;

export function freshMessage({ sentAt, now }: { sentAt: number; now: number }) {
  return sentAt >= now - recent && sentAt <= now + 60_000;
}

export function matchesPairing({ message, pairing, sentAt }: { message: Peer; pairing: Pairing; sentAt: number }) {
  return message.chatId === pairing.chatId && message.userId === pairing.userId &&
    sentAt >= Math.floor(pairing.pairedAt / 1000) * 1000;
}

export function bindPolledVoice({ store, now, events }: Pick<MessagingPorts, 'store' | 'now' | 'events'>) {
  return ({ message, cursor, account, credential, signal }: {
    message: NonNullable<Incoming['message']>; cursor: number; account: Account; credential: string; signal: AbortSignal;
  }) => {
    const { voice } = message;
    if (!voice || !events?.voice) return;
    const at = now();
    const pairing = store.pairing({ accountId: account.id });
    if (!pairing || !freshMessage({ sentAt: voice.at, now: at }) || !matchesPairing({ message, pairing, sentAt: voice.at })) return;
    if (events.claim({ accountId: account.id, id: String(cursor), at })) events.voice({ voice, credential, signal });
  };
}

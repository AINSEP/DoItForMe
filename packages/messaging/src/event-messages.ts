import { bindInbound, isApprovalReply, type Challenge } from './inbound.js';
import type { Outbound, Session } from './outbound.js';
import type { Account, Delivery, MessagingPorts, ReceivedMessage } from './ports.js';

export type Sessions = { read: () => Session | undefined; activeChallenge: () => Challenge | undefined; consume: () => void };
export type VoiceSession = { credential: string; signal: AbortSignal };
export type ReceiveEventMessage = (input: {
  account: Account; message: ReceivedMessage; signal: AbortSignal; voiceSession?: VoiceSession;
}) => Promise<void>;

function limit({ now, max }: { now: () => number; max: number }) {
  let expiresAt = 0;
  let count = 0;
  return () => {
    const at = now();
    if (at >= expiresAt) {
      expiresAt = at + 60_000;
      count = 0;
    }
    return ++count <= max;
  };
}

export function bindEventMessages(ports: MessagingPorts & {
  sessions: Sessions; deliver: (input: Outbound) => Promise<Delivery>;
}): ReceiveEventMessage {
  const { store, now, sessions, events, replyResults, allowPairedSenderAcrossChats, deliver } = ports;
  const handle = bindInbound(ports);
  const canTryPairing = limit({ now, max: 5 });
  const canReceive = limit({ now, max: 12 });
  return async ({ account, message, signal, voiceSession }) => {
    const at = now();
    if (!events || message.at < at - 5 * 60_000 || message.at > at + 60_000) return;
    const accountId = account.id;
    const pairing = store.pairing({ accountId });
    const challenge = sessions.activeChallenge();
    const apply = () => handle({ account, message, challenge, consume: sessions.consume });
    const key = { accountId, id: message.id };
    if (!pairing) {
      if (!message.voice && challenge && message.at >= Math.floor(challenge.createdAt / 1000) * 1000 &&
          canTryPairing() && events.claim({ ...key, at })) apply();
      return;
    }
    const sameChat = message.chatId === pairing.chatId;
    if (message.userId !== pairing.userId || (!sameChat && !allowPairedSenderAcrossChats) ||
        message.at < Math.floor(pairing.pairedAt / 1000) * 1000) return;
    const command = message.text.trim().toLowerCase();
    const pairPrefix = (ports.pairingCommand?.('{code}') ?? '/pair {code}').split('{code}')[0]?.trim().toLowerCase();
    if ((pairPrefix && command.startsWith(pairPrefix)) ||
        !events.claim({ ...key, at }) || !canReceive()) return;
    if (message.voice) {
      // Voice notes are only accepted from the paired chat and are transcribed before they reach the assistant.
      if (sameChat && voiceSession) events.voice?.({ voice: message.voice, ...voiceSession });
      return;
    }
    if (isApprovalReply(command)) {
      if (sameChat) apply();
      return;
    }
    const reply = replyResults ? (text: string) => deliver({ pairingId: pairing.id, text, signal,
      reply: { peer: { chatId: message.chatId, userId: message.userId }, context: message.context } }) : undefined;
    try { await events.receive({ pairing, text: message.text, signal, ...(reply ? { reply } : {}) }); }
    catch (error) {
      events.release(key);
      throw error;
    }
  };
}

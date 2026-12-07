import { bindInbound, isApprovalReply, type Challenge } from './inbound.js';
import type { Outbound, Session } from './outbound.js';
import type { Account, Delivery, MessagingPorts, Pairing, ReceivedMessage } from './ports.js';

export type Sessions = { read: () => Session | undefined; activeChallenge: () => Challenge | undefined; consume: () => void };
export type VoiceSession = { credential: string; signal: AbortSignal };
export type ReceiveEventMessage = (input: {
  account: Account; message: ReceivedMessage; signal: AbortSignal; voiceSession?: VoiceSession;
}) => Promise<void>;
type MessageEvents = NonNullable<MessagingPorts['events']>;
type EventDelivery = (input: Outbound) => Promise<Delivery>;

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

function isRecentEvent(message: ReceivedMessage, at: number) {
  return !(message.at < at - 5 * 60_000 || message.at > at + 60_000);
}

function canClaimPairingEvent(message: ReceivedMessage, challenge: Challenge | undefined, canTryPairing: () => boolean, claim: () => boolean) {
  return !message.voice && challenge && message.at >= Math.floor(challenge.createdAt / 1000) * 1000 && canTryPairing() && claim();
}

function isPairedSender({ message, pairing, sameChat, allowPairedSenderAcrossChats }: {
  message: ReceivedMessage; pairing: Pairing; sameChat: boolean; allowPairedSenderAcrossChats?: boolean;
}) {
  return !(message.userId !== pairing.userId || (!sameChat && !allowPairedSenderAcrossChats) ||
    message.at < Math.floor(pairing.pairedAt / 1000) * 1000);
}

function admitsPairedEvent(ports: MessagingPorts, command: string, claim: () => boolean, canReceive: () => boolean) {
  const pairPrefix = (ports.pairingCommand?.('{code}') ?? '/pair {code}').split('{code}')[0]?.trim().toLowerCase();
  return !(pairPrefix && command.startsWith(pairPrefix)) && claim() && canReceive();
}

function handleSpecialEvent({ message, command, sameChat, voiceSession, events, apply }: {
  message: ReceivedMessage; command: string; sameChat: boolean; voiceSession?: VoiceSession; events: MessageEvents; apply: () => void;
}) {
  if (message.voice) {
    // Voice notes are only accepted from the paired chat and are transcribed before they reach the assistant.
    if (sameChat && voiceSession) events.voice?.({ voice: message.voice, ...voiceSession });
    return true;
  }
  if (isApprovalReply(command)) {
    if (sameChat) apply();
    return true;
  }
  return false;
}

function eventReceiveInput({ pairing, message, signal, replyResults, deliver }: {
  pairing: Pairing; message: ReceivedMessage; signal: AbortSignal; replyResults?: boolean; deliver: EventDelivery;
}): Parameters<MessageEvents['receive']>[0] {
  const reply = replyResults ? (text: string) => deliver({ pairingId: pairing.id, text, signal,
    reply: { peer: { chatId: message.chatId, userId: message.userId }, context: message.context } }) : undefined;
  return { pairing, text: message.text, signal, ...(reply ? { reply } : {}) };
}

export function bindEventMessages(ports: MessagingPorts & { sessions: Sessions; deliver: EventDelivery }): ReceiveEventMessage {
  const { store, now, sessions, events, replyResults, allowPairedSenderAcrossChats, deliver } = ports;
  const handle = bindInbound(ports);
  const canTryPairing = limit({ now, max: 5 });
  const canReceive = limit({ now, max: 12 });
  return async ({ account, message, signal, voiceSession }) => {
    const at = now();
    if (!events || !isRecentEvent(message, at)) return;
    const accountId = account.id;
    const pairing = store.pairing({ accountId });
    const challenge = sessions.activeChallenge();
    const apply = () => handle({ account, message, challenge, consume: sessions.consume });
    const key = { accountId, id: message.id };
    const claim = () => events.claim({ ...key, at });
    if (!pairing) {
      if (canClaimPairingEvent(message, challenge, canTryPairing, claim)) apply();
      return;
    }
    const sameChat = message.chatId === pairing.chatId;
    if (!isPairedSender({ message, pairing, sameChat, allowPairedSenderAcrossChats })) return;
    const command = message.text.trim().toLowerCase();
    if (!admitsPairedEvent(ports, command, claim, canReceive)) return;
    if (handleSpecialEvent({ message, command, sameChat, voiceSession, events, apply })) return;
    try { await events.receive(eventReceiveInput({ pairing, message, signal, replyResults, deliver })); }
    catch (error) {
      events.release(key);
      throw error;
    }
  };
}

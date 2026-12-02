import { bindInbound, type Challenge } from './inbound.js';
import type { Session } from './outbound.js';
import { freshMessage, matchesPairing } from './voice.js';
import type { Account, MessagingPorts, WebhookMessage, WebhookReceipt, WebhookRequest, WebhookResponse } from './ports.js';

type Sessions = { read: () => Session | undefined; activeChallenge: () => Challenge | undefined; consume: () => void };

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

function admit({ command, claim, canReceive }: { command: string; claim: () => boolean; canReceive: () => boolean }) {
  return !command.startsWith('/pair') && claim() && canReceive();
}

function bindWebhookMessages(ports: MessagingPorts & { sessions: Sessions }) {
  const { store, now, sessions, events } = ports;
  const handle = bindInbound(ports);
  const canTryPairing = limit({ now, max: 5 });
  const canReceive = limit({ now, max: 12 });
  return async ({ account, message, signal, voiceSession }: {
    account: Account; message: WebhookMessage; signal: AbortSignal; voiceSession: { credential: string; signal: AbortSignal };
  }) => {
    const at = now();
    if (!events || !freshMessage({ sentAt: message.at, now: at })) return;
    const accountId = account.id;
    const pairing = store.pairing({ accountId });
    const challenge = sessions.activeChallenge();
    const apply = () => handle({ account, message, challenge, consume: sessions.consume });
    if (!pairing) {
      if (!message.voice && challenge && message.at >= Math.floor(challenge.createdAt / 1000) * 1000 && canTryPairing()) apply();
      return;
    }
    if (!matchesPairing({ message, pairing, sentAt: message.at })) return;
    const key = { accountId, id: message.id };
    const command = message.text.trim().toLowerCase();
    if (!admit({ command, claim: () => events.claim({ ...key, at }), canReceive })) return;
    if (message.voice) {
      events.voice?.({ voice: message.voice, ...voiceSession });
      return;
    }
    if (command === 'approve' || command === 'reject') {
      apply();
      return;
    }
    try { await events.receive({ pairing, text: message.text, signal }); }
    catch (error) {
      events.release(key);
      throw error;
    }
  };
}

export function bindWebhook(ports: MessagingPorts & { sessions: Sessions; sending: ReadonlySet<Promise<unknown>> }) {
  const { channel, vault, store, events, sessions, sending, enabled = () => true } = ports;
  const receive = bindWebhookMessages(ports);
  const apply = async ({ active, account, messages, receipts, signal, voiceSession }: {
    active: () => boolean; account: Account; messages: WebhookMessage[]; receipts: WebhookReceipt[]; signal: AbortSignal;
    voiceSession: { credential: string; signal: AbortSignal };
  }): Promise<WebhookResponse> => {
    // Let an in-flight send finish recording its receipt before processing its follow-up webhook.
    if (receipts.length || messages.some(({ replyTo }) => replyTo)) await Promise.allSettled(sending);
    const accountId = account.id;
    for (const receipt of receipts) {
      if (!active()) return { status: 503 };
      const pairing = store.pairing({ accountId });
      if (pairing?.chatId === receipt.chatId) events?.receipt({ ...receipt, pairingId: pairing.id });
    }
    for (const message of messages) {
      if (!active()) return { status: 503 };
      await receive({ account, message, signal, voiceSession });
    }
    return { status: 200 };
  };
  return async ({ request, signal }: { request: WebhookRequest; signal: AbortSignal }): Promise<WebhookResponse> => {
    const session = sessions.read();
    if (!session || !channel.webhook || !events) return { status: 503 };
    const { account } = session;
    const combined = AbortSignal.any([signal, session.signal]);
    const active = () => !combined.aborted && enabled();
    const credential = await vault.open({ account });
    if (!credential || !active()) return { status: 503 };
    const { status, body, messages = [], receipts = [] } = await channel.webhook({ credential, request, signal: combined });
    if (!active()) return { status: 503 };
    if (status !== 200 || request.method !== 'POST') return { status, body };

    return apply({ active, account, messages, receipts, signal: combined, voiceSession: { credential, signal: session.signal } });
  };
}

import type { ReceiveEventMessage, Sessions, VoiceSession } from './event-messages.js';
import type { Account, MessagingPorts, WebhookMessage, WebhookReceipt, WebhookRequest, WebhookResponse } from './ports.js';

function isSuccessfulWebhookPost(status: WebhookResponse['status'], request: WebhookRequest) {
  return status === 200 && request.method === 'POST';
}

export function bindWebhook({ channel, vault, store, events, sessions, sending, receive, enabled = () => true }: MessagingPorts & {
  sessions: Sessions; sending: ReadonlySet<Promise<unknown>>; receive: ReceiveEventMessage;
}) {
  const apply = async ({ active, account, messages, receipts, signal, voiceSession }: {
    active: () => boolean; account: Account; messages: WebhookMessage[]; receipts: WebhookReceipt[]; signal: AbortSignal;
    voiceSession: VoiceSession;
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
    if (!isSuccessfulWebhookPost(status, request)) return { status, body };

    return apply({ active, account, messages, receipts, signal: session.signal, voiceSession: { credential, signal: session.signal } });
  };
}

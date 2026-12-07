import type { Account, Decision, IgnoredMessage, Incoming, MessagingPorts, Pairing } from './ports.js';

export type Challenge = { accountId: string; code: string; createdAt: number; expiresAt: number };
type InboundPorts = Pick<MessagingPorts, 'store' | 'approvals' | 'now' | 'newId' | 'logIgnored' | 'pairingCommand'>;
type Message = NonNullable<Incoming['message']>;

function bindPair({ store, now, newId, pairingCommand = (code) => '/pair ' + code }: InboundPorts) {
  return ({ account, message, challenge, consume }: {
    account: Account; message: Message; challenge: Challenge | undefined; consume: () => void;
  }): IgnoredMessage | undefined => {
    const at = now();
    if (challenge?.accountId !== account.id || challenge.expiresAt <= at
      || message.text !== pairingCommand(challenge.code)) return 'pairing-code-required';
    store.pair({ accountId: account.id, pairing: {
      id: newId(), chatId: message.chatId, userId: message.userId, pairedAt: at,
    } });
    consume();
  };
}

function approvalDecision(text: string): Decision | undefined {
  const decision = text.trim().toLowerCase();
  if (decision === 'deny') return 'reject';
  if (decision === 'approve' || decision === 'reject') return decision;
}

function bindDecision({ store, approvals, now }: InboundPorts) {
  return ({ message, pairing, account }: { message: Message; pairing: Pairing; account: Account }): IgnoredMessage | undefined => {
    if (message.userId !== pairing.userId || message.chatId !== pairing.chatId) return 'unpaired-sender';
    const decision = approvalDecision(message.text);
    if (decision === undefined) return 'unsupported-reply';
    if (message.replyTo?.userId !== account.id) return 'unsupported-reply';
    const approval = store.replyTarget({ pairingId: pairing.id, messageId: message.replyTo.messageId, at: now() });
    if (!approval || !approvals.decide({ ...approval, decision })) return 'review-unavailable';
  };
}

export function bindInbound(ports: InboundPorts) {
  const pair = bindPair(ports);
  const decide = bindDecision(ports);
  return ({ message, account, challenge, consume }: Pick<Incoming, 'message'> & {
    account: Account; challenge: Challenge | undefined; consume: () => void;
  }) => {
    if (!message) return ports.logIgnored({ reason: 'unsupported-message' });
    const pairing = ports.store.pairing({ accountId: account.id });
    const reason = pairing ? decide({ message, pairing, account }) : pair({ account, message, challenge, consume });
    if (reason) ports.logIgnored({ reason });
  };
}

export function isApprovalReply(text: string) {
  return ['approve', 'reject', 'deny'].includes(text.trim().toLowerCase());
}

import type { Account, ApprovalTarget, Delivery, MessagingPorts, Pairing, Peer } from './ports.js';

export type Outbound = {
  pairingId: string; text: string; approval?: ApprovalTarget; signal?: AbortSignal;
  reply?: { peer: Peer; context?: string };
};
export type SendResult = Delivery;
export type Session = { account: Account; pairing: Pairing | undefined; signal: AbortSignal };

function isCurrent({ previous, read, pairingId }: { previous: Session; read: () => Session | undefined; pairingId: string }) {
  const current = read();
  return !previous.signal.aborted && current?.account.id === previous.account.id && current.pairing?.id === pairingId;
}

function bindReplyRecording({ store, now }: Pick<MessagingPorts, 'store' | 'now'>) {
  return ({ delivery, approval, pairingId, current }: {
    delivery: Delivery; approval: ApprovalTarget | undefined; pairingId: string; current: () => boolean;
  }) => {
    if (delivery.kind === 'delivered' && approval && current()) {
      store.recordReply({ pairingId, messageId: delivery.messageId, approval, at: now() });
    }
  };
}

export function bindOutbound({ channel, vault, store, approvals, now, read, allowPairedSenderAcrossChats }: MessagingPorts & {
  read: () => Session | undefined;
}) {
  const record = bindReplyRecording({ store, now });
  return async ({ pairingId, text, approval, reply, signal: requestSignal }: Outbound): Promise<SendResult> => {
    const session = read();
    const peer = session?.pairing;
    if (!session || peer?.id !== pairingId) return { kind: 'permanent-failure' };
    if (reply && (approval || reply.peer.userId !== peer.userId ||
        (!allowPairedSenderAcrossChats && reply.peer.chatId !== peer.chatId))) return { kind: 'permanent-failure' };
    const { account } = session;
    const signal = requestSignal ? AbortSignal.any([session.signal, requestSignal]) : session.signal;
    const credential = await vault.open({ account }).catch(() => undefined);
    const current = () => isCurrent({ previous: session, read, pairingId });
    if (!credential || signal.aborted || !current()) return { kind: 'permanent-failure' };
    if (approval && !approvals.pending(approval)) return { kind: 'permanent-failure' };
    const delivery = await channel.send({ credential, peer: reply?.peer ?? peer, text, requestReply: Boolean(approval),
      ...(reply?.context === undefined ? {} : { context: reply.context }), signal });
    record({ delivery, approval, pairingId, current });
    return delivery;
  };
}

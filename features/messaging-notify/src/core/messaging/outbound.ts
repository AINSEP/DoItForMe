import type { Account, ApprovalTarget, ChannelAttachment, Delivery, MessagingPorts, Pairing, Peer } from './ports.js';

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

type SendPorts = MessagingPorts & { read: () => Session | undefined };

function bindRecipient({ vault, read, report }: SendPorts) {
  return async ({ pairingId, signal: requestSignal }: { pairingId: string; signal?: AbortSignal }) => {
    const session = read();
    const peer = session?.pairing;
    if (!session || peer?.id !== pairingId) return;
    const { account } = session;
    const signal = requestSignal ? AbortSignal.any([session.signal, requestSignal]) : session.signal;
    const credential = await vault.open({ account }).catch((error: unknown) => {
      if (!signal.aborted) report?.({ operation: 'messaging.vault.open', error });
      return undefined;
    });
    const current = () => isCurrent({ previous: session, read, pairingId });
    if (!credential || signal.aborted || !current()) return;
    return { credential, peer, current, signal };
  };
}

function rejectsReply({ reply, approval, peer, allowPairedSenderAcrossChats }: Pick<Outbound, 'reply' | 'approval'> & {
  peer: Peer; allowPairedSenderAcrossChats?: boolean;
}) {
  return Boolean(reply && (approval || reply.peer.userId !== peer.userId || (!allowPairedSenderAcrossChats && reply.peer.chatId !== peer.chatId)));
}

export function bindOutbound(ports: SendPorts) {
  const { channel, approvals, allowPairedSenderAcrossChats } = ports;
  const record = bindReplyRecording(ports);
  const recipient = bindRecipient(ports);
  return async ({ pairingId, text, approval, reply, signal: requestSignal }: Outbound): Promise<SendResult> => {
    const target = await recipient({ pairingId, signal: requestSignal });
    if (!target) return { kind: 'permanent-failure' };
    const { credential, peer, current, signal } = target;
    if (rejectsReply({ reply, approval, peer, allowPairedSenderAcrossChats })) return { kind: 'permanent-failure' };
    if (approval && !approvals.pending(approval)) return { kind: 'permanent-failure' };
    const receiver = reply?.peer ?? peer;
    const delivery = await channel.send({ credential, peer: receiver, text, requestReply: Boolean(approval), grant: channel.admit?.({ peer: receiver, text }),
      ...(reply?.context === undefined ? {} : { context: reply.context }), signal });
    record({ delivery, approval, pairingId, current });
    return delivery;
  };
}

export function bindAttachment(ports: SendPorts) {
  const recipient = bindRecipient(ports);
  return async ({ pairingId, attachment, signal }: { pairingId: string; attachment: ChannelAttachment; signal?: AbortSignal }): Promise<Delivery> => {
    if (!ports.channel.attach) return { kind: 'permanent-failure' };
    const target = await recipient({ pairingId, signal });
    if (!target) return { kind: 'permanent-failure' };
    const grant = ports.channel.admit?.({ peer: target.peer, attachment });
    return ports.channel.attach({ credential: target.credential, peer: target.peer, signal: target.signal, attachment, grant });
  };
}

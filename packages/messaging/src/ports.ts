export type Peer = { chatId: string; userId: string };
export type Account = { id: string; label: string };
export type Pairing = Peer & { id: string; pairedAt: number };
export type ApprovalTarget = { id: string; expiresAt: number };
export type Decision = 'approve' | 'reject';

export type Delivery =
  | { kind: 'delivered'; messageId: string }
  | { kind: 'permanent-failure' | 'confirmed-no-effect' | 'uncertain' };

export type Incoming = { cursor: number; message?: Peer & {
  text: string; replyTo?: { messageId: string; userId: string };
} };

export interface ChannelAdapter {
  inspect(input: { credential: string; signal: AbortSignal }): Promise<Account>;
  poll(input: { credential: string; cursor?: number; signal: AbortSignal }): Promise<readonly Incoming[]>;
  send(input: {
    credential: string; peer: Peer; text: string; requestReply: boolean; signal: AbortSignal;
  }): Promise<Delivery>;
}

/** The host owns credential storage and exposes non-secret account metadata separately. */
export interface ChannelVault {
  account(input: Record<string, never>): Account | undefined;
  save(input: { account: Account; credential: string }): Promise<void>;
  open(input: { account: Account }): Promise<string | undefined>;
  remove(input: { account: Account }): Promise<void>;
}

export interface MessagingStore {
  pairing(input: { accountId: string }): Pairing | undefined;
  pair(input: { accountId: string; pairing: Pairing }): void;
  unpair(input: { accountId: string }): void;
  cursor(input: { accountId: string; at: number }): number | undefined;
  advance(input: { accountId: string; cursor: number; at: number }): void;
  replyTarget(input: { pairingId: string; messageId: string; at: number }): ApprovalTarget | undefined;
  recordReply(input: { pairingId: string; messageId: string; approval: ApprovalTarget; at: number }): void;
}

export interface ApprovalsPort {
  pending(input: ApprovalTarget): boolean;
  decide(input: ApprovalTarget & { decision: Decision }): boolean;
}

export type IgnoredMessage = 'unsupported-message' | 'pairing-code-required' | 'unpaired-sender'
  | 'unsupported-reply' | 'review-unavailable';

export type MessagingPorts = {
  channel: ChannelAdapter;
  vault: ChannelVault;
  store: MessagingStore;
  approvals: ApprovalsPort;
  now: () => number;
  newId: () => string;
  pairingCommand?: (code: string) => string;
  newCode: () => string;
  logIgnored: (input: { reason: IgnoredMessage }) => void;
  signal: AbortSignal;
};

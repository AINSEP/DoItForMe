export type Peer = { chatId: string; userId: string };
export type Account = { id: string; label: string };
export type Pairing = Peer & { id: string; pairedAt: number };
export type ApprovalTarget = { id: string; expiresAt: number };
export type Decision = 'approve' | 'reject';

export type Delivery =
  | { kind: 'delivered'; messageId: string; confirmation?: 'accepted' }
  | { kind: 'permanent-failure' | 'confirmed-no-effect' | 'uncertain' };

export type ChannelAttachment = { name: string; mime: string; base64: string };
export type VoiceReference = { id: string; at: number };

type Message = Peer & { text: string; voice?: VoiceReference; replyTo?: { messageId: string; userId: string } };
type MessageEvent = { id: string; at: number; context?: string };
export type Incoming = { cursor: number; at?: number; message?: Message & { event?: MessageEvent } };
export type ReceivedMessage = Message & MessageEvent;
export type WebhookMessage = NonNullable<Incoming['message']> & { id: string; at: number };
export type WebhookReceipt = { messageId: string; chatId: string; state: 'sent' | 'delivered' | 'read' | 'failed'; at: number };
export type WebhookRequest = { method: 'GET'; query: string } | { method: 'POST'; signature: string; body: string };
export type WebhookResponse = { status: 200 | 400 | 403 | 413 | 503; body?: string };
export type WebhookResult = WebhookResponse & { messages?: WebhookMessage[]; receipts?: WebhookReceipt[] };

export interface ChannelAdapter {
  inspect(input: { credential: string; signal: AbortSignal }): Promise<Account>;
  poll?(input: { credential: string; cursor?: number; signal: AbortSignal }): Promise<readonly Incoming[]>;
  stopPolling?(): void;
  webhook?(input: { credential: string; request: WebhookRequest; signal: AbortSignal }): Promise<WebhookResult>;
  attach?(input: { credential: string; peer: Peer; attachment: ChannelAttachment; signal: AbortSignal }): Promise<Delivery>;
  send(input: {
    credential: string; peer: Peer; text: string; requestReply: boolean; context?: string; signal: AbortSignal;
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
  enabled?: () => boolean;
  replyResults?: boolean;
  allowPairedSenderAcrossChats?: boolean;
  events?: {
    claim: (input: { accountId: string; id: string; at: number }) => boolean;
    release: (input: { accountId: string; id: string }) => void;
    receive: (input: {
      pairing: Pairing; text: string; signal: AbortSignal; reply?: (text: string) => Promise<Delivery>;
    }) => Promise<void>;
    voice?: (input: { voice: VoiceReference; credential: string; signal: AbortSignal }) => void;
    receipt: (input: WebhookReceipt & { pairingId: string }) => void;
  };
};

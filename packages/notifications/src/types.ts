import type { DispatchResult, FencedOutboxPort } from '@jini-ai/infra/events/outbox';

export const notificationSeverities = ['critical', 'high', 'normal', 'low'] as const;
export type NotificationSeverity = typeof notificationSeverities[number];

export interface NotificationEvent {
  id: string;
  name: string;
  at: number;
  title: string;
  body: string;
  severity: NotificationSeverity;
}

export interface QuietHours {
  start: string;
  end: string;
}

export interface NotificationPreferences<T extends string> {
  triggers: Record<T, boolean>;
  quietHours: QuietHours | null;
}

export type DeliveryStatus = 'pending' | 'leased' | 'dispatching' | 'delivered' | 'denied' | 'failed' | 'uncertain';

export type NotificationEntry<E> = {
  event: E;
  readAt: number | null;
  status: DeliveryStatus;
  attempts: number;
};

export interface NotificationChannel<E> {
  send(input: { deliveryId: string; event: E }): Promise<DispatchResult>;
}

export interface NotificationStore<E extends NotificationEvent> {
  outbox: FencedOutboxPort<E>;
  record(input: { event: E; channels: readonly string[]; now: number }): boolean;
  getPreferences(): NotificationPreferences<E['name']> | undefined;
  putPreferences(input: { preferences: NotificationPreferences<E['name']> }): void;
  list(input: { channel: string; limit: number }): NotificationEntry<E>[];
  find(input: { channel: string; id: string }): E | undefined;
  urgent(input: { channel: string; limit: number }): { critical: number; high: number; events: E[] };
  unreadCount(input: { channel: string }): number;
  markRead(input: { channel: string; id?: string; at: number }): boolean;
  eventForDelivery(input: { channel: string; deliveryId: string }): E | undefined;
  retry(input: { channel: string; id: string; now: number }): boolean;
}

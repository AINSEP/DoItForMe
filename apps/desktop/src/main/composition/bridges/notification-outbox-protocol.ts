import type { FencedOutboxPort } from '@jini-ai/infra/events/outbox';
import type { DesktopNotification } from '@difm/contracts';

export type Outbox = Pick<FencedOutboxPort<DesktopNotification>, 'claimReady' | 'recoverExpired' | 'beginDispatch' | 'complete'>;
export type Method = keyof Outbox;
export type OutboxRequest = { [K in Method]: { id: number; method: K; input: Parameters<Outbox[K]>[0] } }[Method];
export type Result = Awaited<ReturnType<Outbox[Method]>>;
export type OutboxResponse = { id: number } & ({ result: Result } | { error: unknown });

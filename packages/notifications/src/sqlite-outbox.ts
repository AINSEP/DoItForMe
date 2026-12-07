import type { DatabaseSync } from 'node:sqlite';
import type { Completion, Fence, FencedOutboxPort } from '@jini-ai/infra/events/outbox';
import type { NotificationEvent } from './types.js';

type Ports = { db: DatabaseSync; newId: () => string };
type ClaimRow = { id: string; event: string; eventId: string; attempts: number };
const allowed: Record<Completion['status'], string> = {
  denied: '["leased"]',
  delivered: '["dispatching"]',
  pending: '["dispatching"]',
  failed: '["leased","dispatching"]',
  uncertain: '["leased","dispatching"]',
  // Cancellation is an outbox control, not a fenced completion of a delivery attempt.
  cancelled: '[]',
};

function fenceValues({ id, scope, claimToken, nowIso }: Fence) {
  return [id, scope, claimToken, Date.parse(nowIso)] as const;
}

export function bindOutbox<E extends NotificationEvent>({ db, newId }: Ports): FencedOutboxPort<E> {
  const claim = db.prepare(`UPDATE notifications_outbox SET status = 'leased', claim_token = ?, lease_expires_at = ?, attempts = attempts + 1
    WHERE id IN (SELECT id FROM notifications_outbox WHERE channel = ? AND status = 'pending' AND next_at <= ?
      ORDER BY next_at, id LIMIT ?)
    RETURNING id, event_id AS eventId, attempts - attempts_at_retry AS attempts,
      (SELECT event FROM notifications_events WHERE notifications_events.id = notifications_outbox.event_id) AS event`);
  const recover = db.prepare(`UPDATE notifications_outbox SET
    status = CASE status WHEN 'leased' THEN 'pending' ELSE 'uncertain' END, claim_token = NULL, lease_expires_at = NULL
    WHERE id IN (SELECT id FROM notifications_outbox WHERE channel = ? AND status IN ('leased','dispatching')
      AND lease_expires_at <= ? ORDER BY lease_expires_at, id LIMIT ?)`);
  const begin = db.prepare(`UPDATE notifications_outbox SET status = 'dispatching'
    WHERE id = ? AND channel = ? AND claim_token = ? AND lease_expires_at > ? AND status = 'leased'`);
  const complete = db.prepare(`UPDATE notifications_outbox SET status = ?, next_at = ?, claim_token = NULL, lease_expires_at = NULL
    WHERE id = ? AND channel = ? AND claim_token = ? AND lease_expires_at > ?
      AND status IN (SELECT value FROM json_each(?))`);
  return {
    claimReady: async ({ scope, batchSize, nowIso, claimLeaseMs }) => {
      const now = Date.parse(nowIso);
      const claimToken = newId();
      const expiresAt = now + claimLeaseMs;
      const leaseExpiresAt = new Date(expiresAt).toISOString();
      const rows = claim.all(claimToken, expiresAt, scope, now, batchSize) as ClaimRow[];
      return rows.map(({ id, event, eventId, attempts }) => ({ id, event: JSON.parse(event) as E,
        idempotencyKey: eventId, attempts, claimToken, leaseExpiresAt, scope }));
    },
    recoverExpired: async ({ scope, nowIso, limit }) => Number(recover.run(scope, Date.parse(nowIso), limit).changes),
    beginDispatch: async (input) => Boolean(begin.run(...fenceValues(input)).changes),
    complete: async (input) => {
      const { completion } = input;
      const next = completion.status === 'pending' ? Date.parse(completion.nextAttemptAt) : Date.parse(input.nowIso);
      return Boolean(complete.run(completion.status, next, ...fenceValues(input), allowed[completion.status]).changes);
    },
  };
}

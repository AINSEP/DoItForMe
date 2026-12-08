import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { WebhookReceipt } from '../core/messaging/ports.js';

const receiveRetention = 24 * 60 * 60_000;
const receiptRetention = 30 * receiveRetention;

export function createMessagingEvents({ db, channel }: { db: DatabaseSync; channel: string }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS messaging_inbound_claims (
      key TEXT PRIMARY KEY, received_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS messaging_inbound_claim_age ON messaging_inbound_claims(received_at);
    CREATE TABLE IF NOT EXISTS messaging_send_receipts (
      pairing_id TEXT NOT NULL REFERENCES messaging_pairings(id) ON DELETE CASCADE,
      message_id TEXT NOT NULL, state TEXT NOT NULL, updated_at INTEGER NOT NULL,
      PRIMARY KEY (pairing_id, message_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS messaging_send_receipt_age ON messaging_send_receipts(updated_at);
  `);
  const claim = db.prepare('INSERT OR IGNORE INTO messaging_inbound_claims (key, received_at) VALUES (?, ?)');
  const pruneClaims = db.prepare('DELETE FROM messaging_inbound_claims WHERE received_at <= ?');
  const release = db.prepare('DELETE FROM messaging_inbound_claims WHERE key = ?');
  const key = ({ accountId, id }: { accountId: string; id: string }) =>
    createHash('sha256').update(JSON.stringify([channel, accountId, id])).digest('hex');
  const insert = db.prepare(`INSERT OR IGNORE INTO messaging_send_receipts (pairing_id, message_id, state, updated_at)
    SELECT id, ?, ?, ? FROM messaging_pairings WHERE id = ?`);
  const pruneReceipts = db.prepare('DELETE FROM messaging_send_receipts WHERE updated_at <= ?');
  const lookup = db.prepare(`SELECT state, updated_at AS updatedAt FROM messaging_send_receipts
    WHERE pairing_id = ? AND message_id = ? AND updated_at > ?`);
  const update = db.prepare(`UPDATE messaging_send_receipts SET state = ?, updated_at = MAX(updated_at, ?)
    WHERE pairing_id = ? AND message_id = ? AND CASE ?
      WHEN 'sent' THEN state = 'accepted'
      WHEN 'failed' THEN state IN ('accepted', 'sent') AND updated_at <= ?
      WHEN 'delivered' THEN state != 'read'
      WHEN 'read' THEN state != 'read'
      ELSE 0 END`);
  return {
    claim: ({ at, ...input }: { accountId: string; id: string; at: number }) => {
      pruneClaims.run(at - receiveRetention);
      return Boolean(claim.run(key(input), at).changes);
    },
    release: (input: { accountId: string; id: string }) => { release.run(key(input)); },
    record: ({ pairingId, messageId, state, at }: { pairingId: string; messageId: string; state: 'accepted' | 'sent'; at: number }) => {
      pruneReceipts.run(at - receiptRetention);
      insert.run(messageId, state, Math.floor(at / 1000) * 1000, pairingId);
    },
    lookup: ({ pairingId, messageId, at }: { pairingId: string; messageId: string; at: number }) =>
      lookup.get(pairingId, messageId, at - receiptRetention),
    receipt: ({ pairingId, messageId, state, at }: WebhookReceipt & { pairingId: string }) => {
      if (at > Date.now() + 60_000 || at < Date.now() - receiptRetention) return;
      update.run(state, at, pairingId, messageId, state, at);
    },
  };
}

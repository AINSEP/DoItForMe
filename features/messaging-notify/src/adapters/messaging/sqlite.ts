import type { DatabaseSync } from 'node:sqlite';
import type { ApprovalTarget, MessagingStore, Pairing } from '../../core/messaging/ports.js';

export { migrateMessaging } from './messaging-migration.js';
type Ports = { db: Pick<DatabaseSync, 'prepare'>; namespace?: string };

function accountKey({ accountId, namespace }: { accountId: string; namespace?: string }) {
  return namespace ? `${namespace}:${accountId}` : accountId;
}
const cursorMaxAge = 6 * 24 * 60 * 60_000;

function bindPairing({ db, namespace }: Ports): Pick<MessagingStore, 'pairing' | 'pair' | 'unpair'> {
  const find = db.prepare(`SELECT id, chat_id AS chatId, user_id AS userId, paired_at AS pairedAt
    FROM messaging_pairings WHERE account_id = ?`);
  const pair = db.prepare('INSERT INTO messaging_pairings (account_id, id, chat_id, user_id, paired_at) VALUES (?, ?, ?, ?, ?)');
  const unpair = db.prepare('DELETE FROM messaging_pairings WHERE account_id = ?');
  return {
    pairing: ({ accountId }) => find.get(accountKey({ accountId, namespace })) as Pairing | undefined,
    pair: ({ accountId, pairing }) => { pair.run(accountKey({ accountId, namespace }), pairing.id, pairing.chatId, pairing.userId, pairing.pairedAt); },
    unpair: ({ accountId }) => { unpair.run(accountKey({ accountId, namespace })); },
  };
}

function bindCursor({ db, namespace }: Ports): Pick<MessagingStore, 'cursor' | 'advance'> {
  const find = db.prepare('SELECT cursor FROM messaging_cursors WHERE account_id = ? AND updated_at > ?');
  const advance = db.prepare(`INSERT INTO messaging_cursors (account_id, cursor, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(account_id) DO UPDATE SET cursor = excluded.cursor, updated_at = excluded.updated_at`);
  return {
    cursor: ({ accountId, at }) => (find.get(accountKey({ accountId, namespace }), at - cursorMaxAge) as { cursor: number } | undefined)?.cursor,
    advance: ({ accountId, cursor, at }) => { advance.run(accountKey({ accountId, namespace }), cursor, at); },
  };
}

function bindReplies({ db }: Ports): Pick<MessagingStore, 'recordReply' | 'replyTarget'> {
  const find = db.prepare(`SELECT approval_id AS id, expires_at AS expiresAt FROM messaging_replies
    WHERE pairing_id = ? AND message_id = ? AND expires_at > ?`);
  const insert = db.prepare(`INSERT INTO messaging_replies (pairing_id, message_id, approval_id, expires_at)
    SELECT id, ?, ?, ? FROM messaging_pairings WHERE id = ?`);
  const prune = db.prepare('DELETE FROM messaging_replies WHERE expires_at <= ?');
  return {
    replyTarget: ({ pairingId, messageId, at }) => find.get(pairingId, messageId, at) as ApprovalTarget | undefined,
    recordReply: ({ pairingId, messageId, approval, at }) => {
      prune.run(at);
      insert.run(messageId, approval.id, approval.expiresAt, pairingId);
    },
  };
}

export function createSqliteMessagingStore(ports: Ports): MessagingStore {
  return { ...bindPairing(ports), ...bindCursor(ports), ...bindReplies(ports) };
}

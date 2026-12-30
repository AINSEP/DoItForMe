import type { DatabaseSync } from 'node:sqlite';
import { transaction } from '@difm/storage/transaction';
import type { EventLink, MappedEvent } from '../../core/event-links/types.ts';
import { EventTaskRefusal, type bindEventTaskCreation } from './create-task.ts';
import type { bindEventLinks } from './links.ts';

type Ports = {
  db: DatabaseSync;
  findLink: ReturnType<typeof bindEventLinks>['findLink'];
  create: ReturnType<typeof bindEventTaskCreation>;
  now: () => number;
};

type AttentionRow = {
  id: string; linkId: string; title: string | null; details: string | null; receivedAt: number;
  reason: EventTaskRefusal['reason'];
};
const retentionMs = 90 * 24 * 60 * 60 * 1000;

function bindTaskAttempt({ db, create, now }: Ports) {
  const attention = db.prepare('UPDATE task_incoming_events SET reason = ? WHERE id = ?');
  const handled = db.prepare('UPDATE task_incoming_events SET handled_at = ?, reason = NULL WHERE id = ?');
  const attempt = (link: EventLink, event: Pick<MappedEvent, 'id' | 'fields'>) => {
    try {
      transaction(db, () => create(link, event.fields));
      handled.run(now(), event.id);
    } catch (error) {
      if (!(error instanceof EventTaskRefusal)) throw error;
      attention.run(error.reason, event.id);
    }
  };
  return { attempt, handled };
}

function bindAttention({ db, findLink, now }: Ports, { attempt, handled }: ReturnType<typeof bindTaskAttempt>) {
  const pending = `SELECT id, link_id AS linkId, title, details, received_at AS receivedAt, reason
    FROM task_incoming_events WHERE reason IS NOT NULL`;
  const read = db.prepare(pending + ' AND id = ?');
  const list = db.prepare(pending + ' ORDER BY received_at DESC');
  const open = db.prepare('SELECT count(*) AS count FROM task_incoming_events WHERE link_id = ? AND handled_at IS NULL');
  return {
    attention: () => list.all() as AttentionRow[],
    find: (id: string) => read.get(id) as AttentionRow | undefined,
    /** Events a link still holds, which deleting the link removes with it. */
    pending: (linkId: string) => (open.get(linkId) as { count: number }).count,
    /** Why an event is still waiting; undefined once a task was made or it was dismissed. */
    failure: (id: string) => (read.get(id) as AttentionRow | undefined)?.reason,
    retry: (id: string) => transaction(db, () => {
      const row = read.get(id) as AttentionRow | undefined;
      if (!row) return false;
      const link = findLink(row.linkId);
      if (!link) return false;
      const fields = row.title === null ? null : { title: row.title, ...(row.details !== null && { details: row.details }) };
      attempt(link, { id, fields });
      return true;
    }),
    dismiss: (id: string) => transaction(db, () => Boolean(read.get(id)) && handled.run(now(), id).changes === 1),
  };
}

export function bindIncomingEvents(ports: Ports) {
  const { db, now, findLink } = ports;
  const insert = db.prepare(`INSERT INTO task_incoming_events (id, link_id, duplicate_key, body_hash, title, details, received_at)
    VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(link_id, duplicate_key) DO NOTHING`);
  const cleanup = db.prepare('DELETE FROM task_incoming_events WHERE handled_at < ?');
  const processing = bindTaskAttempt(ports);
  return {
    ...bindAttention(ports, processing),
    record: (link: EventLink, event: MappedEvent) => transaction(db, () => {
      const current = findLink(link.id);
      if (!current || current.paused) return false;
      if ('revision' in link && current.revision !== link.revision) throw new Error('Event link changed during receipt.');
      cleanup.run(now() - retentionMs);
      const { id, fields, duplicateKey, bodyHash, receivedAt } = event;
      const inserted = insert.run(id, link.id, duplicateKey, bodyHash, fields?.title ?? null, fields?.details ?? null, receivedAt);
      if (inserted.changes) processing.attempt(current, event);
      return true;
    }),
  };
}

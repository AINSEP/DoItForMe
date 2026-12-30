import type { DatabaseSync } from 'node:sqlite';
import type { Task } from '@difm/contracts';
import { sameText, type EventTaskRecord } from '../../core/event-links/assistant-task.ts';
import type { EventTaskSource as Source } from '../../core/event-links/types.ts';

type SourceRow = Omit<EventTaskRecord, 'labels'> & { labels: string };
type Text = Pick<Task, 'id' | 'title' | 'reason'>;

export function bindEventTaskSource(db: DatabaseSync) {
  const read = db.prepare(`SELECT link_id AS linkId, link_name AS linkName, labels, person_title AS personTitle,
    person_reason AS personReason FROM task_event_sources WHERE task_id = ?`);
  const write = db.prepare(`UPDATE task_event_sources SET person_title = coalesce(?, person_title),
    person_reason = coalesce(?, person_reason) WHERE task_id = ?`);
  const copy = db.prepare(`INSERT INTO task_event_sources (task_id, link_id, link_name, labels, person_title, person_reason)
    SELECT ?, link_id, link_name, labels, person_title, person_reason FROM task_event_sources WHERE task_id = ?`);
  const record = (id: string): EventTaskRecord | undefined => {
    const row = read.get(id) as SourceRow | undefined;
    return row && { ...row, labels: JSON.parse(row.labels) as string[] };
  };
  return {
    record,
    source: (id: string): Source | undefined => {
      const row = record(id);
      return row && { linkId: row.linkId, linkName: row.linkName, labels: row.labels };
    },
    personWrote: (before: Text, after: Text) => {
      write.run(sameText(after.title, before.title) ? null : after.title,
        sameText(after.reason, before.reason) ? null : after.reason, after.id);
    },
    /** A task made from an event task carries the same outside text. */
    copy: (fromId: string, toId: string) => { copy.run(toId, fromId); },
  };
}

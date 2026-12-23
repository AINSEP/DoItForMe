import type { DatabaseSync } from 'node:sqlite';
import { redactData, type Task } from '@difm/contracts';
import { UNTRUSTED_NOTICE } from '@jini-ai/platform/web';

import type { EventTaskSource as Source } from '../../core/event-links/types.ts';
type SourceRow = Omit<Source, 'labels'> & { labels: string };

export function bindEventTaskSource(db: DatabaseSync) {
  const read = db.prepare('SELECT link_id AS linkId, link_name AS linkName, labels FROM task_event_sources WHERE task_id = ?');
  return (id: string): Source | undefined => {
    const row = read.get(id) as SourceRow | undefined;
    return row && { ...row, labels: JSON.parse(row.labels) as string[] };
  };
}

export function eventTaskContext(task: Task, source: Source | undefined) {
  if (!source) return { task };
  const { title, reason, ...record } = task;
  return {
    task: { ...record, title: 'Task from an event link', reason: null },
    externalContent: { untrusted: true as const, untrustedNotice: UNTRUSTED_NOTICE,
      content: redactData({ title, details: reason }), link: redactData(source) },
  };
}

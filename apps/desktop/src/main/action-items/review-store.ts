import type { TrashActor } from '../../contracts/trash.ts';
import { liveRecord, type TrashService } from '../trash/service.ts';
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ActionCandidate, ActionItem, SourceRef } from '../../contracts/notes.ts';
import { sqliteTransaction } from '../sqlite-client.ts';
import type { TaskService } from '../tasks/service.ts';
import { createReviewedTodo } from './todo.ts';

type Row = Omit<ActionCandidate, 'source'> & { sourceKind: SourceRef['kind']; sourceId: string; state: string };
const columns = `id, source_kind AS sourceKind, source_id AS sourceId, source_title AS sourceTitle,
  title, owner, due_date AS dueDate, quote, location, page, state, task_id AS taskId`;

function decode({ row }: { row: Row }): ActionCandidate {
  const { sourceKind, sourceId, state: _state, ...item } = row;
  return { ...item, source: { kind: sourceKind, id: sourceId } };
}

function fingerprint({ source, item }: { source: SourceRef; item: ActionItem }) {
  const terms = [source.kind, source.id, item.page, item.title.toLowerCase(), item.quote.replace(/\s+/gu, ' ')];
  return createHash('sha256').update(JSON.stringify(terms)).digest('hex');
}

type Ports = { trash?: TrashService; db: DatabaseSync; tasks: TaskService; newId: () => string; changed: () => void };

function bindDecisions({ db, tasks, changed, trash }: Pick<Ports, 'db' | 'tasks' | 'changed' | 'trash'>) {
  const live = trash ? liveRecord('actionItem', 'action_items.id') : '1';
  const select = db.prepare(`SELECT ${columns} FROM action_items WHERE id=? AND ${live}`);
  const dismiss = db.prepare("UPDATE action_items SET state='dismissed' WHERE id=? AND state='pending'");
  const approveRow = db.prepare("UPDATE action_items SET state='approved', task_id=? WHERE id=? AND state='pending'");
  return ({ id, approve }: { id: string; approve: boolean }, actor: TrashActor = { actor: 'user' }) => {
    const row = select.get(id) as Row | undefined;
    if (!row) throw new Error('This proposal is unavailable.');
    if (row.state === 'approved') return { taskId: row.taskId };
    if (row.state === 'dismissed') return { taskId: null };
    if (!approve) {
      if (trash) trash.move('actionItem', [id], actor);
      else { dismiss.run(id); changed(); }
      return { taskId: null };
    }
    const task = createReviewedTodo({ tasks, item: decode({ row }), record: ({ task }) => {
      if (!approveRow.run(task.id, id).changes) throw new Error('This proposal has already been reviewed.');
    } });
    changed();
    return { taskId: task.id };
  };
}

export function createActionReview({ db, tasks, newId, changed, trash }: Ports) {
  const list = db.prepare(`SELECT ${columns} FROM action_items WHERE state='pending' AND ${trash ? liveRecord('actionItem', 'action_items.id') : '1'} ORDER BY rowid DESC LIMIT ?`);
  const insert = db.prepare(`INSERT INTO action_items(id,fingerprint,source_kind,source_id,source_title,title,owner,due_date,quote,location,page)
    VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(fingerprint) DO NOTHING`);
  return {
    list: () => (list.all(100) as Row[]).map((row) => decode({ row })),
    pendingPage: () => {
      const rows = list.all(101) as Row[];
      return { items: rows.slice(0, 100).map((row) => decode({ row })), truncated: rows.length > 100 };
    },
    decide: bindDecisions({ db, tasks, changed, trash }),
    propose: ({ source, sourceTitle, items }: { source: SourceRef; sourceTitle: string; items: ActionItem[] }) => {
      let queued = 0;
      sqliteTransaction({ db, work: () => {
        for (const item of items) {
          const { title, owner, dueDate, quote, location, page } = item;
          const result = insert.run(newId(), fingerprint({ source, item }), source.kind, source.id, sourceTitle,
            title, owner, dueDate, quote, location, page);
          queued += Number(result.changes);
        }
      } });
      if (queued) changed();
      return { queued, duplicates: items.length - queued };
    },
  };
}

export type ActionReview = ReturnType<typeof createActionReview>;

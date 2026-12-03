import type { TrashActor } from '../../contracts/trash.ts';
import { liveRecord, type TrashService } from '../trash/service.ts';
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ActionCandidate, ActionItem, ActionReviewQuery, SourceRef } from '../../contracts/notes.ts';
import { sqliteTransaction } from '../sqlite-client.ts';
import type { TaskService } from '../tasks/service.ts';
import { createReviewedAction } from './todo.ts';

type Row = Omit<ActionCandidate, 'source'> & { sourceKind: SourceRef['kind']; sourceId: string; state: string };
const columns = `id, source_kind AS sourceKind, source_id AS sourceId, source_title AS sourceTitle,
  kind, title, owner, due_date AS dueDate, quote, location, page, state, task_id AS taskId`;

function decode({ row }: { row: Row }): ActionCandidate {
  const { sourceKind, sourceId, state: _state, ...item } = row;
  return { ...item, source: { kind: sourceKind, id: sourceId } };
}

function fingerprint({ source, item }: { source: SourceRef; item: ActionItem }) {
  const terms = [source.kind, source.id, item.page, item.title.toLowerCase(), item.quote.replace(/\s+/gu, ' ')];
  if (item.kind === 'meeting-decision') terms.push(item.kind);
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
    const task = createReviewedAction({ tasks, item: decode({ row }), record: ({ task }) => {
      if (!approveRow.run(task.id, id).changes) throw new Error('This proposal has already been reviewed.');
    } });
    changed();
    return { taskId: task.id };
  };
}

function bindReviewPages(db: DatabaseSync, pending: string) {
  const pages = db.prepare(`SELECT ${columns} FROM action_items WHERE ${pending} ORDER BY rowid DESC LIMIT ? OFFSET ?`);
  const count = db.prepare(`SELECT count(*) AS total FROM action_items WHERE ${pending}`);
  const newer = db.prepare(`SELECT count(*) AS total FROM action_items WHERE ${pending}
    AND rowid > (SELECT rowid FROM action_items WHERE id=? AND ${pending})`);
  return ({ offset = 0, focus }: ActionReviewQuery) => {
    const pageSize = 20;
    const total = Number(count.get()?.total);
    const selected = focus ? Number(newer.get(focus)?.total) : offset;
    const pageOffset = Math.floor(Math.min(selected, Math.max(0, total - 1)) / pageSize) * pageSize;
    return { items: (pages.all(pageSize, pageOffset) as Row[]).map((row) => decode({ row })), offset: pageOffset, total };
  };
}

export function createActionReview({ db, tasks, newId, changed, trash }: Ports) {
  const pending = `state='pending' AND ${trash ? liveRecord('actionItem', 'action_items.id') : '1'}`;
  const list = db.prepare(`SELECT ${columns}, rowid AS cursor FROM action_items WHERE ${pending} AND rowid < ? ORDER BY rowid DESC LIMIT ?`);
  const find = db.prepare(`SELECT ${columns} FROM action_items WHERE ${pending} AND id=?`);
  const read = (limit: number, before = Number.MAX_SAFE_INTEGER) => list.all(before, limit) as (Row & { cursor: number })[];
  const item = ({ cursor: _cursor, ...row }: Row & { cursor: number }) => decode({ row });
  const insert = db.prepare(`INSERT INTO action_items(id,fingerprint,source_kind,source_id,source_title,kind,title,owner,due_date,quote,location,page)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(fingerprint) DO NOTHING RETURNING id`);
  const findDuplicate = db.prepare(`SELECT id FROM action_items WHERE ${pending} AND fingerprint=?`);
  return {
    list: () => read(100).map(item),
    pendingItem: (id: string) => {
      const row = find.get(id) as Row | undefined;
      return row && decode({ row });
    },
    page: (before?: number) => {
      const rows = read(26, before);
      return { items: rows.slice(0, 25).map(item), next: rows.length > 25 ? rows[24]?.cursor : undefined };
    },
    listPage: bindReviewPages(db, pending),
    pendingPage: () => {
      const rows = read(101);
      return { items: rows.slice(0, 100).map(item), truncated: rows.length > 100 };
    },
    decide: bindDecisions({ db, tasks, changed, trash }),
    propose: ({ source, sourceTitle, items }: { source: SourceRef; sourceTitle: string; items: ActionItem[] }) => {
      let queued = 0;
      const proposals = new Map<string, string>();
      sqliteTransaction({ db, work: () => {
        for (const item of items) {
          const { kind = 'todo', title, owner, dueDate, quote, location, page } = item;
          const key = fingerprint({ source, item });
          const inserted = insert.get(newId(), key, source.kind, source.id, sourceTitle, kind, title, owner, dueDate, quote, location, page);
          const existing = inserted ?? findDuplicate.get(key);
          if (existing) proposals.set(String(existing['id']), title);
          if (inserted) queued++;
        }
      } });
      if (queued) changed();
      return { queued, duplicates: items.length - queued, items: [...proposals].map(([id, title]) => ({ id, title })) };
    },
  };
}

export type ActionReview = ReturnType<typeof createActionReview>;

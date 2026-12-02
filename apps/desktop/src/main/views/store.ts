import { initializeTrash, liveRecord } from '../trash/service.ts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { checkViewDraft, draftOf, lookupBinding, type PersistedView, type ViewDraft, type ViewPatch, type ViewSummary, type ViewTarget } from '../../contracts/views.ts';

type ViewRow = { id: string; conversation_id: string | null; revision: number; saved: number; pinned: number; draft: string; history: string };
type StoredView = { view: PersistedView; history: ViewDraft[]; conversationId: string | null };

function readRow(row: ViewRow): StoredView {
  const history = JSON.parse(row.history) as ViewDraft[];
  return { conversationId: row.conversation_id, history, view: {
    ...JSON.parse(row.draft) as ViewDraft, id: row.id, revision: row.revision,
    saved: Boolean(row.saved), pinned: Boolean(row.pinned), canUndo: history.length > 0,
  } };
}

export function applyViewPatches(previous: ViewDraft, patches: ViewPatch[]) {
  const draft = structuredClone(draftOf(previous));
  const nodes = new Map(draft.spec.nodes.map((node) => [node.id, node]));
  const bindings = new Map(draft.bindings.map((binding) => [`${binding.node}.${binding.slot}`, binding]));
  const params = new Map(Object.entries(draft.params));
  for (const patch of patches) {
    switch (patch.op) {
      case 'title': draft.spec.title = patch.value; break;
      case 'root': draft.spec.root = patch.value; break;
      case 'putNode': nodes.set(patch.node.id, patch.node); break;
      case 'removeNode': nodes.delete(patch.id); break;
      case 'putBinding': bindings.set(`${patch.binding.node}.${patch.binding.slot}`, patch.binding); break;
      case 'removeBinding': bindings.delete(`${patch.node}.${patch.slot}`); break;
      case 'setParam': params.set(patch.name, patch.value); break;
      case 'removeParam': params.delete(patch.name); break;
    }
  }
  return checkViewDraft({ spec: { ...draft.spec, nodes: [...nodes.values()] }, bindings: [...bindings.values()], params: Object.fromEntries(params) });
}

function canEditSlot(view: PersistedView, node: ViewDraft['spec']['nodes'][number], slot: 'rows' | 'items') {
  if (slot === 'items') return node.component === 'Checklist';
  const flag = lookupBinding(view.bindings, node.id, 'editable')?.source;
  return node.component === 'DataTable' && (flag?.kind === 'literal' ? flag.value : node.props['editable']) === true;
}

export function updateLiteralSlot({ view, nodeId, slot, value }: {
  view: PersistedView; nodeId: string; slot: 'rows' | 'items'; value: ViewDraft['params'][string];
}): ViewDraft {
  const draft = structuredClone(draftOf(view));
  const node = draft.spec.nodes.find(({ id }) => id === nodeId);
  const binding = lookupBinding(draft.bindings, nodeId, slot);
  if (!node || !canEditSlot(view, node, slot) || (binding && binding.source.kind !== 'literal')) throw new Error('This slot needs an action to save changes.');
  if (binding?.source.kind === 'literal') binding.source.value = value;
  else node.props[slot] = value;
  return draft;
}

function openViewRecords({ db, changed }: { db: DatabaseSync; changed: () => void }) {
  initializeTrash(db);
  db.exec(`CREATE TABLE IF NOT EXISTS editable_views (
    id TEXT PRIMARY KEY, conversation_id TEXT, revision INTEGER NOT NULL,
    saved INTEGER NOT NULL, pinned INTEGER NOT NULL, draft TEXT NOT NULL, history TEXT NOT NULL
  ) STRICT`);
  const read = db.prepare(`SELECT * FROM editable_views WHERE id = ? AND ${liveRecord('view', 'editable_views.id')}`);
  const summaries = db.prepare(`SELECT id, pinned, revision, json_extract(draft, '$.spec.title') AS title FROM editable_views
    WHERE saved = 1 AND ${liveRecord('view', 'editable_views.id')} ORDER BY rowid DESC`);
  const insert = db.prepare('INSERT INTO editable_views VALUES (?, ?, 1, ?, 0, ?, ?)');
  const update = db.prepare('UPDATE editable_views SET draft = ?, history = ?, saved = ?, pinned = ?, revision = revision + 1 WHERE id = ? AND revision = ?');
  const get = ({ id, conversationId }: { id: string; conversationId?: string }) => {
    const row = read.get(id) as ViewRow | undefined;
    if (!row || (conversationId !== undefined && row.conversation_id !== conversationId)) throw new Error('This view is unavailable.');
    return readRow(row);
  };
  const current = ({ id, revision }: ViewTarget, conversationId?: string) => {
    const record = get({ id, conversationId });
    if (record.view.revision !== revision) throw new Error('This view changed. Reopen the latest revision and apply your edit again.');
    return record;
  };
  const commit = ({ view, history }: StoredView, target: ViewTarget) => {
    const result = update.run(JSON.stringify(draftOf(view)), JSON.stringify(history), Number(view.saved), Number(view.pinned), target.id, target.revision);
    if (!result.changes) throw new Error('This view changed. Reopen the latest revision and apply your edit again.');
    changed();
    return get(target).view;
  };
  return {
    commit,
    list: (): ViewSummary[] => (summaries.all() as (Omit<ViewSummary, 'pinned'> & { pinned: number })[])
      .map((row) => ({ ...row, pinned: Boolean(row.pinned) })),
    get, current,
    create: ({ draft, conversationId, saved }: { draft: ViewDraft; conversationId?: string; saved: boolean }) => {
      const id = randomUUID();
      insert.run(id, conversationId ?? null, Number(saved), JSON.stringify(checkViewDraft(draft)), '[]');
      changed();
      return get({ id }).view;
    },
    discardPlacement: ({ id }: { id: string }) => {
      db.prepare('DELETE FROM editable_views WHERE id = ? AND saved = 0 AND revision = 1').run(id);
      changed();
    },
  };
}

export function createViewStore(ports: Parameters<typeof openViewRecords>[0]) {
  const { commit, ...records } = openViewRecords(ports);
  const { current } = records;
  return {
    ...records,
    edit: (target: ViewTarget, draft: ViewDraft, conversationId?: string) => {
      const record = current(target, conversationId);
      const checked = checkViewDraft(draft);
      if (JSON.stringify(draftOf(record.view)) === JSON.stringify(checked)) return record.view;
      record.history = [...record.history, draftOf(record.view)].slice(-20);
      Object.assign(record.view, checked);
      return commit(record, target);
    },
    mark: (target: ViewTarget, pinned?: boolean) => {
      const record = current(target);
      if (record.view.saved && (pinned === undefined || pinned === record.view.pinned)) return record.view;
      record.view.saved = true;
      if (pinned !== undefined) record.view.pinned = pinned;
      return commit(record, target);
    },
    undo: (target: ViewTarget) => {
      const record = current(target);
      const previous = record.history.pop();
      if (!previous) throw new Error('There are no edits to undo.');
      Object.assign(record.view, previous);
      return commit(record, target);
    },
  };
}

export type ViewStore = ReturnType<typeof createViewStore>;

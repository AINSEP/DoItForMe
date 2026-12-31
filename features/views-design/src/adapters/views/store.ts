import type { mergeTemplateDraft } from './template-merge.ts';
import { createCustomViews } from '@jini-ai/canvas/views/core';
import { containerCatalog, slotBinding, viewDocument } from '../../core/views/custom-view.ts';
import { transaction } from '@difm/storage/transaction';
import { StaleInverseError } from '@difm/commands';
import type { ViewTrash } from '../trash.ts';
type TrashActor = Parameters<ViewTrash['move']>[2];
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { bindingKey, checkViewDraft, draftOf, pageMetadataSchema, type PageMetadata, type PersistedView, type ViewDraft, type ViewPatch, type ViewSummary, type ViewTarget } from '@difm/contracts';

type ViewRow = { id: string; conversation_id: string | null; revision: number; saved: number; pinned: number;
  draft: string; history: string; page_meta: string | null; pin_order: number; trashed: number };
type PageOrigin = Pick<PageMetadata, 'source' | 'template'>;
type HistoryEntry = { draft: ViewDraft; origin: PageOrigin };
type StoredView = { view: PersistedView; history: HistoryEntry[]; conversationId: string | null };
type PageCreate = { draft: ViewDraft; conversationId?: string; saved: boolean; pinned?: boolean; origin?: PageOrigin; intent?: string };
type StorePorts = { db: DatabaseSync; trash: ViewTrash; changed: () => void; validateWidgets?: (draft: ViewDraft) => void };

const defaultOrigin: PageOrigin = { source: 'ai-composed' };
const originOf = ({ source, template }: PageOrigin): PageOrigin => ({ source, template });

function readRow(row: ViewRow): StoredView {
  const history = (JSON.parse(row.history) as (ViewDraft | HistoryEntry)[])
    .map((entry) => 'draft' in entry ? entry : { draft: entry, origin: defaultOrigin });
  const meta: PageMetadata = row.page_meta ? pageMetadataSchema.parse(JSON.parse(row.page_meta)) : {
    ...defaultOrigin, trashed: false, pinOrder: row.pin_order, publishedRevision: row.saved ? row.revision : null,
  };
  return { conversationId: row.conversation_id, history, view: {
    ...JSON.parse(row.draft) as ViewDraft, ...meta, trashed: Boolean(row.trashed), pinOrder: row.pin_order, id: row.id, revision: row.revision,
    saved: Boolean(row.saved), pinned: Boolean(row.pinned), canUndo: history.length > 0,
  } };
}

function applyViewPatches(previous: ViewDraft, patches: ViewPatch[]) {
  const draft = structuredClone(draftOf(previous));
  const nodes = new Map(draft.spec.nodes.map((node) => [node.id, node]));
  const bindings = new Map(draft.bindings.map((binding) => [bindingKey(binding), binding]));
  const params = new Map(Object.entries(draft.params));
  for (const patch of patches) {
    switch (patch.op) {
      case 'title': draft.spec.title = patch.value; break;
      case 'root': draft.spec.root = patch.value; break;
      case 'putNode': nodes.set(patch.node.id, patch.node); break;
      case 'removeNode': nodes.delete(patch.id); break;
      case 'putBinding': bindings.set(bindingKey(patch.binding), patch.binding); break;
      case 'removeBinding': bindings.delete(bindingKey(patch)); break;
      case 'setParam': params.set(patch.name, patch.value); break;
      case 'removeParam': params.delete(patch.name); break;
    }
  }
  return checkViewDraft({ spec: { ...draft.spec, nodes: [...nodes.values()] }, bindings: [...bindings.values()], params: Object.fromEntries(params) });
}

function migratePages({ db, trash }: StorePorts) {
  trash.initialize(db);
  db.exec(`CREATE TABLE IF NOT EXISTS editable_views (
    id TEXT PRIMARY KEY, conversation_id TEXT, revision INTEGER NOT NULL,
    saved INTEGER NOT NULL, pinned INTEGER NOT NULL, draft TEXT NOT NULL, history TEXT NOT NULL
  ) STRICT`);
  const columns = new Set(db.prepare('PRAGMA table_info(editable_views)').all().map(({ name }) => name));
  if (!columns.has('page_meta')) db.exec('ALTER TABLE editable_views ADD COLUMN page_meta TEXT');
  if (!columns.has('install_intent')) db.exec('ALTER TABLE editable_views ADD COLUMN install_intent TEXT');
  if (!columns.has('pin_order')) {
    transaction(db, () => db.exec(`
      ALTER TABLE editable_views ADD COLUMN pin_order INTEGER NOT NULL DEFAULT 0;
      UPDATE editable_views SET pin_order = (SELECT MAX(rowid) FROM editable_views) - rowid + 1 WHERE pinned = 1;
    `), 'deferred');
  }
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS editable_views_install_intent ON editable_views(install_intent);
    CREATE TABLE IF NOT EXISTS editable_view_pin_moves (
      id TEXT PRIMARY KEY, revision INTEGER NOT NULL, neighbor TEXT NOT NULL, neighbor_revision INTEGER NOT NULL
    ) STRICT`);
}

function readPageRecords({ db, changed, validateWidgets, trash }: StorePorts) {
  const trashed = 'NOT ' + trash.live('view', 'editable_views.id');
  const read = db.prepare(`SELECT *, ${trashed} AS trashed FROM editable_views WHERE id = ?`);
  const byIntent = db.prepare(`SELECT *, ${trashed} AS trashed FROM editable_views WHERE install_intent = ?`);
  const summaries = db.prepare(`SELECT id, pinned, revision, pin_order AS pinOrder,
      COALESCE(json_extract(page_meta, '$.source'), 'ai-composed') AS source,
      ${trashed} AS trashed, json_extract(draft, '$.spec.title') AS title
    FROM editable_views WHERE saved = 1 AND (${trashed}) = ?
    ORDER BY pinned DESC, pin_order ASC, rowid DESC`);
  const insert = db.prepare(`INSERT INTO editable_views
    (id, conversation_id, revision, saved, pinned, draft, history, page_meta, pin_order, install_intent)
    VALUES (?, ?, 1, ?, ?, ?, '[]', ?, ?, ?)`);
  const nextOrder = db.prepare('SELECT COALESCE(MAX(pin_order), 0) + 1 AS next FROM editable_views');
  const validate = (input: unknown) => {
    const draft = checkViewDraft(input);
    validateWidgets?.(draft);
    return draft;
  };
  const get = ({ id, conversationId, includeTrash = false }: { id: string; conversationId?: string; includeTrash?: boolean }) => {
    const row = read.get(id) as ViewRow | undefined;
    if (!row || (conversationId !== undefined && row.conversation_id !== conversationId)) throw new Error('This page is unavailable.');
    const record = readRow(row);
    if (record.view.trashed && !includeTrash) throw new Error('This page is in Trash.');
    return record;
  };
  return {
    get, validate,
    nextPinOrder: () => Number(nextOrder.get()?.['next']),
    list: ({ trashed = false } = {}): ViewSummary[] => (summaries.all(Number(trashed)) as
      (Omit<ViewSummary, 'pinned' | 'trashed'> & { pinned: number; trashed: number })[])
      .map((row) => ({ ...row, pinned: Boolean(row.pinned), trashed: Boolean(row.trashed) })),
    byIntent: (intent: string) => {
      const row = byIntent.get(intent) as ViewRow | undefined;
      return row && readRow(row).view;
    },
    create: ({ draft, conversationId, saved, pinned = false, origin = defaultOrigin, intent }: PageCreate) => {
      const id = randomUUID();
      const pinOrder = pinned ? Number(nextOrder.get()?.['next']) : 0;
      const meta: PageMetadata = { ...origin, trashed: false, pinOrder, publishedRevision: saved ? 1 : null };
      insert.run(id, conversationId ?? null, Number(saved), Number(pinned), JSON.stringify(validate(draft)), JSON.stringify(meta), pinOrder, intent ?? null);
      changed();
      return get({ id }).view;
    },
  };
}

type Records = ReturnType<typeof readPageRecords>;

function bindPageWrites({ db, changed }: StorePorts, records: Records) {
  const update = db.prepare(`UPDATE editable_views SET draft = ?, history = ?, saved = ?, pinned = ?, page_meta = ?, pin_order = ?, revision = revision + 1
    WHERE id = ? AND revision = ?`);
  const current = ({ id, revision }: ViewTarget, conversationId?: string, includeTrash = false) => {
    const record = records.get({ id, conversationId, includeTrash });
    if (record.view.revision !== revision) throw new StaleInverseError('This page changed. Reopen the latest revision and apply your edit again.');
    return record;
  };
  const write = ({ view, history }: StoredView) => {
    const { saved, pinned, pinOrder, revision } = view;
    const meta = pageMetadataSchema.parse({ ...view, publishedRevision: saved ? revision + 1 : null });
    const result = update.run(JSON.stringify(draftOf(view)), JSON.stringify(history), Number(saved), Number(pinned),
      JSON.stringify(meta), pinOrder, view.id, revision);
    if (!result.changes) throw new StaleInverseError('This page changed. Reopen the latest revision and apply your edit again.');
  };
  const commit = (record: StoredView) => {
    write(record);
    changed();
    return records.get({ id: record.view.id, includeTrash: true }).view;
  };
  return { current, write, commit };
}

type Edit = (target: ViewTarget, draft: ViewDraft, conversationId: undefined, origin: PageOrigin) => PersistedView;

async function rebase(view: PersistedView, origin: PageOrigin, latestDigest: () => string | undefined, edit: Edit) {
  const installed = view.template;
  const incoming = origin.template;
  if (!installed || !incoming) throw new Error('This page has no template provenance.');
  let applied: PersistedView | undefined;
  const service = createCustomViews({ catalog: containerCatalog, store: {
    load: async () => ({
      view: { revision: String(view.revision), rootId: view.spec.root, document: viewDocument(view),
        bindings: view.bindings.map(slotBinding), base: { revision: installed.digest, document: viewDocument(installed.base) } },
      latestBase: { revision: incoming.digest, document: viewDocument(incoming.base) },
    }),
    save: async ({ expectedRevision, expectedLatestBaseRevision, document }) => {
      if (latestDigest() !== expectedLatestBaseRevision) return null;
      const spec = { root: view.spec.root, title: document.title, nodes: document.nodes as ViewDraft['spec']['nodes'] };
      applied = edit({ id: view.id, revision: Number(expectedRevision) }, { spec, bindings: view.bindings, params: view.params }, undefined, origin);
      return { revision: String(applied.revision) };
    },
  } });
  const result = await service.rebase({ id: view.id, scope: installed.contribution, expectedRevision: String(view.revision) });
  if (!result?.ok || !applied) throw new StaleInverseError('The template or page changed. Check for updates again.');
  return applied;
}

function bindPageContent(records: Records, { current, commit }: ReturnType<typeof bindPageWrites>) {
  const edit = (target: ViewTarget, draft: ViewDraft | ((current: PersistedView) => ViewDraft), conversationId?: string, origin?: PageOrigin) => {
    const record = current(target, conversationId);
    const checked = records.validate(typeof draft === 'function' ? draft(record.view) : draft);
    if (!origin && JSON.stringify(draftOf(record.view)) === JSON.stringify(checked)) return record.view;
    record.history = [...record.history, { draft: draftOf(record.view), origin: originOf(record.view) }].slice(-20);
    Object.assign(record.view, checked, origin);
    return commit(record);
  };
  return {
    edit,
    applyTemplate: (target: ViewTarget, merged: ReturnType<typeof mergeTemplateDraft>, origin: PageOrigin, latest: () => string | undefined) => {
      if (!merged.structural) return edit(target, merged.draft, undefined, origin);
      const { view } = current(target);
      if (view.template?.digest === origin.template?.digest) return edit(target, merged.draft, undefined, origin);
      return rebase(view, origin, latest, edit);
    },
    patch: (target: ViewTarget, patches: ViewPatch[], conversationId?: string,
      guard?: (draft: ViewDraft, current: PersistedView) => void) => edit(target, (previous) => {
      const draft = applyViewPatches(previous, patches);
      guard?.(draft, previous);
      return draft;
    }, conversationId),
    undo: (target: ViewTarget) => {
      const record = current(target);
      const previous = record.history.pop();
      if (!previous) throw new Error('There are no edits to undo.');
      Object.assign(record.view, previous.draft, previous.origin);
      return commit(record);
    },
  };
}

type PageWrites = ReturnType<typeof bindPageWrites>;
function swapPins(ports: StorePorts, writes: PageWrites, record: StoredView, other: StoredView, remember: boolean) {
  [record.view.pinOrder, other.view.pinOrder] = [other.view.pinOrder, record.view.pinOrder];
  const { id, revision } = record.view;
  transaction(ports.db, () => {
    writes.write(record);
    writes.write(other);
    if (remember) {
      ports.db.prepare('INSERT OR REPLACE INTO editable_view_pin_moves VALUES (?, ?, ?, ?)')
        .run(id, revision + 1, other.view.id, other.view.revision + 1);
    } else ports.db.prepare('DELETE FROM editable_view_pin_moves WHERE id = ?').run(id);
  });
  ports.changed();
}

function reorderPage(ports: StorePorts, records: Records, writes: PageWrites, target: ViewTarget, direction: 'up' | 'down') {
  const record = writes.current(target);
  const pinned = records.list().filter(({ pinned }) => pinned);
  const index = pinned.findIndex(({ id }) => id === target.id);
  const neighbor = pinned[index + (direction === 'up' ? -1 : 1)];
  if (index < 0 || !neighbor) return record.view;
  swapPins(ports, writes, record, writes.current(neighbor), true);
  return records.get(target).view;
}

function undoReorder(ports: StorePorts, records: Records, writes: PageWrites, target: ViewTarget) {
  const record = writes.current(target);
  const move = ports.db.prepare('SELECT * FROM editable_view_pin_moves WHERE id = ? AND revision = ?').get(target.id, target.revision);
  if (!move) throw new Error('This move can no longer be undone.');
  const other = writes.current({ id: String(move['neighbor']), revision: Number(move['neighbor_revision']) });
  swapPins(ports, writes, record, other, false);
  return records.get(target).view;
}

function bindPageLifecycle(ports: StorePorts, records: Records, writes: ReturnType<typeof bindPageWrites>) {
  const { current, commit } = writes;
  return {
    mark: (target: ViewTarget, pinned?: boolean) => {
      const record = current(target);
      const { view } = record;
      if (view.saved && (pinned === undefined || pinned === view.pinned)) return view;
      view.saved = true;
      if (pinned === true && !view.pinned) view.pinOrder = records.nextPinOrder();
      if (pinned !== undefined) view.pinned = pinned;
      return commit(record);
    },
    duplicate: (target: ViewTarget) => {
      const { view } = current(target);
      const draft = draftOf(view);
      const title = `${draft.spec.title.slice(0, 113)} (copy)`;
      return records.create({ saved: true, draft: { ...draft, spec: { ...draft.spec, title } }, origin: originOf(view) });
    },
    trash: (target: ViewTarget, trashed: boolean, actor: TrashActor) => {
      const record = current(target, undefined, true);
      if (!record.view.saved) throw new Error('Save the page before moving it to Trash.');
      if (record.view.trashed === trashed) return record.view;
      if (trashed) ports.trash.move('view', [target.id], actor);
      else {
        const id = ports.trash.idFor('view', target.id);
        if (!id) throw new Error('This page is no longer in Trash.');
        const result = ports.trash.restore([id], actor.actor);
        if (result.failed.length) throw new Error(result.failed[0]!.message);
      }
      return records.get({ id: target.id, includeTrash: true }).view;
    },
    undoReorder: (target: ViewTarget) => undoReorder(ports, records, writes, target),
    reorder: (target: ViewTarget, direction: 'up' | 'down') => reorderPage(ports, records, writes, target, direction),
    discardPlacement: ({ id }: { id: string }) => {
      ports.db.prepare('DELETE FROM editable_views WHERE id = ? AND saved = 0 AND revision = 1').run(id);
      ports.changed();
    },
  };
}

export function createViewStore(ports: StorePorts) {
  migratePages(ports);
  const records = readPageRecords(ports);
  const writes = bindPageWrites(ports, records);
  return { ...records, current: writes.current, ...bindPageContent(records, writes), ...bindPageLifecycle(ports, records, writes) };
}

export type ViewStore = ReturnType<typeof createViewStore>;

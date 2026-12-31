import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createRecords, createTrashService, liveRecord, registerTrashTable } from '@difm/admin/adapters';
import { CommandRegistry } from '@difm/commands';
import type { ChatRunCaller, CollectionSnapshot, PersistedView, ViewTarget } from '@difm/contracts';
import { bindPageBundles, bindTemplates, registerViewsTrash } from '@difm/views-design/adapters';
import { buildViewTools, registerViewCommands } from '@difm/views-design/tools';
import { createViewStore } from './composition/bridges/views-storage.ts';

function workspace(db: DatabaseSync) {
  const changed = () => {};
  const trash = createTrashService({ db, changed, retention: () => 30 });
  const store = createViewStore({ db, trash, changed });
  registerViewsTrash({ db, changed, liveView: (column) => liveRecord('view', column),
    register: (name, table, options) => registerTrashTable(trash, name, db, table, options),
    importLegacy: (ids) => trash.move('view', ids, { actor: 'system', turn: 'migration' }) });
  const records = createRecords(db, changed);
  const catalog = { ready: Promise.resolve() } as Parameters<typeof bindPageBundles>[0]['catalog'];
  const bundles = bindPageBundles({ store, records, catalog, image: () => false, connector: () => false });
  return { store, records, catalog, bundles, templates: bindTemplates(catalog, store, records) };
}

function script(db: DatabaseSync) {
  const cards: string[] = [];
  const registry = new CommandRegistry<ChatRunCaller>({ newId: randomUUID, now: Date.now, log: () => {},
    approve: async ({ preview }) => { cards.push(preview!.title); return true; } });
  const ports = workspace(db);
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'chat', turn: 'run',
    tool: { context: { principal: { id: 'desktop-operator' }, run: { id: 'run' }, signal: new AbortController().signal } },
  } as ChatRunCaller;
  const tools = buildViewTools({ ...ports, chatForRun: () => caller.scope, newId: randomUUID,
    activeViewForRun: () => undefined, allowedImage: () => false });
  for (const tool of tools) registry.register(tool);
  let exported = '';
  type Registration = Parameters<typeof registerViewCommands>[0];
  const registration: Partial<Registration> = { ...ports, registry, saveExport: async ({ name, bytes }) => {
    exported = new TextDecoder().decode(bytes);
    return { name };
  } };
  registerViewCommands(registration as Registration);
  const call = <T = unknown>(id: string, input: object) => registry.invoke(id, input, caller) as Promise<T>;
  return { call, cards, file: () => exported };
}

const schema = { id: 'jobs', title: 'Jobs', fields: [
  { id: 'company', title: 'Company', type: 'text' }, { id: 'stage', title: 'Stage', type: 'text' },
] };
const target = ({ id, revision }: ViewTarget) => ({ id, revision });

test('a chat builds, edits, uses, exports and restores a job tracker', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const { call, cards, file } = script(db);
  const { id: collection } = await call<{ id: string }>('collection.create', schema);
  const node = { id: 'jobs', component: 'Collection', props: { collection } };
  const draft = await call<ViewTarget>('page.create', {
    spec: { title: 'Jobs', root: node.id, nodes: [node] },
    bindings: [{ node: node.id, slot: 'data', source: { kind: 'query', command: 'record.query', args: { collection } },
      refresh: { mode: 'onOpen' } }],
  });
  const first = await call<ViewTarget>('page.update', { ...target(draft), patches: [{ op: 'title', value: 'Applications' }] });
  const edited = { ...node, props: { collection, title: 'Pipeline' } };
  const second = await call<ViewTarget>('page.update', { ...target(first), patches: [{ op: 'putNode', node: edited }] });
  const saved = await call<ViewTarget>('page.pin', target(second));
  const query = () => call<CollectionSnapshot>('collection.query', { collection });
  await call('collection.write', { collection, mutation: { operation: 'create', values: { company: 'Example', stage: 'Applied' } } });
  const [row] = (await query()).rows;
  assert.equal(row!.values?.['stage'], 'Applied');
  await call('collection.write', { collection, mutation: { operation: 'patch', row: row!.id, rowRevision: row!.revision,
    values: { stage: 'Interview' } } });
  assert.deepEqual(await call('page.export', target(saved)), { name: 'Applications.difm-page.json' });
  const bundle = JSON.parse(file());
  assert.deepEqual(bundle.collections['collection-1'], schema);
  assert.equal(bundle.draft.spec.nodes[0].props.title, 'Pipeline');
  assert.equal(file().includes('Interview'), false);
  await call('page.manage', { ...target(saved), action: 'trash', trashed: true });
  assert.equal(cards.length, 1);
  assert.deepEqual(await call('page.list', {}), []);
  await assert.rejects(call('view.get', { id: saved.id }), /page\.list.*trashed.*true/u);
  await assert.rejects(call('page.manage', { ...target(saved), action: 'trash', trashed: false }), /page\.list.*trashed.*true/u);
  const [deleted] = await call<ViewTarget[]>('page.list', { trashed: true });
  await call('page.manage', { ...target(deleted!), action: 'trash', trashed: false });
  const restored = await call<PersistedView>('view.get', { id: saved.id });
  assert.equal(restored.pinned, true);
  assert.equal(restored.spec.title, 'Applications');
  assert.deepEqual(restored.spec.nodes, [edited]);
  assert.deepEqual(restored.bindings[0]?.source, { kind: 'query', command: 'record.query', args: { collection } });
  assert.deepEqual((await query()).rows[0]?.values, { company: 'Example', stage: 'Interview' });
});

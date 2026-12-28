import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import type { ViewDraft } from '@difm/contracts';
import { createViewStore } from '../adapters/views/store.ts';
import { buildViewTools } from '../tools/views/tools.ts';

const onOpen = { mode: 'onOpen' as const };
const setting = (node: string, slot: string, name: string) =>
  ({ node, slot, source: { kind: 'query' as const, command: 'view.params' as const, args: {} }, select: [name], refresh: onOpen });
const start: ViewDraft = {
  spec: { title: 'Money', root: 'root', nodes: [
    { id: 'root', component: 'Stack', props: {}, children: ['intro', 'total', 'note', 'box'] },
    { id: 'intro', component: 'Markdown', label: 'Intro', props: { text: 'Hello' } },
    { id: 'total', component: 'Stat', label: 'Total', props: { label: 'Total', value: 0 } },
    { id: 'note', component: 'Badge', label: 'Note', props: { label: 'Draft' } },
    { id: 'box', component: 'Card', label: 'Box', props: {} },
  ] },
  bindings: [setting('total', 'value', 'spent'), setting('note', 'label', 'owner')],
  params: { spent: 7, budget: 900, owner: 'Me' },
};

function openStore() {
  const db = new DatabaseSync(':memory:');
  const trash = { initialize: () => {}, live: () => '1', move: () => {}, idFor: () => undefined, restore: () => ({ failed: [] }) };
  const store = createViewStore({ db, changed: () => {}, trash: trash as unknown as Parameters<typeof createViewStore>[0]['trash'] });
  const { id } = store.create({ draft: structuredClone(start), saved: true });
  return { db, store, id };
}

test('the assistant moves, removes and re-binds blocks through page.update', async (t) => {
  const { db, store, id } = openStore();
  t.after(() => db.close());
  const tools = buildViewTools({ store, chatForRun: () => 'chat', activeViewForRun: () => id, allowedImage: () => false,
    records: {}, newId: randomUUID } as unknown as Parameters<typeof buildViewTools>[0]);
  const update = tools.find((tool) => tool.info.id === 'page.update')!;
  const caller = { tool: { context: { principal: { id: 'desktop-operator' }, run: { id: 'run' }, signal: new AbortController().signal } } };
  const patches = [
    { op: 'putNode', node: { ...start.spec.nodes[0], children: ['total', 'box'] } },
    { op: 'putNode', node: { ...start.spec.nodes[4], children: ['intro'] } },
    { op: 'removeNode', id: 'note' },
    { op: 'removeBinding', node: 'note', slot: 'label' },
    { op: 'putBinding', binding: setting('total', 'value', 'budget') },
  ];

  await update.prepare({ revision: store.get({ id }).view.revision, patches }, caller as never).apply();

  const saved = store.get({ id }).view;
  assert.deepEqual(saved.spec.nodes.map(({ id: node, children }) => [node, children]),
    [['root', ['total', 'box']], ['intro', undefined], ['total', undefined], ['box', ['intro']]]);
  assert.deepEqual(saved.bindings, [setting('total', 'value', 'budget')]);
});

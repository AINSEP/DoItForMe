import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { draftOf, type ViewDraft } from '@difm/contracts';
import { createViewStore } from '../adapters/views/store.ts';
import { mergeTemplateDraft } from '../adapters/views/template-merge.ts';
import { resolveNodeDisplay } from '../react/views/node-display.ts';
import { appendComponent, applyBlockEdit } from '../react/views/block-controls.ts';

const base: ViewDraft = {
  spec: { root: 'panel', title: 'Work', nodes: [
    { id: 'panel', component: 'Stack', props: {}, children: ['count', 'details'] },
    { id: 'count', component: 'Stat', props: { label: 'Total', value: 0 } },
    { id: 'details', component: 'Card', props: { title: 'Summary' } },
  ] },
  bindings: [{ node: 'count', slot: 'value', source: { kind: 'query', command: 'view.params' }, select: ['total'], refresh: { mode: 'onOpen' } }],
  params: { total: 3 },
};

test('a pinned host draft and its bindings survive reopening, revision rebase and undo', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const trash = { initialize: () => {}, live: () => '1' } as unknown as Parameters<typeof createViewStore>[0]['trash'];
  const ports = { db, trash, changed: () => {} };
  const store = createViewStore(ports);
  const template = { contribution: 'work/report', version: '1.0.0', publisher: 'Team', digest: 'a'.repeat(64), base, collections: {} };
  const saved = store.create({ draft: base, saved: true, pinned: true, origin: { source: 'template:work/report@1.0.0', template } });
  const local = store.patch(saved, [{ op: 'title', value: 'My work' }]);
  const changes = db.prepare('SELECT total_changes() AS writes');
  const before = changes.get();
  const reopened = createViewStore(ports);
  assert.deepEqual(reopened.get(saved).view, local);
  assert.deepEqual(changes.get(), before);
  const next = structuredClone(base);
  next.spec.nodes[1]!.props['label'] = 'New total';
  const preview = mergeTemplateDraft(base, draftOf(local), next);
  assert.equal(preview.structural, true);
  const digest = 'b'.repeat(64);
  const origin = { source: 'template:work/report@2.0.0' as const, template: { ...template, version: '2.0.0', digest, base: next } };
  await assert.rejects(async () => reopened.applyTemplate(local, preview, origin, () => template.digest), /changed/u);
  assert.deepEqual(changes.get(), before);
  const applied = await reopened.applyTemplate(local, preview, origin, () => digest);
  assert.deepEqual(draftOf(applied), preview.draft);
  assert.equal(applied.spec.title, 'My work');
  assert.equal(applied.spec.nodes[1]!.props['label'], 'New total');
  assert.deepEqual(applied.bindings, base.bindings);
  assert.deepEqual(applied.template, origin.template);
  assert.equal(applied.pinOrder, saved.pinOrder);
  const undone = reopened.undo(applied);
  assert.deepEqual(draftOf(undone), draftOf(local));
  assert.deepEqual(undone.template, template);
});

test('editor moves and removes a bound subtree while rendering a slot with no saved default', () => {
  const draft = structuredClone(base);
  delete draft.spec.nodes[1]!.props['value'];
  applyBlockEdit(draft, { kind: 'move', id: 'count', parentId: 'details', index: 3 });
  const node = draft.spec.nodes[1]!;
  const display = resolveNodeDisplay(node, draft.bindings, { 'count.value': { value: 4 } });
  assert.deepEqual(display.props, { label: 'Total', value: 4 });
  assert.deepEqual(node.props, { label: 'Total' });
  assert.equal(display.parsed.success, true);
  assert.deepEqual(draft.spec.nodes[2]?.children, ['count']);
  assert.deepEqual(draft.bindings, base.bindings);
  applyBlockEdit(draft, { kind: 'remove', id: 'details' });
  assert.deepEqual(draft.spec.nodes, [{ ...base.spec.nodes[0], children: [] }]);
  assert.deepEqual(draft.bindings, []);
  const id = appendComponent(draft, 'Markdown', { text: 'Notes' }, 'panel');
  applyBlockEdit(draft, { kind: 'configure', id, props: { text: 'Done' } });
  assert.deepEqual(draft.spec.nodes[1], { id: 'Markdown-1', component: 'Markdown', props: { text: 'Done' } });
});

test('an empty image block accepts a Library selection and survives a move', async () => {
  const { noImage } = await import('../react/views/block-schema.ts');
  const draft = structuredClone(base);
  const id = appendComponent(draft, 'Image', { reference: noImage, alt: 'Lake' }, 'panel');
  const image = () => draft.spec.nodes.find((node) => node.id === id)!;
  assert.equal(image().props['reference'], noImage);
  const reference = 'LIB:' + crypto.randomUUID();
  applyBlockEdit(draft, { kind: 'configure', id, props: { ...image().props, reference } });
  applyBlockEdit(draft, { kind: 'move', id, parentId: 'details', index: 0 });
  const result = resolveNodeDisplay(image(), [], {});
  assert.equal(result.parsed.success, true);
  assert.deepEqual(result.props, { reference, alt: 'Lake' });
  assert.deepEqual(draft.bindings, base.bindings);
});

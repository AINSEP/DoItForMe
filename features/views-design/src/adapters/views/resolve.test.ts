import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PersistedView } from '@difm/contracts';
import { bindViewInspection } from '../../tools/views/inspect.ts';
import { bindViewResolution } from './resolve.ts';

const view: PersistedView = {
  id: '00000000-0000-4000-8000-000000000001', revision: 1, saved: true, pinned: false, canUndo: false,
  source: 'ai-composed', trashed: false, pinOrder: 0, publishedRevision: 1, params: {},
  spec: { title: 'Open tasks', root: 'list', nodes: [
    { id: 'list', component: 'DataTable', props: { title: 'Tasks', columns: ['Title'], rows: [] } },
  ] },
  bindings: [{
    node: 'list', slot: 'rows', select: ['rows'], source: { kind: 'query', command: 'tasks.list', args: { format: 'table' } },
    refresh: { mode: 'onOpen' },
  }],
};

function inspectRows(rows: unknown) {
  const resolve = bindViewResolution({
    store: { current: () => ({ view, history: [], conversationId: null }) } as Parameters<typeof bindViewResolution>[0]['store'],
    records: {} as Parameters<typeof bindViewResolution>[0]['records'],
    queryTasks: () => ({ rows }), calendarToday: async () => assert.fail('Expected a task binding'),
    readConnector: async () => assert.fail('Expected a task binding'),
  });
  const inspect = bindViewInspection({ read: () => view, resolve, redactText: (text) => text });
  return inspect({ id: view.id, revision: view.revision, binding: { node: 'list', slot: 'rows' } }, { actor: 'agent' });
}

test('inspection identifies the live binding and the shape of the result it needs', async () => {
  const { bindingErrors } = await inspectRows({ title: 'Task object' });
  assert.equal(bindingErrors.length, 1);
  assert.equal(bindingErrors[0]?.node, 'list');
  assert.equal(bindingErrors[0]?.slot, 'rows');
  assert.match(bindingErrors[0]?.message ?? '', /DataTable list\.rows \(select \["rows"\]\).*expected array/is);
});

test('inspection shows the rows that the page renders when the binding matches', async () => {
  const inspected = await inspectRows([['Prepare the agenda']]);
  assert.deepEqual(inspected.bindingErrors, []);
  assert.deepEqual(inspected.binding, { node: 'list', slot: 'rows', json: '[["Prepare the agenda"]]' });
  assert.deepEqual(inspected.components[0]?.sampleRows, [['Prepare the agenda']]);
});

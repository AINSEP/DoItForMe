import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerNavigation } from './navigation.ts';

const view = '11111111-1111-4111-8111-111111111111';
const row = '22222222-2222-4222-8222-222222222222';

test('navigation.open addresses one record of a saved view and refuses rows elsewhere', async () => {
  const definitions = new Map<string, { prepare: (input: unknown, caller: unknown) => { apply(): Promise<{ output: unknown }> } }>();
  const opens: string[] = [];
  registerNavigation({
    commands: { registry: { register: (definition: { info: { id: string } }) => definitions.set(definition.info.id, definition as never) },
      navigate: ({ page }: { page: string }) => opens.push(page) } as never,
    panels: () => [{ id: 'views', description: '', render: { title: 'Views' } },
      { id: 'folders', description: '', render: { title: 'Folders' } }] as never,
    lookupEntity: () => async ({ id }) => ({ params: { id }, query: {} }),
  });
  const navigate = async (input: unknown) => (await definitions.get('navigation.open')!.prepare(input, {}).apply()).output as Record<string, unknown>;
  assert.equal((await navigate({ page: 'views', entity: { type: 'view', id: view }, row })).href, `#/views?view=${view}&row=${row}`);
  assert.equal((await navigate({ page: 'folders', entity: { type: 'file', id: 'x' }, row })).field, 'row');
  assert.equal((await navigate({ page: 'views', row })).field, 'row');
  assert.equal(opens.length, 1);
});

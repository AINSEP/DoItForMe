import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerNavigation } from './navigation.ts';

test('the assistant panel commands tell the window whether the assistant or a person asked', async () => {
  const definitions = new Map<string, { prepare: (input: unknown, caller: unknown) => { apply(): Promise<{ output: unknown }> } }>();
  const sent: unknown[] = [];
  registerNavigation({
    commands: { registry: { register: (definition: { info: { id: string } }) => definitions.set(definition.info.id, definition as never) },
      setAssistant: (action: unknown) => sent.push(action) } as never,
    panels: () => [], lookupEntity: () => async ({ id }) => ({ params: { id }, query: {} }),
  });
  for (const type of ['close', 'toggle']) {
    for (const actor of ['agent', 'user']) {
      const { output } = await definitions.get('assistant.' + type)!.prepare({}, { actor }).apply();
      assert.deepEqual(output, { type });
      assert.deepEqual(sent.at(-1), { type, byAgent: actor === 'agent' });
    }
  }
});

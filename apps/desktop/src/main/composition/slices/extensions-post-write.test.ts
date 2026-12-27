import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { wirePostWrite } from './extensions.ts';

test('a read command does not look up the post-write plugins', async (context) => {
  const db = new DatabaseSync(':memory:');
  context.after(() => db.close());
  let observe!: (result: { id: string; input: unknown; caller: object; output: unknown }) => Promise<unknown>;
  const registry = { observeResults: (observer: typeof observe) => { observe = observer; },
    describe: (id: string) => ({ risk: id === 'skill.status' ? 'read' : 'local-reversible' }) };
  let lookups = 0;
  const packages = { listBundled: () => { lookups++; return []; } };
  wirePostWrite({ db, registry, packages, call: async () => ({}) } as unknown as Parameters<typeof wirePostWrite>[0]);
  assert.equal(await observe({ id: 'skill.status', input: {}, caller: {}, output: 'same' }), 'same');
  assert.equal(lookups, 0);
  await observe({ id: 'note.update', input: {}, caller: {}, output: 'same' });
  assert.equal(lookups, 1);
});

import assert from 'node:assert/strict';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);

test('Creating a collection returns an ID for an empty table with the requested schema', ['collection.create'], async () => {
  const fixture = await createFixture();
  try {
    await fixture.turn(async ({ call }) => {
      const schema = { id: 'jobs', title: 'Applications', fields: [{ id: 'company', title: 'Company', type: 'text' }] };
      const { id } = await call('execute_delegated_tool', { toolId: 'collection.create', input: schema });
      const result = await call('execute_delegated_tool', { toolId: 'collection.query', input: { collection: id } });
      assert.deepEqual(result.schema, schema);
      assert.deepEqual(result.rows, []);
    });
  } finally { await fixture.close(); }
});

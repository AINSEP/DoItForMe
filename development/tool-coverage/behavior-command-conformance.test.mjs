import assert from 'node:assert/strict';
import { META_TOOLS } from '@jini-ai/mcp';
import { assertCommandSurface } from '@jini-ai/mcp/testing';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);

test('the published command surface conforms and no registry command is quarantined', Object.values(META_TOOLS), async () => {
  await assertCommandSurface();
  process.env.DIFM_COMMAND_CONFORMANCE = '1';
  const fixture = await createFixture();
  const names = Object.values(META_TOOLS);
  try {
    for (const context of [{}, { assistantContext: { page: 'files' } }]) {
      await fixture.turn(async ({ names: advertised, callRaw, inventory }) => {
        await assertCommandSurface({
          listTools: () => advertised.filter((name) => names.includes(name)).map((name) => ({ name })),
          call: ({ name, input }) => callRaw(name, input),
        });
        for (const retired of ['run_command', 'search_commands', 'describe_command', 'undo', 'difm_command_dispatch']) {
          assert(!advertised.includes(retired), retired + ' must not be advertised');
        }
        const { conformance } = await inventory();
        assert.ok(conformance.registered >= conformance.exposed && conformance.exposed > 400);
        assert.ok(conformance.checkedExamples > 200, 'The catalog exposed a substantial table of examples to validate.');
        assert.deepEqual(conformance.quarantined, []);
        assert.deepEqual(conformance.invalid, []);
        assert.deepEqual(conformance.invalidUsageNotes, []);
        console.log(JSON.stringify(conformance));
      }, context);
    }
  } finally {
    await fixture.close();
  }
});

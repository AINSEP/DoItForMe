import assert from 'node:assert/strict';
import { test } from 'node:test';
import { META_TOOLS } from '@jini-ai/mcp';
import { assertCommandSurface } from '@jini-ai/mcp/testing';
import { createFixture } from './fixture.mjs';

test('the published command surface conforms and no registry command is quarantined', async () => {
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
        const { conformance } = await inventory();
        assert.ok(conformance.registered >= conformance.exposed && conformance.exposed > 400);
        assert.deepEqual(conformance.quarantined, []);
        assert.deepEqual(conformance.invalid, []);
        console.log(JSON.stringify(conformance));
      }, context);
    }
  } finally {
    await fixture.close();
  }
});

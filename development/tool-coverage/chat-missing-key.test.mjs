import { runModel } from './fixture.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFixture } from './fixture.mjs';

const invoke = ({ call }, toolId, input = {}) => call('execute_delegated_tool', { toolId, input });

test('selecting an unconfigured API model explains how to add the missing key', async (t) => {
  const f = await createFixture(undefined, 'missing', { withCompanion: false });
  t.after(() => f.close());
  await f.turn(async (turn) => {
    await assert.rejects(invoke(turn, 'chat.setSelection', { agentId: 'fast-api', model: 'openai/test' }), /secrets.requestCredential/u);
  });
});

test('starting a chat with a missing provider key points to API keys', async (t) => {
  const f = await createFixture(undefined, 'empty', { withCompanion: false });
  t.after(() => f.close());
  assert.match(await runModel(f.page, 'fast-api', 'openai/test'), /API keys/u);
});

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

async function runModel(page, agentId, model) {
  return page.evaluate(async ({ agentId, model }) => {
    const threadId = (await window.difm.chat.history.create()).id;
    const response = await window.difm.chat.agUiHttp({ signal: AbortSignal.timeout(20000), input: {
      threadId, runId: crypto.randomUUID(), state: null, tools: [], context: [], forwardedProps: { agentId, model },
      messages: [{ id: crypto.randomUUID(), role: 'user', content: 'Review the delivery checklist.' }],
    } });
    return response.text();
  }, { agentId, model });
}

test('starting a chat with a missing provider key points to API keys', async (t) => {
  const f = await createFixture(undefined, 'empty', { withCompanion: false });
  t.after(() => f.close());
  assert.match(await runModel(f.page, 'fast-api', 'openai/test'), /API keys/u);
});

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { it } from 'node:test';
import { createAgentSelectionStore } from './desktop-agent-selection.ts';

it('restores the saved agent and model using a new userData store', async (test) => {
  const userData = await mkdtemp(path.join(tmpdir(), 'difm-test-selection-'));
  test.after(() => rm(userData, { recursive: true, force: true }));
  const store = createAgentSelectionStore({ userData });
  assert.equal(store.read(), null);
  const selection = { agentId: 'opencode', model: 'provider/model', reasoning: 'high' };
  store.save({ selection });
  assert.deepEqual(createAgentSelectionStore({ userData }).read(), selection);
  store.save({ selection: { agentId: 'claude' } });
  assert.deepEqual(createAgentSelectionStore({ userData }).read(), { agentId: 'claude' });
});

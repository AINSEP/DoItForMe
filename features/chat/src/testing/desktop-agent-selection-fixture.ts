import type { ChatAppValues } from '@difm/contracts';
import type { createAgentSelectionStore as create } from '../adapters/desktop-agent-selection.ts';

type OpenFixture<V extends ChatAppValues> = (userData: string) => Promise<{ values: V; close: () => void }>;
type HostFactory<V extends ChatAppValues> = (input: Omit<Parameters<typeof create>[0], 'readLegacy' | 'values'> & { userData: string; values: V }) => ReturnType<typeof create>;

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { it } from 'node:test';

export function registerSelectionFixture<V extends ChatAppValues>(openFixture: OpenFixture<V>, createAgentSelectionStore: HostFactory<V>) {
  it('restores the saved agent and model using a new userData store', async (test) => {
    const userData = await mkdtemp(path.join(tmpdir(), 'difm-test-selection-'));
    const { values, close } = await openFixture(userData);
    test.after(() => { close(); return rm(userData, { recursive: true, force: true }); });
    const store = createAgentSelectionStore({ userData, values });
    assert.equal(store.read(), null);
    const selection = { agentId: 'codex', model: 'engine-model', reasoning: 'high' };
    store.save({ selection });
    assert.deepEqual(createAgentSelectionStore({ userData, values }).read(), selection);
    store.save({ selection: { agentId: 'claude' } });
    assert.deepEqual(createAgentSelectionStore({ userData, values }).read(), { agentId: 'claude' });
  });
}

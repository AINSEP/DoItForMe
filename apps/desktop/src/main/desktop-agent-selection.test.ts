import assert from 'node:assert/strict';
import { createAppValues } from './app-values.ts';
import { openDesktopDatabase } from './desktop-database.ts';
import { migrateAppStorage } from './app-storage-migrations.ts';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { it } from 'node:test';
import { createAgentSelectionStore } from './desktop-agent-selection.ts';

it('restores the saved agent and model using a new userData store', async (test) => {
  const userData = await mkdtemp(path.join(tmpdir(), 'difm-test-selection-'));
  const { db, file } = openDesktopDatabase({ userData, name: 'app.db' });
  test.after(() => { db.close(); return rm(userData, { recursive: true, force: true }); });
  await migrateAppStorage({ db, file });
  const values = createAppValues({ db });
  const store = createAgentSelectionStore({ userData, values });
  assert.equal(store.read(), null);
  const selection = { agentId: 'codex', model: 'engine-model', reasoning: 'high' };
  store.save({ selection });
  assert.deepEqual(createAgentSelectionStore({ userData, values }).read(), selection);
  store.save({ selection: { agentId: 'claude' } });
  assert.deepEqual(createAgentSelectionStore({ userData, values }).read(), { agentId: 'claude' });
});

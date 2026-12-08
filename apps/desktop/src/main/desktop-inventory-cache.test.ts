import assert from 'node:assert/strict';
import { createAppValues } from './app-values.ts';
import { openDesktopDatabase } from './desktop-database.ts';
import { migrateAppStorage } from './app-storage-migrations.ts';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { it } from 'node:test';
import type { DesktopAgentSummary } from '../contracts/bridge.ts';
import { startDesktopInventory } from './desktop-inventory-cache.ts';

function agent({ id }: { id: string }): DesktopAgentSummary {
  return { id, name: id, available: true, version: null, models: [], reasoningOptions: [], supportsTools: true };
}

it('returns the disk snapshot while the startup scan is pending, then replaces it', async (test) => {
  const userData = await mkdtemp(path.join(tmpdir(), 'difm-agents-'));
  const { db, file } = openDesktopDatabase({ userData, name: 'app.db' });
  test.after(() => { db.close(); return rm(userData, { recursive: true, force: true }); });
  await migrateAppStorage({ db, file });
  const values = createAppValues({ db });
  const cacheFile = path.join(userData, 'chats', 'agent-inventory.json');
  const cached = [agent({ id: 'claude' })];
  const fresh = [agent({ id: 'codex' })];
  await mkdir(path.dirname(cacheFile));
  await writeFile(cacheFile, JSON.stringify(cached));

  let completeScan!: (agents: DesktopAgentSummary[]) => void;
  const slowScan = new Promise<DesktopAgentSummary[]>((resolve) => { completeScan = resolve; });
  const calls: boolean[] = [];
  const pushed: DesktopAgentSummary[][] = [];
  const { listAgents, drain } = startDesktopInventory({ userData, values, publish: (agents) => pushed.push(agents), scan: ({ rescan }) => {
    calls.push(rescan);
    return rescan ? Promise.resolve([]) : slowScan;
  } });
  assert.deepEqual(calls, [false]);
  const read = listAgents({ rescan: false });
  assert.deepEqual(await Promise.race([read, Promise.resolve('scan still pending')]), cached);
  assert.deepEqual(pushed, []);
  completeScan(fresh);
  await drain();
  assert.deepEqual(await listAgents({ rescan: false }), fresh);
  assert.deepEqual(pushed, [fresh]);
  assert.deepEqual(values.read({ key: 'agent-inventory' }), fresh);
  assert.deepEqual(await listAgents({ rescan: true }), []);
  assert.deepEqual(calls, [false, true]);
});

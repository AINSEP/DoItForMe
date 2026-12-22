import type { ChatAppValues } from '@difm/contracts';
import type { startDesktopInventory as create } from '../adapters/desktop-inventory-cache.ts';

type OpenFixture<V extends ChatAppValues> = (userData: string) => Promise<{ values: V; close: () => void }>;
type HostFactory<V extends ChatAppValues> = (input: Omit<Parameters<typeof create>[0], 'readLegacy' | 'values'> & { userData: string; values: V }) => ReturnType<typeof create>;

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { it } from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import type { DesktopAgentSummary } from '@difm/contracts';

function agent({ id }: { id: string }): DesktopAgentSummary {
  return { id, name: id, available: true, version: null, models: [], reasoningOptions: [], supportsTools: true };
}

export function registerInventoryCacheFixture<V extends ChatAppValues>(openFixture: OpenFixture<V>, startDesktopInventory: HostFactory<V>) {
  it('exposes the disk snapshot while the model scan is pending, then replaces it', async (test) => {
    const userData = await mkdtemp(path.join(tmpdir(), 'difm-agents-'));
    const { values, close } = await openFixture(userData);
    test.after(() => { close(); return rm(userData, { recursive: true, force: true }); });
    const cacheFile = path.join(userData, 'chats', 'agent-inventory.json');
    const cached = [agent({ id: 'claude' })];
    const fresh = [agent({ id: 'codex' })];
    await mkdir(path.dirname(cacheFile));
    await writeFile(cacheFile, JSON.stringify(cached));

    let completeScan!: (agents: DesktopAgentSummary[]) => void;
    const slowScan = new Promise<DesktopAgentSummary[]>((resolve) => { completeScan = resolve; });
    const calls: boolean[] = [];
    const pushed: DesktopAgentSummary[][] = [];
    const { available, listAgents, drain } = startDesktopInventory({ userData, values, publish: (agents) => pushed.push(agents), scan: ({ rescan }) => {
      calls.push(rescan);
      return rescan ? Promise.resolve([]) : slowScan;
    } });
    assert.deepEqual(calls, [false]);
    const read = listAgents({ rescan: false });
    assert.deepEqual(available(), cached);
    assert.equal(await Promise.race([read, tick('scan still pending')]), 'scan still pending');
    assert.deepEqual(pushed, []);
    completeScan(fresh);
    await drain();
    assert.deepEqual(await read, fresh);
    assert.deepEqual(available(), fresh);
    assert.deepEqual(await listAgents({ rescan: false }), fresh);
    assert.deepEqual(pushed, [fresh]);
    assert.deepEqual(values.read({ key: 'agent-inventory' }), fresh);
    assert.deepEqual(await listAgents({ rescan: true }), []);
    assert.deepEqual(calls, [false, true]);
  });
  registerQuitCase(openFixture, startDesktopInventory);
}

function registerQuitCase<V extends ChatAppValues>(openFixture: OpenFixture<V>, startDesktopInventory: HostFactory<V>) {
  it('stops waiting for a hung scan at quit and drops its late result', async (test) => {
    const userData = await mkdtemp(path.join(tmpdir(), 'difm-agents-'));
    const { values, close } = await openFixture(userData);
    test.after(() => { close(); return rm(userData, { recursive: true, force: true }); });
    let completeScan!: (agents: DesktopAgentSummary[]) => void;
    const hungScan = new Promise<DesktopAgentSummary[]>((resolve) => { completeScan = resolve; });
    const pushed: DesktopAgentSummary[][] = [];
    const { listAgents, drain } = startDesktopInventory({ userData, values, drainLimitMs: 1,
      publish: (agents) => pushed.push(agents), scan: () => hungScan });
    await drain();
    completeScan([agent({ id: 'codex' })]);
    await listAgents({ rescan: false });
    assert.deepEqual(pushed, []);
    assert.equal(values.read({ key: 'agent-inventory' }), undefined);
  });
}

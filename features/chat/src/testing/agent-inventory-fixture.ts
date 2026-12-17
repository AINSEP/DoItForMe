import assert from 'node:assert/strict';
import { it } from 'node:test';
import { isPickerEngine } from '@difm/contracts';
import type { ProbedAgentModels } from '@jini-ai/agent-runtime';
import { bindAgentScan } from '../adapters/desktop-agent-inventory.ts';

function openCodeProbe() {
  const models = [
    { id: 'opencode/deepseek-v4.1-flash-free', label: 'DeepSeek V4.1 Flash Free' },
    { id: 'opencode/subq-savant-1.4-free', label: 'SubQ Savant 1.4 Free' },
    { id: 'subq/subq-savant-1.4', label: 'SubQ Savant 1.4' },
    { id: 'opencode/beam-free', label: 'Beam Free' },
  ].map((model) => ({ ...model, identityKind: 'concrete' as const, reasoning: [] }));
  const catalog = {
    models, source: 'cli', coverage: 'observed', freshness: 'fresh', diagnostics: [],
    fetchedAt: '2026-12-17T00:00:00Z', expiresAt: '2026-12-17T00:15:00Z', launchFingerprint: 'opencode-test',
    defaultSelectionId: 'opencode/subq-savant-1.4-free',
  } satisfies NonNullable<ProbedAgentModels['catalog']>;
  return {
    models, catalog, source: 'live', defaultModelResolution: {
      status: 'resolved', id: catalog.defaultSelectionId, selectionId: catalog.defaultSelectionId,
      source: 'config-file', resolvedAt: catalog.fetchedAt, launchFingerprint: catalog.launchFingerprint,
    },
  } satisfies ProbedAgentModels;
}

function registerEngineScanTest() {
  it('lists the supported engines with Jini picker metadata', async () => {
    const installed = new Set(['aider', 'antigravity', 'claude', 'codex', 'opencode', 'goose', 'amp', 'pi', 'hermes']);
    const expected = ['claude', 'codex', 'opencode', 'antigravity'];
    const resolved: string[] = [];
    const probed: string[] = [];
    let releaseProbes: () => void = () => assert.fail('Missing probe gate');
    let pathDetected: () => void = () => assert.fail('Missing detection signal');
    const probeGate = new Promise<void>((resolve) => { releaseProbes = resolve; });
    const detected = new Promise<void>((resolve) => { pathDetected = resolve; });
    const inventory = bindAgentScan({
      resolveLaunch: ({ def }) => {
        resolved.push(def.id);
        return { launchPath: installed.has(def.id) ? `/test/bin/${def.bin}` : null };
      },
      probeModels: async ({ def }) => {
        probed.push(def.id);
        await probeGate;
        if (def.id === 'opencode') return openCodeProbe();
        return { models: [{ id: `${def.id}-model`, label: 'Discovered model', reasoning: [] }] };
      },
    });
    const scanned = inventory({ rescan: false, onDetected: (agents) => {
      assert.deepEqual(agents.map(({ id }) => id), expected);
      pathDetected();
    } });
    await detected;
    assert.deepEqual(probed, expected);
    releaseProbes();
    const agents = await scanned;
    assert.deepEqual(agents.map(({ id }) => id), expected);
    assert.deepEqual(new Set(probed), new Set(agents.map(({ id }) => id)));
    assert.deepEqual(new Set(resolved), new Set(expected));
    assert.equal(isPickerEngine({ id: 'fast-api' }), false);
    assert.equal(agents.find(({ id }) => id === 'antigravity')?.name, 'Gemini (agy)');
    assert.ok(agents.every(({ available }) => available));
    assert.equal(agents.find(({ id }) => id === 'claude')?.supportsTools, true);
    assert.match(agents.find(({ id }) => id === 'antigravity')?.fullCliAccessNote ?? '', /full access/i);
    assert.deepEqual(agents[0]?.models, [{ id: 'claude-model', label: 'Discovered model', reasoning: [] }]);

    installed.delete('claude');
    installed.add('kiro');
    assert.deepEqual((await inventory({ rescan: true })).map(({ id }) => id), ['codex', 'opencode', 'antigravity']);
  });
}

export function registerAgentInventoryFixture() {
  registerEngineScanTest();
  it('keeps every OpenCode model in Jini catalog order with Jini’s resolved default', async () => {
    const probe = openCodeProbe();
    const inventory = bindAgentScan({
      resolveLaunch: ({ def }) => ({ launchPath: def.id === 'opencode' ? '/test/bin/opencode' : null }),
      probeModels: async () => ({ ...probe, models: [] }),
    });
    const [opencode] = await inventory({ rescan: false });
    assert.equal(opencode?.id, 'opencode');
    assert.deepEqual(opencode.models, probe.catalog.models);
    assert.deepEqual(opencode.defaultModelResolution, probe.defaultModelResolution);
    assert.equal(opencode.modelCatalog?.launchFingerprint, probe.catalog.launchFingerprint);
  });
}

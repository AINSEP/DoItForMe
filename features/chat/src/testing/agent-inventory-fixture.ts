import assert from 'node:assert/strict';
import { it } from 'node:test';
import { isPickerEngine } from '@difm/contracts';
import { providerSelection } from '../core/open-code.ts';
import { bindAgentScan } from '../adapters/desktop-agent-inventory.ts';

const openCodeModels = [
  ...['default', 'opencode/beam-free', 'unknown/model', 'configured/beam-free', 'configured/router:free', 'configured/demo']
    .map((id) => ({ id, label: 'Model', reasoning: [] })),
  { id: 'configured/trial', label: 'Preview (Free)', reasoning: [] },
];

async function rejectsOfflineModels() {
  const models = [{ id: 'configured/demo', label: 'Demo', identityKind: 'concrete' as const }];
  const scan = bindAgentScan({
    providers: async () => ['configured'],
    resolveLaunch: ({ def }) => ({ launchPath: def.id === 'opencode' ? '/test/bin/opencode' : null }),
    probeModels: async () => ({ models, catalog: {
      models, source: 'offline-fallback', freshness: 'offline-fallback', coverage: 'configured',
      launchFingerprint: 'fixture', fetchedAt: '', expiresAt: '', diagnostics: [],
    } }),
  });
  const agents = await scan({ rescan: false });
  assert.deepEqual(agents[0]?.models, []);
  assert.equal(agents[0]?.available, false);
  assert.equal(providerSelection({ agentId: 'opencode' }, agents), undefined);
}

async function rejectsUnconfiguredRecentModel() {
  const inventory = bindAgentScan({
    providers: async () => ['configured'],
    resolveLaunch: ({ def }) => ({ launchPath: def.id === 'opencode' ? '/test/bin/opencode' : null }),
    probeModels: async () => ({
      models: openCodeModels,
      defaultModelResolution: {
        status: 'resolved', id: 'unknown/model', selectionId: 'unknown/model',
        source: 'config-file', resolvedAt: '', launchFingerprint: 'fixture',
      },
    }),
  });
  const agents = await inventory({ rescan: false });
  assert.deepEqual(agents[0]?.models.map(({ id }) => id), ['configured/demo']);
  assert.equal(providerSelection({ agentId: 'opencode' }, agents)?.model, 'configured/demo');
}

export function registerAgentInventoryFixture() {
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
      providers: async () => ['configured'],
      resolveLaunch: ({ def }) => {
        resolved.push(def.id);
        return { launchPath: installed.has(def.id) ? `/test/bin/${def.bin}` : null };
      },
      probeModels: async ({ def }) => {
        probed.push(def.id);
        await probeGate;
        if (def.id === 'opencode') return { models: openCodeModels };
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
    assert.deepEqual(agents.find(({ id }) => id === 'opencode')?.models, [{ id: 'configured/demo', label: 'configured · Model', reasoning: [] }]);
    assert.equal(providerSelection({ agentId: 'opencode' }, agents)?.model, 'configured/demo');
    assert.equal(providerSelection({ agentId: 'opencode', model: 'default' }, []), undefined);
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
  it('offers no OpenCode default when discovery only returns offline guesses', rejectsOfflineModels);
  it('does not treat an OpenCode recent model as evidence that its provider is configured', rejectsUnconfiguredRecentModel);
}

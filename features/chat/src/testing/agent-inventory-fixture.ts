import assert from 'node:assert/strict';
import { it } from 'node:test';
import { isPickerEngine } from '@difm/contracts';
import { providerSelection, unchosenSelection } from '../core/open-code.ts';
import { bindAgentScan } from '../adapters/desktop-agent-inventory.ts';
import { chatPaneAgent, localSelection } from '../react/pane-selection.ts';

const openCodeModels = [
  ...['default', 'opencode/beam-free', 'unknown/model', 'configured/beam-free', 'configured/router:free', 'configured/demo']
    .map((id) => ({ id, label: 'Model', reasoning: [] })),
  { id: 'configured/trial', label: 'Preview (Free)', reasoning: [] },
];

// Configured non-free models come first, then free ones in discovery order. `unknown/model` and `default` stay hidden.
const listedOpenCodeModels = [
  { id: 'configured/demo', label: 'configured · Model · no app tools', reasoning: [] },
  { id: 'opencode/beam-free', label: 'opencode · Model (Free)', reasoning: [] },
  { id: 'configured/beam-free', label: 'configured · Model (Free) · no app tools', reasoning: [] },
  { id: 'configured/router:free', label: 'configured · Model (Free) · no app tools', reasoning: [] },
  { id: 'configured/trial', label: 'configured · Preview (Free) · no app tools', reasoning: [] },
];

function openCodeScan({ models, providers = [], source, preferred, settings }: {
  models: string[]; providers?: string[]; source?: 'cli' | 'cli-cache'; preferred?: string; settings?: string[];
}) {
  const rows = models.map((id) => ({ id, label: id, reasoning: [], identityKind: 'concrete' as const }));
  return bindAgentScan({
    providers: async () => providers,
    resolveLaunch: ({ def }) => ({ launchPath: def.id === 'opencode' ? '/test/bin/opencode' : null }),
    probeModels: async () => ({
      models: rows,
      ...(source ? { catalog: {
        models: rows, source, freshness: 'fresh' as const, coverage: 'account' as const,
        launchFingerprint: 'fixture', fetchedAt: '', expiresAt: '', diagnostics: [],
        ...(settings ? { configuredProviders: settings.map((id) => ({ id, source: 'config-file' as const })) } : {}),
      } } : {}),
      ...(preferred ? { defaultModelResolution: {
        status: 'resolved' as const, id: preferred, selectionId: preferred,
        source: 'config-file' as const, resolvedAt: '', launchFingerprint: 'fixture',
      } } : {}),
    }),
  })({ rescan: false });
}

async function neverPicksFreeModelsAutomatically() {
  const agents = await openCodeScan({ models: ['opencode/beam-free', 'opencode/lite-free'], source: 'cli' });
  assert.deepEqual(agents[0]?.models, [
    { id: 'opencode/beam-free', label: 'opencode · opencode/beam-free', identityKind: 'concrete', reasoning: [] },
    { id: 'opencode/lite-free', label: 'opencode · opencode/lite-free', identityKind: 'concrete', reasoning: [] },
  ]);
  assert.equal(agents[0]?.available, true);
  assert.equal(agents[0]?.requireExplicitModelChoice, true);
  assert.equal(providerSelection({ agentId: 'opencode' }, agents), undefined);
  assert.equal(providerSelection({ agentId: 'opencode', model: 'default' }, agents), undefined);
  assert.equal(providerSelection({ agentId: 'opencode', model: 'opencode/gone-free' }, agents), undefined);
  assert.equal(unchosenSelection({ agentId: 'opencode', model: 'opencode/gone-free' }, agents), undefined);
  assert.deepEqual(unchosenSelection({ agentId: 'opencode', model: 'default' }, agents), { agentId: 'opencode' });
  const chosen = { agentId: 'opencode', model: 'opencode/lite-free' };
  assert.deepEqual(providerSelection(chosen, agents), chosen);
  // The pane shows OpenCode with no model, both after picking it and as the only engine.
  const pane = agents.map(chatPaneAgent);
  assert.deepEqual(localSelection({ agentId: 'opencode' }, pane), { agentId: 'opencode' });
  assert.deepEqual(localSelection(undefined, pane), { agentId: 'opencode' });
  assert.deepEqual(localSelection(chosen, pane), chosen);
}

async function defaultsToTheNonFreeModel() {
  const agents = await openCodeScan({
    models: ['configured/beam-free', 'configured/demo', 'configured/other'],
    providers: ['configured'], preferred: 'configured/beam-free',
  });
  assert.deepEqual(agents[0]?.models.map(({ id }) => id), ['configured/demo', 'configured/other', 'configured/beam-free']);
  assert.equal(providerSelection({ agentId: 'opencode' }, agents)?.model, 'configured/demo');
  assert.equal(localSelection({ agentId: 'opencode' }, agents.map(chatPaneAgent)).model, 'configured/demo');
  assert.equal(localSelection(undefined, agents.map(chatPaneAgent)).model, 'configured/demo');
}

async function hidesUnconfiguredCachedModels() {
  const agents = await openCodeScan({
    models: ['cached/beam-free', 'configured/beam-free', 'configured/demo'], providers: ['configured'], source: 'cli-cache',
  });
  assert.deepEqual(agents[0]?.models.map(({ id }) => id), ['configured/demo', 'configured/beam-free']);
}

async function listsProvidersFromEffectiveConfiguration() {
  const models = ['login/demo', 'custom/demo', 'catalog/beam-free', 'catalog/demo'];
  const both = await openCodeScan({ models, providers: ['login'], settings: ['custom'], source: 'cli-cache' });
  assert.deepEqual(both[0]?.models.map(({ id }) => id), ['login/demo', 'custom/demo']);
  // No readable login file must not hide a configured provider, and the reverse.
  const settingsOnly = await openCodeScan({ models, settings: ['custom'], source: 'cli-cache' });
  assert.deepEqual(settingsOnly[0]?.models.map(({ id }) => id), ['custom/demo']);
  assert.equal(providerSelection({ agentId: 'opencode' }, settingsOnly)?.model, 'custom/demo');
  const loginOnly = await openCodeScan({ models, providers: ['login'], source: 'cli-cache' });
  assert.deepEqual(loginOnly[0]?.models.map(({ id }) => id), ['login/demo']);
}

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
  assert.deepEqual(agents[0]?.models, listedOpenCodeModels);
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
    assert.deepEqual(agents.find(({ id }) => id === 'opencode')?.models, listedOpenCodeModels);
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
  registerOpenCodeModelTests();
}

function registerOpenCodeModelTests() {
  it('lists OpenCode providers set in its configuration without a stored login', listsProvidersFromEffectiveConfiguration);
  it('offers no OpenCode default when discovery only returns offline guesses', rejectsOfflineModels);
  it('does not treat an OpenCode recent model as evidence that its provider is configured', rejectsUnconfiguredRecentModel);
  it('lists free OpenCode models and leaves the choice to the person when there is nothing else', neverPicksFreeModelsAutomatically);
  it('defaults to a configured non-free model even when the CLI prefers a free one', defaultsToTheNonFreeModel);
  it('does not list unconfigured free models from the cached public catalog', hidesUnconfiguredCachedModels);
}

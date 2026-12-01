import assert from 'node:assert/strict';
import { it } from 'node:test';
import { bindAgentScan } from './desktop-agent-inventory.ts';

it('lists installed supported engines with the main engines first and Jini picker metadata', async () => {
  const installed = new Set(['aider', 'antigravity', 'claude', 'codex', 'opencode', 'goose', 'amp', 'pi', 'hermes']);
  const expected = ['claude', 'codex', 'opencode', 'aider', 'amp', 'antigravity', 'goose'];
  const resolved: string[] = [];
  const probed: string[] = [];
  let releaseProbes!: () => void;
  let pathDetected!: () => void;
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
  assert.ok(!resolved.includes('pi') && !resolved.includes('hermes'));
  assert.ok(agents.every(({ available }) => available));
  assert.equal(agents.find(({ id }) => id === 'aider')?.supportsTools, false);
  assert.equal(agents.find(({ id }) => id === 'claude')?.supportsTools, true);
  assert.deepEqual(agents.find(({ id }) => id === 'amp')?.models, []);
  assert.match(agents.find(({ id }) => id === 'antigravity')?.fullCliAccessNote ?? '', /full access/i);
  assert.deepEqual(agents[0]?.models, [{ id: 'claude-model', label: 'Discovered model', reasoning: [] }]);

  installed.delete('claude');
  installed.add('kiro');
  assert.deepEqual((await inventory({ rescan: true })).map(({ id }) => id), ['codex', 'opencode', 'aider', 'amp', 'antigravity', 'goose', 'kiro']);
});

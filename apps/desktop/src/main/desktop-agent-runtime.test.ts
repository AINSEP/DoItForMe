import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openCodeRunOptions } from '@difm/chat';
import { registerAgentRuntimeFixture } from '@difm/chat/testing';
import { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';

import { openInventoryFixture } from './testing/inventory.ts';
import { startDesktopInventory } from './desktop-inventory-cache.ts';

registerAgentRuntimeFixture(createDesktopAgentRuntime);

test('a free selection survives launch validation with an empty private catalog', { skip: process.platform === 'win32' }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'difm-catalog-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const executable = join(home, 'opencode');
  await writeFile(executable, `#!${process.execPath}
const config = JSON.parse(process.env.OPENCODE_CONFIG_CONTENT || '{}');
if (process.argv[2] === 'debug') console.log(JSON.stringify(config));
else if (process.argv[2] === 'models') {
  console.log('opencode/builtin-free');
  for (const id of Object.keys(config.provider.opencode.models ?? {})) console.log('opencode/' + id);
} else process.exit(1);
`, { mode: 0o755 });
  const runtime = await createDesktopAgentRuntime({ baseEnv: { HOME: home, DIFM_AGENT_PATH: home } });
  t.after(() => runtime.dispose());
  const { defs, launch, models } = runtime.bindings;
  const def = defs.get({ id: 'opencode' });
  assert.ok(def);
  const model = 'opencode/picked-free';
  const policy = { permissionMode: 'restricted' as const, ...openCodeRunOptions({ id: 'opencode', model }) };
  const providers = policy.openCodeIsolatedProviders;
  assert.ok(providers);
  const env = launch.applyEnv({ launch: { childPathPrepend: [] }, agentId: def.id, env: { HOME: home },
    openCodeIsolation: { home: join(home, 'private'), providers, policy } });
  const result = await models.resolveForLaunch({ def, context: { executable, cwd: home, env, model } });
  assert.equal(result.model, model);
});

test('the picker refreshes the OpenCode probe and saved list on key changes', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'picker-'));
  const { values, close } = await openInventoryFixture(home);
  let key: string | undefined;
  const sample = 'fixture-only-provider-value';
  await writeFile(join(home, 'opencode'), `#!${process.execPath}
if (process.argv[2] === 'models') {
  console.log('opencode/fixture-free');
  if (process.env.OPENCODE_API_KEY) console.log('opencode/fixture-paid');
} else if (process.argv[2] === 'debug') console.log('{}');
else if (process.argv.includes('--version')) console.log('1.18.31');
else console.log('opencode run [message..]');
`, { mode: 0o700 });
  const runtime = await createDesktopAgentRuntime({ baseEnv: { HOME: home, DIFM_AGENT_PATH: home }, openCodeKey: async () => key });
  const inventory = startDesktopInventory({ userData: home, values, scan: runtime.scanAgents });
  t.after(async () => { await inventory.drain(); await runtime.dispose(); close(); await rm(home, { recursive: true, force: true }); });
  const check = async (paid: boolean) => {
    const agents = await inventory.listAgents({ rescan: false });
    const disk = JSON.stringify(values.read({ key: 'agent-inventory' }));
    assert.equal(disk.includes(sample), false);
    assert.equal(JSON.stringify(agents).includes(sample), false);
    const models = agents.find(({ id }) => id === 'opencode')?.models ?? [];
    assert.ok(models.some(({ id }) => id === 'opencode/fixture-free'));
    assert.equal(models.some(({ id }) => id === 'opencode/fixture-paid'), paid);
    assert.equal(disk.includes('opencode/fixture-paid'), paid);
    assert.equal(runtime.hostEnv['OPENCODE_API_KEY'], undefined);
  };
  await check(false);
  key = sample;
  inventory.publish();
  await check(true);
  key = undefined;
  inventory.publish();
  assert.equal(JSON.stringify(inventory.available()).includes('opencode/fixture-paid'), false);
  await check(false);
});

import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openCodeRunOptions } from '@difm/chat';
import { registerAgentRuntimeFixture } from '@difm/chat/testing';
import { createDesktopAgentRuntime } from './desktop-agent-runtime.ts';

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

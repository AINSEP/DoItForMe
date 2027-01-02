import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { it, type TestContext } from 'node:test';
import { createDesktopAgentRuntime as buildRuntime } from '../adapters/desktop-agent-runtime.ts';
import { managedOpenCodeNotice } from '../core/open-code.ts';

type RuntimeFixture = (input: Omit<Parameters<typeof buildRuntime>[0], 'supportsRestrictedChat' | 'loadEngines'>, options?: Parameters<typeof buildRuntime>[1]) => ReturnType<typeof buildRuntime>;

async function launchesOnlyExactOpenCodeModels(test: TestContext) {
  const home = await mkdtemp(path.join(tmpdir(), 'difm-test-home-'));
  test.after(() => rm(home, { recursive: true, force: true }));
  const launched: (string | undefined)[] = [];
  const runtime = await buildRuntime({
    baseEnv: { DIFM_AGENT_PATH: home, HOME: home, AGENT_RUNTIME_HOME: home },
    supportsRestrictedChat: () => false,
    // Stand in for Jini's launch resolution so only DIFM's own guard is under test.
    loadEngines: async ({ bindings }) => ({ bindings: { ...bindings, models: { ...bindings.models,
      resolveForLaunch: async ({ context }) => {
        launched.push(context.model);
        throw new Error('Reached native launch.');
      },
    } } }),
  });
  test.after(async () => runtime.dispose());
  const def = runtime.bindings.defs.get({ id: 'opencode' });
  assert.ok(def);
  const launch = (model?: string) => runtime.bindings.models.resolveForLaunch({
    def, context: { executable: 'opencode', cwd: home, env: {}, ...(model === undefined ? {} : { model }) },
  });
  for (const model of [undefined, '', 'default', 'beam-free', '/beam-free', 'opencode/', 'opencode/beam free']) {
    await assert.rejects(launch(model), { message: 'Choose an OpenCode model.' });
  }
  assert.deepEqual(launched, []);
  await assert.rejects(launch('opencode/beam-free'), { message: 'Reached native launch.' });
  assert.deepEqual(launched, ['opencode/beam-free']);
}

async function saysWhyManagedOpenCodeIsRefused(test: TestContext) {
  const home = await mkdtemp(path.join(tmpdir(), 'difm-test-home-'));
  test.after(() => rm(home, { recursive: true, force: true }));
  const runtime = await buildRuntime({
    baseEnv: { DIFM_AGENT_PATH: home, HOME: home, AGENT_RUNTIME_HOME: home },
    supportsRestrictedChat: () => true,
    // Jini reads system locations for a managed configuration, so its refusal is stood in here.
    loadEngines: async ({ bindings }) => ({ bindings: { ...bindings, launch: { ...bindings.launch,
      stageConfigHome: async () => { throw new Error('Cannot use a private config home'); },
    } } }),
  });
  test.after(async () => runtime.dispose());
  const def = runtime.bindings.defs.get({ id: 'opencode' });
  assert.ok(def);
  const policy = { permissionMode: 'restricted' as const, openCodeIsolatedProviders: { opencode: {} } };
  assert.equal(runtime.bindings.launch.planConfigHome({ def, policy }), managedOpenCodeNotice);
}

export function registerAgentRuntimeFixture(createDesktopAgentRuntime: RuntimeFixture) {
  it('says why a managed OpenCode configuration blocks free models', saysWhyManagedOpenCodeIsRefused);
  it('launches OpenCode only with an exact model ID, free or not', launchesOnlyExactOpenCodeModels);
  it('uses refreshed login-shell PATH for both inventory and launch', { skip: process.platform === 'win32' }, async (test) => {
    const binDir = await mkdtemp(path.join(tmpdir(), 'difm-test-bin-'));
    test.after(() => rm(binDir, { recursive: true, force: true }));
    const cli = path.join(binDir, 'claude');
    await writeFile(cli, '#!/bin/sh\nexit 0\n', { mode: 0o700 });

    let loginPath = '/usr/bin:/bin';
    let loginReads = 0;
    const runtime = await createDesktopAgentRuntime({ baseEnv: { PATH: loginPath, HOME: binDir, AGENT_RUNTIME_HOME: binDir } }, {
      readLogin: async () => {
        loginReads++;
        return { PATH: '/usr/bin:/bin', Path: loginPath, ANTHROPIC_API_KEY: 'shell-only' };
      },
    });
    test.after(async () => runtime.dispose());
    assert.equal(runtime.hostEnv['ANTHROPIC_API_KEY'], undefined);

    loginPath = binDir + path.delimiter + loginPath;
    assert.notEqual(runtime.readPath(), loginPath);
    const agents = await runtime.scanAgents({ rescan: true });
    assert.ok(agents.some(({ id }) => id === 'claude'));
    assert.equal(runtime.readPath(), loginPath);
    const def = runtime.bindings.defs.get({ id: 'claude' });
    assert.ok(def);
    assert.equal(runtime.bindings.launch.resolve({ def }).launchPath, cli);
    await runtime.scanAgents({ rescan: false });
    assert.equal(loginReads, 2);
    // The host never holds the shell's key; a turn with the login-environment switch on is handed it.
    assert.equal((await runtime.readLoginEnv())['ANTHROPIC_API_KEY'], 'shell-only');
  });
}

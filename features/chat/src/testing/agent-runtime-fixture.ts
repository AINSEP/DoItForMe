import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { it } from 'node:test';
import type { createDesktopAgentRuntime as buildRuntime } from '../adapters/desktop-agent-runtime.ts';

type RuntimeFixture = (input: Omit<Parameters<typeof buildRuntime>[0], 'usesScopedChatMcp' | 'loadEngines'>, options?: Parameters<typeof buildRuntime>[1]) => ReturnType<typeof buildRuntime>;

function registerShellPathTest(createDesktopAgentRuntime: RuntimeFixture) {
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
  });
}

export function registerAgentRuntimeFixture(createDesktopAgentRuntime: RuntimeFixture) {
  registerShellPathTest(createDesktopAgentRuntime);
  it('pins Jini’s OpenCode default or asks for a model before launch', { skip: process.platform === 'win32' }, async (test) => {
    const home = await mkdtemp(path.join(tmpdir(), 'difm-test-opencode-'));
    test.after(() => rm(home, { recursive: true, force: true }));
    const executable = path.join(home, 'opencode');
    const freeModel = 'opencode/deepseek-v4.1-flash-free';
    const configuredModel = 'subq/subq-savant-1.4';
    await writeFile(executable, `#!/bin/sh\n[ "$1" = models ] && printf '%s\\n' '${freeModel}' '${configuredModel}'\n`, { mode: 0o700 });
    const env = { HOME: home, AGENT_RUNTIME_HOME: home, XDG_STATE_HOME: home, PATH: home, DIFM_AGENT_PATH: home };
    const runtime = await createDesktopAgentRuntime({ baseEnv: env });
    test.after(async () => runtime.dispose());
    const def = runtime.bindings.defs.get({ id: 'opencode' });
    assert.ok(def);
    const { resolveForLaunch } = runtime.bindings.models;
    const context = { cwd: home, env, executable };

    await assert.rejects(resolveForLaunch({ def, context }), /pick a concrete model/i);
    assert.equal((await resolveForLaunch({ def, context: { ...context, model: freeModel } })).model, freeModel);

    const stateHome = path.join(home, 'opencode-state');
    await mkdir(path.join(stateHome, 'opencode'), { recursive: true });
    await writeFile(path.join(stateHome, 'opencode', 'model.json'), JSON.stringify({
      recent: [{ providerID: 'opencode', modelID: 'deepseek-v4.1-flash-free' }],
    }));
    const recentContext = { ...context, env: { ...env, XDG_STATE_HOME: stateHome } };
    assert.equal((await resolveForLaunch({ def, context: recentContext })).model, freeModel);
    const configuredContext = { ...recentContext, env: { ...recentContext.env,
      OPENCODE_CONFIG_CONTENT: JSON.stringify({ model: configuredModel }),
    } };
    assert.equal((await resolveForLaunch({ def, context: { ...configuredContext, model: 'default' } })).model, configuredModel);
  });
}

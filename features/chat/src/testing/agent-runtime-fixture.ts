import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { it } from 'node:test';
import type { createDesktopAgentRuntime as buildRuntime } from '../adapters/desktop-agent-runtime.ts';

type RuntimeFixture = (input: Omit<Parameters<typeof buildRuntime>[0], 'usesScopedChatMcp' | 'loadEngines'>, options?: Parameters<typeof buildRuntime>[1]) => ReturnType<typeof buildRuntime>;

export function registerAgentRuntimeFixture(createDesktopAgentRuntime: RuntimeFixture) {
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

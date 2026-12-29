import assert from 'node:assert/strict';
import test from 'node:test';
import { createAgentRuntimeBindings, createNativeAgentRuntime } from '@jini-ai/agent-runtime';
import { bindDesktopCliCapabilities } from './cli-capabilities.ts';

test('Codex with web access still starts with exec, so Jini can open the live session that holds the delete card', () => {
  const bindings = createAgentRuntimeBindings({ runtime: createNativeAgentRuntime({ env: {} }, { codex: { disablePlugins: true } }) });
  const original = bindings.defs.get({ id: 'codex' });
  assert.ok(original);
  const def = bindDesktopCliCapabilities({ def: original });
  const { liveChatLaunch } = bindings.strategies.for({ def });
  assert.ok(liveChatLaunch);

  for (const resumeSessionId of [undefined, 'fixture-session']) {
    const argv = def.buildArgs({ prompt: 'Hello', imagePaths: [], extraAllowedDirs: [] },
      { options: { nativeCapabilities: { web: true } }, runtimeContext: resumeSessionId ? { resumeSessionId } : {} });
    assert.equal(argv[0], 'exec');
    assert.equal(argv[1] === 'resume', Boolean(resumeSessionId));
    assert.ok(argv.includes('web_search="live"'));
    assert.ok(liveChatLaunch({ argv })?.args.includes('web_search="live"'));
  }
});

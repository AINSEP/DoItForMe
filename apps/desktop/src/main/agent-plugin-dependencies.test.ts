import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('desktop resolves the completed Jini agent-plugins release', async () => {
  const lifecycle = import.meta.resolve('@jini-ai/agent-plugins/lifecycle');
  const { version } = JSON.parse(readFileSync(new URL('../../package.json', lifecycle), 'utf8')) as { version: string };
  const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
  assert.ok(major > 0 || minor > 7 || (minor === 7 && patch >= 30), `Expected agent-plugins >= 0.7.30, found ${version}`);
  const { createAgentPluginLifecycle } = await import('@jini-ai/agent-plugins/lifecycle');
  assert.equal(typeof createAgentPluginLifecycle, 'function');
});

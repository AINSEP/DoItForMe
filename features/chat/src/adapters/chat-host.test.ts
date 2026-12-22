import assert from 'node:assert/strict';
import { it } from 'node:test';
import { hostRunPorts } from './chat-host.ts';

it('gives the agent executor the reporter, so CLI pipe failures are recorded', () => {
  const reporter = { record: () => ({ errorId: '' }) };
  const runtime = { bindings: { strategies: {} }, hostEnv: {}, execution: {} } as unknown as Parameters<typeof hostRunPorts>[0]['runtime'];
  const ports = hostRunPorts({ runtime, workDir: '/unused', eventLog: {} as Parameters<typeof hostRunPorts>[0]['eventLog'], isolateBrowser: false,
    usesScopedChatMcp: () => false, requireGeminiTools: () => undefined, reporter });
  assert.equal(ports.executorOptions.reporter, reporter);
});

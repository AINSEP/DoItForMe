import assert from 'node:assert/strict';
import { it } from 'node:test';
import { fastApiId, rememberSecret } from '@difm/contracts';
import { bindChatExecutor, hostRunPorts } from './chat-host.ts';

it('gives the agent executor the reporter, so CLI pipe failures are recorded', () => {
  const reporter = { record: () => ({ errorId: '' }) };
  const runtime = { bindings: { strategies: {} }, hostEnv: {}, execution: {} } as unknown as Parameters<typeof hostRunPorts>[0]['runtime'];
  const ports = hostRunPorts({ runtime, workDir: '/unused', eventLog: {} as Parameters<typeof hostRunPorts>[0]['eventLog'], isolateBrowser: false,
    supportsRestrictedChat: () => false, requireGeminiTools: () => undefined, reporter });
  assert.equal(ports.executorOptions.reporter, reporter);
});

it('lets the run lifecycle mask saved values before it cuts a failure text', async () => {
  rememberSecret('saved-host-value-55120');
  const runtime = { bindings: { strategies: {} }, hostEnv: {}, execution: {} } as unknown as Parameters<typeof hostRunPorts>[0]['runtime'];
  const ports = hostRunPorts({ runtime, workDir: '/unused', eventLog: {} as Parameters<typeof hostRunPorts>[0]['eventLog'], isolateBrowser: false,
    supportsRestrictedChat: () => false, requireGeminiTools: () => undefined, reporter: { record: () => ({ errorId: '' }) } });
  assert.ok((await ports.lifecycleOptions?.readExactSecrets?.({ runId: 'run' }))?.includes('saved-host-value-55120'));
});

it('puts what was learned after planning in front of the prompt', async () => {
  let sent = '';
  type Options = Parameters<typeof bindChatExecutor>[0];
  const factory = bindChatExecutor({
    commandTools: () => [], startupToolIds: () => [], onLifecycle: () => {}, hasReplyText: () => false, usesChatBridge: () => false,
    startup: { ports: (driver) => driver, bridge: (input) => input, execute: (_, work) => work() },
    openFast: () => async (input) => { sent = input.prompt; }, runNotice: (runId) => runId === 'run' ? 'The browser is not connected.' : undefined,
  } satisfies Options);
  const required = { lifecycle: {}, agentRuntime: { launch: { hostEnvNames: () => [] } }, runtime: { commandShell: {}, processes: {} } };
  const executor = factory(required as unknown as Parameters<typeof factory>[0],
    { hostEnv: {}, mcpJsonInjection: {} } as unknown as Parameters<typeof factory>[1]);
  await executor.run({ runId: 'run', agentId: fastApiId, prompt: 'Read the page.', cwd: '/unused' });
  assert.equal(sent, 'The browser is not connected.\n\nRead the page.');
  await executor.run({ runId: 'other', agentId: fastApiId, prompt: 'Read the page.', cwd: '/unused' });
  assert.equal(sent, 'Read the page.');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInMemoryEventLog, type AgentExecutor, type RunLifecycle } from '@jini-ai/daemon';
import { createAssistantHost, type AssistantBridgeAppPort } from '@jini-ai/daemon/host';
import { createNodeCredentialCrypto } from '@jini-ai/daemon/run-credentials';

test('the host refuses the bridge key after success, failure and cancellation', async (t) => {
  const workDir = await mkdtemp(join(tmpdir(), 'chat-key-'));
  t.after(() => rm(workDir, { recursive: true, force: true }));
  let authenticate!: Parameters<AssistantBridgeAppPort['prepare']>[0]['authenticate'];
  let lifecycle!: RunLifecycle;
  const keys = new Map<string, string>();
  const host = await createAssistantHost({
    identity: { principal: { id: 'fixture', roles: ['owner'] }, contextRef: 'chat', auditWorkspaceId: 'test' },
    credentials: { ...createNodeCredentialCrypto({}), mintToken: () => String(keys.size + 1).padStart(64, '0') },
    run: { workDir, eventLog: createInMemoryEventLog({}), ensureDirectory: async () => {}, executorOptions: {},
      agentRuntime: { defs: { get: () => null } } },
    tools: { build: () => [] }, conversations: {},
    app: { prepare: (ports: Parameters<AssistantBridgeAppPort['prepare']>[0]) => {
      authenticate = ports.authenticate;
      return { routeHost: {}, mount: () => {}, listen: async () => ({ url: 'http://127.0.0.1:1234', close: async () => {} }) };
    } },
    mcp: { launch: { command: 'fixture' }, prepare: async () => {} },
    turn: { snapshotScope: () => ({}), readSignals: () => null, plan: () => ({ cwd: workDir, prompt: 'test', runOptions: {} }) },
    diagnostics: { createReporter: () => ({ record: () => ({ errorId: 'test' }) }), redact: ({ text }: { text: string }) => text },
    shutdown: { deadline: () => ({ signal: AbortSignal.timeout(2000), dispose: () => {} }) },
  } as unknown as Parameters<typeof createAssistantHost>[0], { makeAgentExecutor: (required, options) => {
    lifecycle = required.lifecycle;
    return { run: async ({ runId }) => {
      const token = await options?.mcpJsonInjection?.credential?.({ runId });
      assert.ok(token);
      keys.set(runId, token);
    } } as AgentExecutor;
  } });
  t.after(() => host.close({}));
  for (const status of ['succeeded', 'failed', 'cancelled'] as const) {
    const { runId } = await host.startTurn({ agentId: 'opencode', prompt: 'test' });
    const call = () => authenticate({ authorization: 'Bearer ' + keys.get(runId) });
    assert.deepEqual(call(), { allowed: true, caller: { principalId: 'fixture', runId } });
    await lifecycle.finish({ runId, status, code: status === 'succeeded' ? 0 : null, signal: null, resumable: false });
    assert.equal(call().allowed, false);
  }
});

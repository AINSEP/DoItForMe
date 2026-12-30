import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bindScopedControls } from './scoped-controls.ts';

type Ports = Parameters<typeof bindScopedControls>[0];

test('an unreadable scoped control cannot be pre-allowed by a schedule', async () => {
  const tool = 'execute_action';
  const controls = { server: 'actions', reviewTool: 'review', tools: { [tool]: 'Run action' } };
  const plugin = { id: 'actions', name: 'Actions', enabled: true, bundled: true, root: 'actions',
    contributions: { scopedControls: controls }, mcpServers: [{ name: controls.server, localEntry: 'server.mjs' }] };
  const saved = { connectionId: 'connection', revision: '1', endpoint: 'https://example.test' };
  const calls: string[] = [];
  const scoped = bindScopedControls({
    packages: { get: () => plugin },
    store: { get: () => saved, granted: () => true },
    secrets: { resolve: async () => 'token' },
    call: async ({ tool: requested }) => {
      calls.push(requested);
      return { resource: { id: 'target', kind: 'resource', label: 'Target' }, destination: 'destination', fingerprint: 'a'.repeat(64) };
    },
    confirm: () => async ({ request }) => {
      assert.equal(request.approvalSubject?.spends, true);
      return { confirmed: false };
    },
  } as Pick<Ports, 'call' | 'confirm'> as Ports);
  let args: Record<string, unknown> = {};
  for (let depth = 0; depth < 10; depth += 1) args = { nested: args };
  const result = await scoped.control({ id: plugin.id, tool, arguments: args, canWrite: () => true, reviewEveryCall: true },
    { run: { id: 'run' }, signal: new AbortController().signal });
  assert.deepEqual(result, { status: 'declined' });
  assert.deepEqual(calls, ['review']);
});

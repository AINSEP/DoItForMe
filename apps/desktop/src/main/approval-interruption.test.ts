import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import type { ToolExecutionOptions } from '@jini-ai/core';
import { bindAssistantBridge } from './assistant-bridge.ts';
import { migrateAppStorage } from './app-storage-migrations.ts';
import { bindCommandActivity } from './composition/bridges/admin-activity.ts';
import { createToolActivity } from './composition/bridges/admin-storage.ts';

const caller = { runId: 'run', principalId: 'operator' };
type Signal = 'cancelled' | 'timed-out' | 'failed' | 'result-only';

async function interrupt(t: TestContext, status: Signal, decision?: 'approved' | 'declined') {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  await migrateAppStorage({ db, file: ':memory:' });
  const activity = createToolActivity(db);
  const audit = bindCommandActivity({ activity, registry: { describe: () => undefined },
    agentForRun: () => 'agent', resolveCommandId: (id) => id });
  const bridge = bindAssistantBridge(audit, { run: async (_, work) => work(),
    readContext: () => undefined, readRun: () => undefined });
  const { routeHost } = await bridge.prepare({ authenticate: () => ({ allowed: true, caller }),
    reporter: { record: () => ({ errorId: 'ERR-0000-0000-0000-0000' }), describe: () => assert.fail() } });
  let report: ToolExecutionOptions['onApprovalStateChange'];
  const [tool] = audit.wrap([{ descriptor: { id: 'sample' }, policy: { authorize: () => 'allow' },
    handler: async (_, options) => {
      report = options?.onApprovalStateChange;
      report?.({ pending: true });
      if (decision) report?.({ pending: false, decision });
    } }]);
  assert.ok(tool);
  const request = new Request('http://localhost/api/delegated-tool-calls', {
    method: 'POST', body: JSON.stringify({ toolId: 'sample', input: {} }),
  });
  const response = await audit.dispatch({ request, caller, handle: async () => {
    await tool.handler({ executionId: 'call', principal: { id: caller.principalId, roles: [] },
      run: { id: caller.runId }, input: {}, signal: request.signal });
    if (status === 'result-only') {
      audit.observeResult({ isError: true, content: 'Tool execution timed out.' });
      return Response.json({ error: { code: 'INTERNAL_ERROR' } }, { status: 500 });
    }
    const error = routeHost.reportInternalError({ logSource: 'delegated-tool-execute', message: 'Internal error',
      report: { status, error: status === 'failed' ? 'cancelled' : status } });
    return Response.json({ error }, { status: 500 });
  } });
  if (response.status === 409) report?.({ pending: false, decision: 'declined' });
  const [row] = (await activity.list({ view: 'attempts' })).rows;
  assert.ok(row);
  return { response, row };
}

test('a pending interruption returns an approval conflict and survives a late callback', async (t) => {
  for (const status of ['cancelled', 'timed-out', 'result-only'] as const) {
    const { response, row } = await interrupt(t, status);
    const approval = status === 'cancelled' ? 'abandoned' : 'expired';
    assert.equal(response.status, 409);
    const { error } = await response.json();
    assert.equal(error.code, 'CONFLICT');
    assert.equal(error.approval, approval);
    assert.equal(row.approval, approval);
    assert.equal(row.outcome, 'cancelled');
  }
});

test('an interruption preserves completed decisions and unrelated failures', async (t) => {
  const approved = await interrupt(t, 'cancelled', 'approved');
  assert.equal(approved.response.status, 500);
  assert.equal(approved.row.approval, 'approved');
  const declined = await interrupt(t, 'timed-out', 'declined');
  assert.equal(declined.response.status, 409);
  assert.equal(declined.row.approval, 'declined');
  assert.equal(declined.row.outcome, 'denied');
  const fault = await interrupt(t, 'failed');
  assert.equal(fault.response.status, 500);
  assert.equal(fault.row.approval, 'pending');
});

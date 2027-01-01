import assert from 'node:assert/strict';
import test from 'node:test';
import { bindCommandActivity } from '@difm/admin/adapters';

function ledger({ risk = 'read', begin } = {}) {
  const rows = [];
  const outcomes = [];
  const reports = [];
  const { dispatch } = bindCommandActivity({
    registry: { describe: (id) => ({ id, risk }) }, resolveCommandId: (id) => id,
    agentForRun: () => 'fixture', report: ({ operation }) => reports.push(operation),
    activity: {
      begin: begin ?? ((row) => { rows.push(row); return String(rows.length); }),
      finish: (id, outcome) => outcomes.push({ id, outcome }), approval() {}, risk() {},
    },
  });
  function call(handle, body = JSON.stringify({ toolId: 'invoke', input: { command: 'notes.list', input: {} } })) {
    const request = new Request('https://fixture.invalid/api/delegated-tool-calls', { method: 'POST', body });
    return dispatch({ request, caller: { runId: 'run', principalId: 'owner' }, handle: () => handle(request) });
  }
  return { rows, outcomes, reports, call };
}

test('a successful history lookup can describe a failed operation without counting a second failure', async () => {
  const { call, rows, outcomes } = ledger();
  const result = { output: { data: { status: 'failed' } } };
  const response = await call(async () => Response.json({ result }));
  assert.deepEqual(await response.json(), { result });
  assert.equal(rows[0].tool, 'notes.list');
  assert.deepEqual(outcomes, [{ id: '1', outcome: 'completed' }]);
});

test('overlapping requests keep the correct activity outcome when the second finishes first', async () => {
  const { call, outcomes } = ledger({ risk: 'local-reversible' });
  const ready = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const first = call(async () => { ready.resolve(); return finish.promise; });
  await ready.promise;
  await call(async () => Response.json({ error: {} }, { status: 403 }));
  finish.resolve(Response.json({ result: { output: { status: 'partial_failure' } } }));
  await first;
  assert.deepEqual(outcomes, [{ id: '2', outcome: 'denied' }, { id: '1', outcome: 'partial-failure' }]);
});

test('a damaged command is still readable by its handler and recorded as invalid', async () => {
  const { call, rows, outcomes } = ledger();
  const result = await call(async (request) => {
    assert.equal(await request.text(), '{');
    return Response.json({ error: {} }, { status: 400 });
  }, '{');
  assert.equal(result.status, 400);
  assert.equal(rows[0].tool, '(invalid command)');
  assert.equal(outcomes[0].outcome, 'invalid');
});

test('activity storage failure is reported without losing the command response', async () => {
  const { call, reports } = ledger({ begin() { throw new Error('storage unavailable'); } });
  const response = await call(async () => Response.json({ result: { count: 3 } }));
  assert.deepEqual(await response.json(), { result: { count: 3 } });
  assert.deepEqual(reports, ['admin.activity.command']);
});

test('a stopped command that never returned a result stays unknown in activity', async () => {
  const { call, outcomes } = ledger();
  await assert.rejects(call(async () => { throw new Error('stopped'); }), /stopped/u);
  assert.deepEqual(outcomes, [{ id: '1', outcome: 'unknown' }]);
});

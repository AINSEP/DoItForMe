import assert from 'node:assert/strict';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';
import { observabilityCommandExamples } from '../../apps/desktop/src/main/composition/diagnostics/observability-tools.ts';
import { visitRoute } from '../../evals/lib/route-url.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
const clear = 'observability_clear_trace';
const selfTest = 'observability_run_self_test';

async function readTraceResult(callRaw, toolId, input) {
  const reply = await callRaw('execute_delegated_tool', { toolId, input });
  assert.ok(!reply.isError, JSON.stringify(reply.content));
  if (reply.structuredContent) return reply.structuredContent;
  const text = reply.content[0]?.text ?? '';
  const saved = /Read it with (?:read_tool_result|execute_readonly_delegated_tool)\((.+?)\);/u.exec(text);
  if (!saved) return JSON.parse(text);

  const reference = JSON.parse(saved[1]);
  const { resultId } = reference.input ?? reference;
  assert.equal(typeof resultId, 'string');
  let offset = 0;
  let output = '';
  while (offset !== null) {
    const page = await callRaw('read_tool_result', { resultId, offset, limit: 8_000 });
    assert.ok(!page.isError, JSON.stringify(page.content));
    const block = page.content[0].text;
    const split = block.indexOf('\n');
    const cursor = JSON.parse(block.slice(0, split));
    assert.equal(cursor.resultId, resultId);
    assert.equal(cursor.offset, offset);
    output += block.slice(split + 1);
    assert.ok(cursor.nextOffset === null || cursor.nextOffset > offset);
    offset = cursor.nextOffset;
    if (offset === null) assert.equal(output.length, cursor.totalChars);
  }
  return JSON.parse(output);
}

test('the assistant can read local diagnostics, run the self-test and clear traces with approval',
  Object.keys(observabilityCommandExamples), async () => {
    const fixture = await createFixture();
    try {
      // The trace provider can hold a child span until its parent run settles.
      await fixture.turn(async ({ call }) => {
        const update = await call('execute_delegated_tool', { toolId: 'app.checkUpdates', input: {} });
        assert.equal(update.latest, '99.10.2');
      });
      await fixture.turn(async ({ call, callRaw, approve }) => {
        const invoke = (toolId, input = {}) => call('execute_delegated_tool', { toolId, input });
        const checks = await invoke(selfTest);
        assert.equal(checks.readBack, 'pass');
        assert.equal(checks.emailMasked, 'pass');
        for (const [id, example] of Object.entries(observabilityCommandExamples)) {
          if (id === selfTest || id === clear) continue;
          const input = id === 'observability_read_error' ? { errorId: checks.errorId } : example;
          const answer = await readTraceResult(callRaw, id, input);
          assert.equal(typeof answer, 'object', id);
        }
        const outbound = await readTraceResult(callRaw, 'observability_read_timings', { kinds: ['http.outbound'] });
        assert.ok(outbound.rows.some(({ name, count }) => name.startsWith('GET ') && count >= 1));
        assert.ok(outbound.rows.every(({ name }) => !name.includes('/releases')));
        const [result] = await Promise.all([invoke(clear), approve([])]);
        assert.equal(typeof result.removed, 'number');
      });
      await visitRoute({ page: fixture.page, route: '/observability' });
      await fixture.page.getByRole('button', { name: 'Run observability self-test' }).waitFor();
      await visitRoute({ page: fixture.page, route: '/chat' });
      await fixture.page.waitForURL('**/chat');
      await fixture.page.waitForFunction(async () => {
        const response = await fetch('/api/observability/page-paints');
        if (!response.ok) throw new Error('Could not read page measurements: ' + response.status);
        const { rows } = await response.json();
        return rows.some(({ page }) => page === '/observability');
      });
      await visitRoute({ page: fixture.page, route: '/observability' });
      await fixture.page.getByRole('button', { name: 'Run observability self-test' }).click();
      await fixture.page.getByText(/Observability self-test passed/u).waitFor();
      await fixture.page.getByRole('button', { name: 'Clear recorded data' }).click();
      const confirmation = fixture.page.getByRole('alertdialog', { name: 'Clear recorded data' });
      await confirmation.getByRole('button', { name: 'Cancel' }).click();
      await confirmation.waitFor({ state: 'hidden' });
    } finally { await fixture.close(); }
  });

import assert from 'node:assert/strict';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';
import { observabilityCommandExamples } from '../../apps/desktop/src/main/composition/diagnostics/observability-tools.ts';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
const clear = 'observability_clear_trace';
const selfTest = 'observability_run_self_test';

test('the assistant can read local diagnostics, run the self-test and clear traces with approval',
  Object.keys(observabilityCommandExamples), async () => {
    const fixture = await createFixture();
    try {
      await fixture.turn(async ({ call, approve }) => {
        const invoke = (toolId, input = {}) => call('execute_delegated_tool', { toolId, input });
        const checks = await invoke(selfTest);
        assert.equal(checks.readBack, 'pass');
        assert.equal(checks.emailMasked, 'pass');
        for (const [id, example] of Object.entries(observabilityCommandExamples)) {
          if (id === selfTest || id === clear) continue;
          const input = id === 'observability_read_error' ? { errorId: checks.errorId } : example;
          const answer = await invoke(id, input);
          assert.equal(typeof answer, 'object', id);
        }
        const [result] = await Promise.all([invoke(clear), approve([])]);
        assert.equal(typeof result.removed, 'number');
      });
      await fixture.page.evaluate(() => { window.location.hash = '#/observability'; });
      await fixture.page.getByRole('button', { name: 'Run observability self-test' }).click();
      await fixture.page.getByText(/Observability self-test passed/u).waitFor();
      await fixture.page.getByRole('button', { name: 'Clear recorded data' }).click();
      const confirmation = fixture.page.getByRole('alertdialog', { name: 'Clear recorded data' });
      await confirmation.getByRole('button', { name: 'Cancel' }).click();
      await confirmation.waitFor({ state: 'hidden' });
    } finally { await fixture.close(); }
  });

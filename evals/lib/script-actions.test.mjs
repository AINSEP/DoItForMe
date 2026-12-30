import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { inbox, reminder, sheet, signing } from './demo/script-actions.mjs';

test('script opens Needs you, opts into a certificate, and returns the actual formula readback', async () => {
  const calls = [];
  const fake = { caseId: 'demo-main', id: () => 'id', item: () => 'pdf', reply: 'Scripted',
    cmd: async (...args) => { calls.push(args); return { revision: 3, values: [[{ value: 42 }]] }; } };
  await inbox({ ...fake, prompt: 'Open the Needs you tab' });
  assert.deepEqual(calls[0], ['navigation.open', { page: 'needs-you' }]);
  await signing({ ...fake, prompt: 'Finish signing this sample' });
  assert.equal(calls.at(-1)[1].includeCertificate, true);
  assert.match(await sheet({ ...fake, prompt: 'On the Expenses tab' }), /B6: 42/u);
});

test('direct reminder creation and retry use the original saved run', async () => {
  const calls = [];
  const fake = { caseId: 'demo-retry', cmd: (...args) => calls.push(args), iso: () => 'time', todoName: 'adapter',
    first(sql) {
      if (sql.includes('scheduler_runs')) return { id: 'run', sequence: 7 };
      assert.match(sql, /json_extract\(input,'\$\.job\.input\.text'\)/u);
      return { id: 'saved' };
    } };
  await reminder({ ...fake, prompt: 'Remind me tomorrow' });
  await reminder({ ...fake, prompt: 'Open the run' });
  await reminder({ ...fake, caseId: 'demo-decline', prompt: 'Do not schedule' });
  assert.deepEqual(calls, [['schedule.create', { text: 'adapter', at: 'time' }], ['schedule.history', { id: 'saved' }],
    ['schedule.openRun', { cursor: 7 }], ['schedule.retryDelivery', { id: 'run' }]]);
});

test('both memory decisions start with auto-apply off, one-shot saves require no card', () => {
  const { cases } = JSON.parse(readFileSync(new URL('../scenarios/demo-script-06-agenda.json', import.meta.url)));
  const memory = cases.filter((c) => c.fixtureRequirements === 'memory');
  assert.equal(memory.length, 2);
  for (const c of memory) {
    assert.deepEqual(c.fixture[0].input, { id: 'learning.settings.set', input: { autoApply: false } });
  }
  for (const c of cases.filter((c) => c.fixtureRequirements === 'reminders')) {
    assert.equal(c.turns[0].checks.find(({ type }) => type === 'approvals').max, 0);
  }
});

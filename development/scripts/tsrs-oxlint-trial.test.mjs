import assert from 'node:assert/strict';
import test from 'node:test';
import { report, verdict } from './tsrs-oxlint-trial.mjs';

test('the summary counts errors, keeps the first 20 and states agreement', () => {
  const output = Array.from({ length: 25 }, (_, i) => `a.ts(${i + 1},1): error TS2322: bad`).join('\n');
  const failed = report('tsrs a', { status: 1, output }, 1.25, /error TS\d+/);
  assert.match(failed.text, /^### tsrs a: 25 errors in 1\.3s/);
  assert.equal(failed.text.match(/error TS2322/g).length, 20);
  assert.equal(verdict('a', failed), 'tsrs agreed with tsc for a: NO\n');
  const passed = report('tsrs b', { status: 0, output: '' }, 2, /error TS\d+/);
  assert.equal(verdict('b', passed), 'tsrs agreed with tsc for b: yes\n');
  const crashed = report('tsrs c', { status: null, output: 'spawn failed' }, 0, /error TS\d+/);
  assert.match(crashed.text, /did not run[\s\S]*spawn failed/);
  assert.equal(verdict('c', crashed), 'tsrs agreed with tsc for c: unknown (tsrs did not run)\n');
});

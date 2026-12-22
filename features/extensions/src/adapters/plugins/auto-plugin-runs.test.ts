import assert from 'node:assert/strict';
import { it } from 'node:test';
import { guidanceFailurePorts } from './auto-plugin-runs.ts';

it('records a guidance failure once, with its cause', () => {
  const reports: { operation: string; error: unknown }[] = [];
  const { reporter, warn } = guidanceFailurePorts((report) => reports.push(report));
  const error = new Error('unreadable plugin');
  reporter.record({ error });
  warn();
  assert.deepEqual(reports, [{ operation: 'extensions.guidance.prepare', error }]);
});

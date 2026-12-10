import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DesktopSchedule } from '@difm/contracts';
import { equivalentSchedule } from './equivalent.ts';

test('changing browser access does not change the identity of a recurring prompt', () => {
  const saved: DesktopSchedule = {
    id: 'schedule-1', name: 'Daily summary', timezone: 'UTC', enabled: true, catchUp: true,
    timing: { kind: 'daily', time: '09:00' }, delivery: { kind: 'desktop' },
    job: { kind: 'agent', handler: 'run-prompt', input: { prompt: 'Summarize notes', browserAccess: 'read-only' } },
    limits: { timeMs: 30_000, tokens: 5000, costMicros: 0 },
    nextRunAt: null, lastRunAt: null, lastStatus: null, lastSummary: null,
  };
  const requested = { ...saved, name: 'Renamed summary' };
  assert.equal(equivalentSchedule([saved], { ...requested,
    job: { kind: 'agent', handler: 'run-prompt', input: { prompt: 'Summarize notes', browserAccess: 'full' } },
  })?.id, saved.id);
  assert.equal(equivalentSchedule([saved], { ...requested,
    job: { kind: 'agent', handler: 'run-prompt', input: { prompt: 'Summarize tasks', browserAccess: 'full' } },
  }), undefined);
});

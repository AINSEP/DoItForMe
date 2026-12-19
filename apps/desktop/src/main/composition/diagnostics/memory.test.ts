import { deepStrictEqual } from 'node:assert';
import { test } from 'node:test';
import { createMemoryGrowthWarnings } from './memory.ts';

function fixture() {
  let at = 0;
  const observed: string[] = [];
  const warnings = createMemoryGrowthWarnings({ now: () => at, warn: (message) => observed.push(message) });
  return {
    observed, warnings,
    sample: (minute: number, rssMb: number, memoryMetric: 'rss' | 'physical-footprint' = 'rss') => {
      at = minute * 60_000;
      warnings.observe([{ pid: 100, ppid: 1, name: 'private-process-name', memoryMetric, rssBytes: rssMb * 1_000_000 }]);
    },
  };
}

test('a transient peak stays quiet and sustained growth warns once with fixed copy', () => {
  const { observed, sample } = fixture();
  for (let minute = 0; minute < 45; minute++) sample(minute, minute === 20 ? 2500 : 500);
  deepStrictEqual(observed, []);
  for (let minute = 45; minute <= 80; minute++) sample(minute, 850);
  deepStrictEqual(observed, ['[difm] Sustained process memory growth detected.']);
});

test('a change in memory source or an unavailable sample starts a fresh growth window', () => {
  const { observed, sample, warnings } = fixture();
  for (let minute = 0; minute < 50; minute++) sample(minute, 500);
  for (let minute = 50; minute <= 90; minute++) sample(minute, 850, 'physical-footprint');
  warnings.reset();
  for (let minute = 91; minute <= 115; minute++) sample(minute, 1250, 'physical-footprint');
  deepStrictEqual(observed, []);
});

test('a sustained high memory floor warns independently of growth', () => {
  const { observed, sample } = fixture();
  for (let minute = 0; minute < 15; minute++) sample(minute, 2100);
  deepStrictEqual(observed, []);
  sample(15, 2100);
  deepStrictEqual(observed, ['[difm] Process memory stayed above the diagnostic limit.']);
});

import { deepStrictEqual, match } from 'node:assert';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createMemoryDiagnostics, createMemoryGrowthWarnings } from './memory.ts';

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

test('a host metrics failure returns unavailable readings and reports its original reason once', async () => {
  const failure = new Error('Host metrics are temporarily inaccessible.');
  const incidents: unknown[] = [];
  const read = createMemoryDiagnostics({ platform: process.platform, appKind: 'main',
    electronMetrics: () => { throw failure; }, report: (incident) => { incidents.push(incident); return { errorId: 'test-error' }; } });
  const first = await read({ panelOpen: true });
  const second = await read({ panelOpen: false });
  deepStrictEqual(first.groups, []);
  deepStrictEqual(first.rssBytes, null);
  deepStrictEqual(second.cpuPercent, null);
  deepStrictEqual(incidents, [{ operation: 'diagnostics.memory.sample', error: failure }]);
});

test('a missing OS process probe leaves memory unavailable without raising an incident', async (t) => {
  const previousPath = process.env.PATH;
  process.env.PATH = '';
  t.after(() => {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
  });
  const incidents: unknown[] = [];
  const read = createMemoryDiagnostics({ platform: 'linux', appKind: 'main',
    report: (incident) => { incidents.push(incident); return { errorId: 'test-error' }; } });
  const sample = await read({ panelOpen: true });
  deepStrictEqual(sample.groups, []);
  deepStrictEqual(sample.rssBytes, null);
  deepStrictEqual(incidents, []);
});

for (const [name, script, message] of [
  ['that exits with an error', 'exit 1', /Command failed/u],
  ['with unreadable output', 'echo not-a-process-row', /did not contain Do It For Me/u],
  ['whose list lacks this app', 'echo "1 0 100 0:00.00 init"', /did not contain Do It For Me/u],
] as const) {
  test(`a process probe ${name} leaves memory unavailable and reports one incident`, async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'difm-probe-'));
    await writeFile(join(directory, 'ps'), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
    const previousPath = process.env.PATH;
    process.env.PATH = directory;
    t.after(async () => {
      if (previousPath === undefined) delete process.env.PATH;
      else process.env.PATH = previousPath;
      await rm(directory, { recursive: true, force: true });
    });
    const incidents: { operation: string; error: unknown }[] = [];
    const read = createMemoryDiagnostics({ platform: 'linux', appKind: 'main',
      report: (incident) => { incidents.push(incident); return { errorId: 'test-error' }; } });
    const sample = await read({ panelOpen: true });
    deepStrictEqual(sample.groups, []);
    deepStrictEqual(sample.rssBytes, null);
    deepStrictEqual(incidents.map(({ operation }) => operation), ['diagnostics.memory.sample']);
    match(String(incidents[0]?.error), message);
  });
}

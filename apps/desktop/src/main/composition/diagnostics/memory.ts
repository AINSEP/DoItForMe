import { execFile } from 'node:child_process';
import { basename } from 'node:path';
import { collectProcessTreePids } from '@jini-ai/core/contracts/runtime/process';
import type { ProcessUsage } from '@jini-ai/core/contracts/site/platform-process';
import { groupMemoryMetric, readDesktopMemory, type MemoryUsage } from '@jini-ai/desktop-host/electron/memory-sampler';
import { createMemoryGrowthDetector } from '@jini-ai/observability/support-bundle';
import { listProcessUsage, sampleProcessPrivateMemory } from '@jini-ai/platform/process';
import type { ResourceProcess } from '@jini-ai/core/contracts/site/contracts-resources';
import { memorySnapshot, type MemoryProcess, type MemoryReading, type MemorySnapshot } from '../../../contracts/diagnostics-memory.ts';
import type { Diagnostics } from './index.ts';

export type MemoryHostMetrics = () => ReadonlyArray<Parameters<typeof readDesktopMemory>[0]['electronMetrics'][number] & { type: string }>;
const memoryThreshold = 1_500_000_000;
const cpuThreshold = 80;
const fast = 2_000;
const slow = 10_000;
const sampledMetrics = memorySnapshot.omit({ pollIntervalMs: true });
const unknown: MemoryReading = { rssBytes: null, memoryMetric: null, cpuPercent: null, memoryWarning: false, cpuWarning: false };
type CpuSample = { name: string; ppid: number; cpuSeconds: number; at: number; hot: boolean };

function sum(values: (number | null)[]) {
  return values.length && values.every((value) => value !== null)
    ? values.reduce<number>((total, value) => total + (value ?? 0), 0)
    : null;
}

function subtotal(processes: MemoryProcess[]): MemoryReading {
  const rssBytes = sum(processes.map((row) => row.rssBytes));
  const known = processes.flatMap((row): ResourceProcess[] => row.rssBytes === null ? [] : [{
    ...row, ppid: 0, role: 'process', rssBytes: row.rssBytes, memoryMetric: row.memoryMetric ?? undefined,
  }]);
  return {
    rssBytes, memoryMetric: rssBytes === null ? null : groupMemoryMetric({ processes: known }),
    cpuPercent: sum(processes.map((row) => row.cpuPercent)),
    memoryWarning: rssBytes !== null && rssBytes >= memoryThreshold,
    cpuWarning: processes.some((row) => row.cpuWarning),
  };
}

function cpuFor(row: Pick<CpuSample, 'name' | 'ppid' | 'cpuSeconds'>, previous: CpuSample | undefined, now: number) {
  if (!previous || previous.name !== row.name || previous.ppid !== row.ppid || row.cpuSeconds < previous.cpuSeconds || now <= previous.at) return null;
  return (row.cpuSeconds - previous.cpuSeconds) * 100_000 / (now - previous.at);
}

const safeName = (name: string) => name.trim().replace(/[\u0000-\u001f\u007f]/gu, '').slice(0, 120);

type ReadingPorts = {
  platform: NodeJS.Platform; appKind: 'main' | 'browser-host'; electronMetrics?: MemoryHostMetrics;
};

type UsageRunner = NonNullable<NonNullable<Parameters<typeof listProcessUsage>[0]>['run']>;

/** Jini does the bounded OS read and parses it. Capture the exact PID of the inventory probe. */
function probe(onPid: (pid: number) => void, onFailure: (error: NodeJS.ErrnoException) => void): UsageRunner {
  return (command, args, options) => new Promise((resolve) => {
    const child = execFile(command, [...args], { ...options, encoding: 'utf8' }, (error, stdout, stderr) => {
      if (error) onFailure(error as NodeJS.ErrnoException);
      resolve({ ok: !error, stdout, stderr, error, code: error?.code ?? 0 });
    });
    if (child.pid !== undefined) onPid(child.pid);
  });
}

async function readProcessTree(pid: number, platform: NodeJS.Platform) {
  let sampler: number | undefined;
  let failure: NodeJS.ErrnoException | undefined;
  // Jini returns an empty list for every failure, so the probe's own error is the only way to tell them apart.
  const usages = await listProcessUsage({ platform, run: probe((id) => { sampler = id; }, (error) => { failure = error; }) });
  // A machine without the system command is expected and quiet; any other failure is a fault to report.
  if (failure?.code === 'ENOENT') return;
  if (failure) throw failure;
  if (!usages.some((row) => row.pid === pid)) return [];
  // Drop the probe's edge before walking so neither its PID nor its descendants are attributed to DIFM.
  const inventory = usages.filter((row) => row.pid !== sampler);
  const owned = new Set(collectProcessTreePids({
    processes: inventory.map(({ pid: processId, ppid }) => ({ pid: processId, ppid, command: '' })),
    rootPids: [pid],
  }));
  return inventory.filter((row) => owned.has(row.pid));
}

function processRole(row: ProcessUsage, ownPid: number, appKind: 'main' | 'browser-host', electronKinds: Map<number, string>) {
  if (row.pid === ownPid) return appKind;
  switch (electronKinds.get(row.pid)) {
    case 'Tab': case 'Renderer': return 'renderer';
    case 'GPU': return 'gpu';
    case undefined: break;
    default: return 'app-helper';
  }
  const exe = basename(row.name).toLowerCase().replace(/\.exe$/u, '');
  return /^(claude|codex|agy|antigravity)(?:[-_].*)?$/u.test(exe) ? 'agent-engine' : 'child';
}

async function sampleTree({ platform, appKind, electronMetrics, previous }: ReadingPorts & { previous: Map<number, CpuSample> }) {
  const usages = await readProcessTree(process.pid, platform);
  if (!usages) return;
  if (!usages.length) throw new Error('Process inventory did not contain Do It For Me.');
  const at = performance.now();
  const electron = electronMetrics?.() ?? [];
  const kinds = new Map(electron.map(({ pid, type }) => [pid, type]));
  const rows = await readDesktopMemory({ usages, electronMetrics: electron, platform,
    samplePrivateMemory: platform === 'darwin' || platform === 'win32'
      ? (input) => sampleProcessPrivateMemory({ ...input, platform }) : undefined });
  const current = new Map<number, CpuSample>();
  const processes = rows.map((row): MemoryProcess => {
    const cpuPercent = cpuFor(row, previous.get(row.pid), at);
    const hot = cpuPercent !== null && cpuPercent >= cpuThreshold;
    current.set(row.pid, { name: row.name, ppid: row.ppid, cpuSeconds: row.cpuSeconds, at, hot });
    return {
      pid: row.pid, name: safeName(row.name), role: processRole(row, process.pid, appKind, kinds),
      rssBytes: row.rssBytes, memoryMetric: row.memoryMetric, cpuPercent,
      memoryWarning: row.rssBytes >= memoryThreshold, cpuWarning: hot && previous.get(row.pid)?.hot === true,
    };
  }).sort((a, b) => (b.rssBytes ?? -1) - (a.rssBytes ?? -1) || a.pid - b.pid);
  const app = processes.filter((row) => row.pid === process.pid || kinds.has(row.pid));
  const children = processes.filter((row) => row.pid !== process.pid && !kinds.has(row.pid));
  const snapshot = { ...subtotal(processes), groups: [
    { id: 'app' as const, metrics: subtotal(app), processes: app },
    ...(children.length ? [{ id: 'children' as const, metrics: subtotal(children), processes: children }] : []),
  ] };
  return { snapshot, current, rows };
}

// Sample the detector once a minute so its bounded history can span the full growth window.
export function createMemoryGrowthWarnings({ now, warn }: { now: () => number; warn: (message: string) => void }) {
  const detector = createMemoryGrowthDetector({ now });
  let lastObserved = -Infinity;
  return {
    observe(rows: readonly Pick<MemoryUsage, 'pid' | 'ppid' | 'name' | 'memoryMetric' | 'rssBytes'>[]) {
      const at = now();
      if (at - lastObserved < 60_000) return;
      lastObserved = at;
      const processes = rows.map(({ pid, ppid, name, memoryMetric, rssBytes }) => ({
        id: pid, kind: JSON.stringify([ppid, name, memoryMetric]), rssBytes,
      }));
      for (const { reason } of detector.observe({ processes })) {
        warn(reason === 'sustained-growth' ? '[difm] Sustained process memory growth detected.'
          : '[difm] Process memory stayed above the diagnostic limit.');
      }
    },
    reset() {
      lastObserved = -Infinity;
      detector.reset({}, { keepRateLimits: true });
    },
  };
}

export function createMemoryDiagnostics({ report, ...ports }: ReadingPorts & { report: Diagnostics['record'] }) {
  const growth = createMemoryGrowthWarnings({ now: () => performance.now(), warn: (message) => console.warn(message) });
  let previous = new Map<number, CpuSample>();
  let last: { at: number; snapshot: Omit<MemorySnapshot, 'pollIntervalMs'> } | undefined;
  let pending: Promise<Omit<MemorySnapshot, 'pollIntervalMs'>> | undefined;
  let unavailable = false;

  async function sample() {
    try {
      const reading = await sampleTree({ ...ports, previous });
      if (reading) {
        // Validate inside the sampler so an invalid native reading uses the same fallback as a failed probe.
        const result = sampledMetrics.parse(reading.snapshot);
        growth.observe(reading.rows);
        previous = reading.current;
        unavailable = false;
        return result;
      }
    } catch (error) {
      if (!unavailable) report({ operation: 'diagnostics.memory.sample', error });
      unavailable = true;
    }
    previous.clear();
    growth.reset();
    return { ...unknown, groups: [] };
  }

  return async ({ panelOpen }: { panelOpen: boolean }): Promise<MemorySnapshot> => {
    const pollIntervalMs = panelOpen ? fast : slow;
    if (last && performance.now() - last.at < fast) return { ...last.snapshot, pollIntervalMs };
    pending ??= sample().finally(() => { pending = undefined; });
    const snapshot = await pending;
    last = { at: performance.now(), snapshot };
    return { ...snapshot, pollIntervalMs };
  };
}

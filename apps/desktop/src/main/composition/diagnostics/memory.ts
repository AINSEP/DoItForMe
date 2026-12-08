import { groupMemoryMetric, readDesktopMemory } from '@jini-ai/desktop-host/electron/memory-sampler';
import { sampleProcessPrivateMemory } from '@jini-ai/platform/process';
import type { ResourceProcess } from '@jini-ai/core/contracts/site/contracts-resources';
import { type MemoryProcess, type MemoryReading, type MemorySnapshot } from '../../../contracts/diagnostics-memory.ts';
import type { Diagnostics } from './index.ts';
import { processRole, readProcessTree } from './memory-processes.ts';

export type MemoryHostMetrics = () => ReadonlyArray<Parameters<typeof readDesktopMemory>[0]['electronMetrics'][number] & { type: string }>;
const memoryThreshold = 1_500_000_000;
const cpuThreshold = 80;
const fast = 2_000;
const slow = 10_000;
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

async function sampleTree({ platform, appKind, electronMetrics, previous }: ReadingPorts & { previous: Map<number, CpuSample> }) {
  const usages = await readProcessTree(process.pid, platform);
  if (!usages.length) throw new Error('Process inventory did not contain DIFM.');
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
  return { snapshot, current };
}


export function createMemoryDiagnostics({ report, ...ports }: ReadingPorts & { report: Diagnostics['record'] }) {
  let previous = new Map<number, CpuSample>();
  let last: { at: number; snapshot: Omit<MemorySnapshot, 'pollIntervalMs'> } | undefined;
  let pending: Promise<Omit<MemorySnapshot, 'pollIntervalMs'>> | undefined;
  let unavailable = false;

  async function sample() {
    try {
      const { snapshot, current } = await sampleTree({ ...ports, previous });
      previous = current;
      unavailable = false;
      return snapshot;
    } catch (error) {
      if (!unavailable) report({ operation: 'diagnostics.memory.sample', error });
      unavailable = true;
      previous.clear();
      return { ...unknown, groups: [] };
    }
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

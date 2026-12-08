import { execFile } from 'node:child_process';
import { basename } from 'node:path';
import { listProcessUsage } from '@jini-ai/platform/process';
import type { ProcessUsage } from '@jini-ai/core/contracts/site/platform-process';

type UsageRunner = NonNullable<NonNullable<Parameters<typeof listProcessUsage>[0]>['run']>;

/** Jini does the bounded OS read and parses it. Capture the probe's exact PID, not a name filter. */
function probe(onPid: (pid: number) => void, onFailure: (error: unknown) => void): UsageRunner {
  return (command, args, options) => new Promise((resolve) => {
    const child = execFile(command, [...args], { ...options, encoding: 'utf8' }, (error, stdout, stderr) => {
      if (error) onFailure(error);
      resolve({ ok: !error, stdout, stderr, error, code: error?.code ?? 0 });
    });
    if (child.pid !== undefined) onPid(child.pid);
  });
}

export async function readProcessTree(pid: number, platform: NodeJS.Platform) {
  let sampler: number | undefined;
  let failure: unknown;
  const usages = await listProcessUsage({ platform, run: probe((id) => { sampler = id; }, (error) => { failure = error; }) });
  if (failure) throw failure;
  return ownTree(usages, pid, sampler);
}

export function ownTree(usages: ProcessUsage[], pid: number, sampler?: number) {
  const root = usages.find((row) => row.pid === pid);
  if (!root) return [];
  const children = new Map<number, ProcessUsage[]>();
  for (const row of usages) {
    const siblings = children.get(row.ppid) ?? [];
    siblings.push(row);
    children.set(row.ppid, siblings);
  }
  const seen = new Set([pid, sampler]);
  const result = [root];
  for (const parent of result) {
    for (const child of children.get(parent.pid) ?? []) {
      if (seen.has(child.pid)) continue;
      seen.add(child.pid);
      result.push(child);
    }
  }
  return result;
}

export function processRole(row: ProcessUsage, ownPid: number, appKind: 'main' | 'browser-host', electronKinds: Map<number, string>) {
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

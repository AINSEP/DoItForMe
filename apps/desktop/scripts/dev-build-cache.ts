import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setImmediate } from 'node:timers/promises';

export type BuildStep = {
  name: string;
  inputs: () => string[];
  outputs: () => string[];
  dependencies?: string[];
  run: () => Promise<void>;
};

type CacheEntry = { input: string; output: string };
type BuildOptions = { cache: string; steps: BuildStep[]; signal: AbortSignal; force?: boolean; nodeVersion?: string; limit?: number };
const ignored = new Set(['node_modules', 'dist', '.git', '.cache', '.dev-app']);

export function filesIn(root: string): string[] {
  const info = lstatSync(root, { throwIfNoEntry: false });
  if (!info) return [];
  if (!info.isDirectory()) return [root];
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) =>
    ignored.has(entry.name) ? [] : filesIn(path.join(root, entry.name)));
}

export function fingerprint(files: string[], contents: boolean) {
  const hash = createHash('sha256');
  for (const file of [...new Set(files)].sort()) {
    const info = lstatSync(file, { throwIfNoEntry: false });
    hash.update(JSON.stringify([file, info?.size, info?.mtimeMs, info?.ctimeMs, info?.ino]));
    if (contents && info) hash.update(readFileSync(file));
  }
  return hash.digest('hex');
}

function readEntry(file: string): CacheEntry | undefined {
  try { return JSON.parse(readFileSync(file, 'utf8')) as CacheEntry; }
  catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

function buildInput(step: BuildStep, options: BuildOptions, upstream: CacheEntry[]) {
  return createHash('sha256').update(JSON.stringify([options.nodeVersion ?? process.version, upstream, fingerprint(step.inputs(), true)])).digest('hex');
}

async function runStep(step: BuildStep, options: BuildOptions, upstream: CacheEntry[]) {
  const { cache, signal, force } = options;
  const file = path.join(cache, step.name + '.json');
  const inputs = () => buildInput(step, options, upstream);
  const input = inputs();
  const previous = readEntry(file);
  const before = fingerprint(step.outputs(), false);
  if (!force && previous?.input === input && previous.output === before) return { key: previous, rebuilt: false };
  // Invalidate before touching outputs so an unsuccessful build can never reuse its old entry.
  rmSync(file, { force: true });
  await step.run();
  await setImmediate();
  signal.throwIfAborted();
  if (inputs() !== input) throw new Error(`Inputs changed while building ${step.name}. Run the build again.`);
  const key = { input, output: fingerprint(step.outputs(), false) };
  return { key, rebuilt: true };
}

function processExists(pid: number) {
  try { process.kill(pid, 0); return true; }
  catch (error) { return (error as NodeJS.ErrnoException).code !== 'ESRCH'; }
}

function claimCache(cache: string) {
  mkdirSync(cache, { recursive: true });
  const claim = path.join(cache, `active-${process.pid}`);
  writeFileSync(claim, '', { flag: 'wx' });
  const release = () => rmSync(claim, { force: true });
  try {
    // Publish our claim first so two launchers cannot both enter the build.
    for (const name of readdirSync(cache)) {
      const pid = /^active-(\d+)$/u.exec(name)?.[1];
      if (pid && Number(pid) !== process.pid && processExists(Number(pid))) {
        throw new Error('Another desktop build is already running.');
      }
    }
    return release;
  } catch (error) {
    release();
    throw error;
  }
}

type StepResult = { step: BuildStep; upstream: CacheEntry[]; key: CacheEntry; rebuilt: boolean };

// Independent steps share a few slots: enough to use the machine without exhausting a 16 GB one.
function limiter(limit: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(work: () => Promise<T>) => {
    while (active >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try { return await work(); }
    finally {
      active--;
      waiting.shift()?.();
    }
  };
}

function checkOrder(steps: BuildStep[]) {
  const seen = new Set<string>();
  for (const step of steps) {
    const missing = step.dependencies?.find((name) => !seen.has(name));
    if (missing) throw new Error(`Build dependency ${missing} must run before ${step.name}.`);
    seen.add(step.name);
  }
}

async function buildSteps(options: BuildOptions) {
  checkOrder(options.steps);
  const slot = limiter(options.limit ?? 3);
  const started = new Map<string, Promise<StepResult>>();
  let failure: { error: unknown } | undefined;
  for (const step of options.steps) {
    const needed = (step.dependencies ?? []).map((name) => started.get(name)!);
    const result = Promise.all(needed).then((results) => slot(async () => {
      if (failure) throw failure.error;
      options.signal.throwIfAborted();
      const upstream = results.map(({ key }) => key);
      // Record the failure before the slot is handed on, so no queued step starts after it.
      try { return { step, upstream, ...await runStep(step, options, upstream) }; }
      catch (error) {
        failure ??= { error };
        throw error;
      }
    }));
    started.set(step.name, result);
  }
  // Wait for every running compiler before releasing the cache, even after a failure.
  await Promise.allSettled(started.values());
  if (failure) throw failure.error;
  return Promise.all(started.values());
}

function verifyResults(results: StepResult[], options: BuildOptions) {
  for (const { step, upstream, key } of results) {
    if (buildInput(step, options, upstream) !== key.input || fingerprint(step.outputs(), false) !== key.output) {
      throw new Error(`Inputs or outputs changed while building ${step.name}. Run the build again.`);
    }
  }
}

function saveResults(results: StepResult[], options: BuildOptions) {
  for (const { step, key } of results) {
    const file = path.join(options.cache, step.name + '.json');
    const staging = file + '.pending';
    writeFileSync(staging, JSON.stringify(key));
    renameSync(staging, file);
  }
}

export async function runDevBuild(options: BuildOptions) {
  const release = claimCache(options.cache);
  try {
    const results = await buildSteps(options);
    const rebuilt = results.filter((result) => result.rebuilt);
    if (rebuilt.length) {
      verifyResults(results, options);
      await setImmediate();
      options.signal.throwIfAborted();
      saveResults(rebuilt, options);
    }
    return rebuilt.map(({ step }) => step.name);
  } finally {
    release();
  }
}

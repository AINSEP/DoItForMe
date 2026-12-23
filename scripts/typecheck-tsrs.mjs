import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { root } from './changed-files.mjs';

const launcher = path.join(root, 'node_modules/tsrs/bin/tsrs');
const concurrency = Math.min(3, availableParallelism());

function configsByDirectory() {
  const files = execFileSync('git', ['ls-files', '-coz', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  const groups = new Map();
  for (const file of [...new Set(files.split('\0'))].sort()) {
    if (!/(?:^|\/)tsconfig(?:\.[^/]+)?\.json$/u.test(file) || !existsSync(path.join(root, file))) continue;
    const directory = path.posix.dirname(file);
    const configs = groups.get(directory) ?? [];
    configs.push(file);
    groups.set(directory, configs);
  }
  return [...groups];
}

function check(config) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [launcher, '--noEmit', '-p', config], { cwd: root, stdio: 'ignore' });
    child.once('error', (error) => resolve(`launch failed (${error.code ?? error.name})`));
    child.once('close', (code, signal) => resolve(code === 0 ? undefined : signal ?? `exit ${code}`));
  });
}

async function checkDirectory([directory, configs]) {
  const failures = [];
  // Keep configs in the same directory serial because they may share incremental build state.
  for (const config of configs) {
    const failure = await check(config);
    if (failure) failures.push(`${path.posix.basename(config)} (${failure})`);
  }
  return failures.length ? `${directory}: ${failures.join(', ')}` : undefined;
}

async function run() {
  if (!existsSync(launcher)) {
    console.error('The pinned tsrs checker is missing. Run pnpm install --frozen-lockfile.');
    return 1;
  }
  const pending = configsByDirectory();
  const failures = [];
  async function worker() {
    for (let group = pending.shift(); group; group = pending.shift()) {
      const failure = await checkDirectory(group);
      if (failure) failures.push(failure);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  for (const failure of failures.sort()) console.error(failure);
  return failures.length ? 1 : 0;
}

process.exitCode = await run();

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { root } from './changed-files.mjs';
import { typecheck } from './tsrs.mjs';

const concurrency = Math.min(3, availableParallelism());
// Not projects, so a compiler rejects them on their own: the shared bases other configs extend, and the config that only
// gives the test runner its paths.
const notProjects = new Set(['tsconfig.base.json', 'apps/desktop/tsconfig.base.json', 'development/coverage/tsconfig.json']);

function configsByDirectory() {
  const files = execFileSync('git', ['ls-files', '-coz', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  const groups = new Map();
  for (const file of [...new Set(files.split('\0'))].sort()) {
    if (!/(?:^|\/)tsconfig(?:\.[^/]+)?\.json$/u.test(file) || notProjects.has(file) || !existsSync(path.join(root, file))) continue;
    const directory = path.posix.dirname(file);
    const configs = groups.get(directory) ?? [];
    configs.push(file);
    groups.set(directory, configs);
  }
  return [...groups];
}

async function checkDirectory([directory, configs]) {
  const failures = [];
  // Keep configs in the same directory serial because they may share incremental build state.
  for (const config of configs) {
    const failure = await typecheck(config, { cwd: root, stdio: 'ignore' });
    if (failure) failures.push(`${path.posix.basename(config)} (${failure})`);
  }
  return failures.length ? `${directory}: ${failures.join(', ')}` : undefined;
}

async function run() {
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

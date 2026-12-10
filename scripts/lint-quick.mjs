import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { changedFiles, root } from './changed-files.mjs';

function run(files) {
  if (!files.length) {
    console.log('no changed files');
    return 0;
  }
  const args = ['-c', '.oxlintrc.json', '--', ...files];
  const local = path.join(root, 'node_modules/oxlint/bin/oxlint');
  const [bin, ...argv] = existsSync(local)
    ? [process.execPath, local, ...args]
    : ['oxlint', ...args];
  const result = spawnSync(bin, argv, { cwd: root, stdio: 'inherit' });
  if (result.error?.code === 'ENOENT' && bin === 'oxlint') {
    throw new Error('Oxlint is unavailable. Use the pinned workspace binary or make Oxlint available on PATH.');
  }
  if (result.error) throw result.error;
  if (result.signal) throw new Error(`Oxlint was killed by ${result.signal}`);
  return result.status ?? 1;
}

try {
  process.exitCode = run(changedFiles(/\.(?:ts|tsx|mjs|js)$/u));
} catch (error) {
  console.error(`lint:quick: ${error.message}`);
  process.exitCode = 1;
}

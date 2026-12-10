import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, lstatSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });

function changedFiles() {
  const base = git('merge-base', 'HEAD', 'origin/main').trim();
  const diff = (...refs) => git('diff', '--name-only', '--diff-filter=ACMRT', '-z', ...refs, '--');
  const names = [
    diff(base, 'HEAD'),
    diff('--cached', 'HEAD'),
    diff(),
    git('ls-files', '--others', '--exclude-standard', '-z'),
  ].flatMap((list) => list.split('\0'));
  return [...new Set(names)].filter((file) => /\.(?:ts|tsx|mjs|js)$/u.test(file)
    && lstatSync(path.join(root, file), { throwIfNoEntry: false })?.isFile());
}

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
  process.exitCode = run(changedFiles());
} catch (error) {
  console.error(`lint:quick: ${error.message}`);
  process.exitCode = 1;
}

import { execFileSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });

export const changeBase = () => git('merge-base', 'HEAD', 'origin/main').trim();

export function changedFiles(extension, base = changeBase()) {
  const diff = (...refs) => git('diff', '--name-only', '--diff-filter=ACMRT', '-z', ...refs, '--');
  const names = [
    diff(base, 'HEAD'),
    diff('--cached', 'HEAD'),
    diff(),
    git('ls-files', '--others', '--exclude-standard', '-z'),
  ].flatMap((list) => list.split('\0'));
  return [...new Set(names)].filter((file) => extension.test(file)
    && lstatSync(path.join(root, file), { throwIfNoEntry: false })?.isFile());
}

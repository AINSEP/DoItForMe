import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import type { PluginRecord } from './registry.ts';

export async function readPackageFile({ record, file }: { record: PluginRecord; file: string }) {
  if (!record.files.includes(file)) throw new Error('This file is unavailable in the installed package.');
  if (!(await lstat(record.root)).isDirectory()) throw new Error('The plugin folder is missing.');
  const root = await realpath(record.root);
  const target = await realpath(path.join(root, file));
  const relative = path.relative(root, target);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error('This file is outside the installed package.');
  const info = await lstat(target);
  if (!info.isFile() || info.size > 256 * 1024) throw new Error('This file is too large to preview.');
  return readFile(target, 'utf8');
}

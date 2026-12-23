import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import type { PluginRecord } from './registry.ts';

// The fixed code is the only part of the failure that the local incident history keeps.
const unusable = (message: string) => Object.assign(new Error(message), { code: 'DIFM_PLUGIN_FILE' });

export async function readPackageFile({ record, file }: { record: PluginRecord; file: string }) {
  if (!record.files.includes(file)) throw unusable('This file is unavailable in the installed package.');
  if (!(await lstat(record.root)).isDirectory()) throw unusable('The plugin folder is missing.');
  const root = await realpath(record.root);
  const target = await realpath(path.join(root, file));
  const relative = path.relative(root, target);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw unusable('This file is outside the installed package.');
  const info = await lstat(target);
  if (!info.isFile()) throw unusable('This package path is not a regular file.');
  return readFile(target, 'utf8');
}

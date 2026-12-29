import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const compress = promisify(gzip);
const renderer = path.resolve(import.meta.dirname, '../dist/renderer');
const variants = path.join(renderer, '.vite', 'gzip');

for (const entry of await readdir(renderer, { recursive: true, withFileTypes: true })) {
  const source = path.join(entry.parentPath, entry.name);
  const name = path.relative(renderer, source);
  // The shell HTML is assembled by the host with the sandbox address and token tag.
  if (!entry.isFile() || !/\.(?:css|js|mjs|html)$/iu.test(name) || name === 'index.html') continue;
  const target = path.join(variants, name + '.gz');
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, await compress(await readFile(source)));
}

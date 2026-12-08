import { copyFileSync, globSync, lstatSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const typescript = /\.(?:[cm]?ts|tsx)$/u;
for (const source of globSync('features/*/src/**/*', { cwd: root })) {
  const file = path.join(root, source);
  if (typescript.test(source) || !lstatSync(file).isFile()) continue;
  const target = path.join(root, source.replace(/^features\/([^/]+)\/src\//u, 'features/$1/dist/'));
  mkdirSync(path.dirname(target), { recursive: true });
  copyFileSync(file, target);
}

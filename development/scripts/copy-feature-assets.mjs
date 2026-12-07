import { copyFileSync, globSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const asset = /\.(?:css|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|wasm)$/iu;
for (const source of globSync('features/*/src/**/*', { cwd: root }).filter((name) => asset.test(name))) {
  const target = path.join(root, source.replace(/^features\/([^/]+)\/src\//u, 'features/$1/dist/'));
  mkdirSync(path.dirname(target), { recursive: true });
  copyFileSync(path.join(root, source), target);
}

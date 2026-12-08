/**
 * Removes build output directories given as arguments. Node instead of `rm -rf` so the pnpm
 * scripts run unchanged on Windows.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
for (const dir of process.argv.slice(2)) {
  fs.rmSync(path.resolve(root, dir), { recursive: true, force: true });
}

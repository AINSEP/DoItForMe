import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const appRoot = path.resolve(import.meta.dirname, '..');
const dist = path.join(appRoot, 'dist');
const preload = path.join(dist, 'preload');
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
mkdirSync(preload, { recursive: true });
const staging = mkdtempSync(path.join(dist, '.preload-'));
try {
  execFileSync(process.execPath, [tsc, '-p', 'tsconfig.preload.json', '--outDir', staging], { cwd: appRoot, stdio: 'inherit' });
  const emitted = path.join(staging, 'preload');
  // Each preload is self-contained, so a running app can keep using it during compilation.
  for (const file of readdirSync(emitted)) renameSync(path.join(emitted, file), path.join(preload, file));
} finally {
  rmSync(staging, { recursive: true, force: true });
}

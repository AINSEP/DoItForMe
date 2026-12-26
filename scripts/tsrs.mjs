// The one way this repository type checks without emitting. tsc still builds JavaScript and declarations.
// Usage, from the folder that holds the configs: node <root>/scripts/tsrs.mjs <tsconfig>...
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from './changed-files.mjs';

// Use the workspace package entry directly so the same launcher works on Windows.
function launcher() {
  const local = path.join(root, 'node_modules/tsrs/bin/tsrs');
  const found = existsSync(local) ? local : process.env.TSRS_BIN;
  if (!found) throw new Error('tsrs is unavailable. Run pnpm install --frozen-lockfile or set TSRS_BIN to the pinned tsrs launcher.');
  return found;
}

/** Resolves to what went wrong, or to nothing when the config type checks. */
export function typecheck(config, { cwd = process.cwd(), stdio = 'inherit' } = {}) {
  // tsrs 7 checks side-effect imports (the CSS ones) by default; TypeScript 5.9, which builds, does not.
  const args = [launcher(), '--noEmit', '--noUncheckedSideEffectImports', 'false', '-p', config];
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd, stdio });
    child.once('error', (error) => resolve(`launch failed (${error.code ?? error.name})`));
    child.once('close', (code, signal) => resolve(code === 0 ? undefined : signal ?? `exit ${code}`));
  });
}

async function main(configs) {
  if (!configs.length) throw new Error('Name at least one tsconfig to check.');
  let failed = false;
  // Every config is checked, even after one fails.
  for (const config of configs) {
    const failure = await typecheck(config);
    if (failure) {
      console.error(`tsrs ${config}: ${failure}`);
      failed = true;
    }
  }
  return failed ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));

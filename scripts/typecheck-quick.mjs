import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { changedFiles, root } from './changed-files.mjs';

const desktop = (name) => `apps/desktop/tsconfig.${name}.json`;

function configsFor(file) {
  const workspace = /^(features\/[^/]+|packages\/[^/]+|plugins\/agent\/[^/]+)\//u.exec(file)?.[1];
  const config = workspace && `${workspace}/tsconfig.json`;
  if (config && existsSync(path.join(root, config))) {
    return /^packages\/sortable-nav\/src\/(?:core\/|index\.ts$)/u.test(file)
      ? [config, 'packages/sortable-nav/tsconfig.core.json']
      : [config];
  }

  // Plugins without their own project use the desktop configs that consume them.
  if (/^plugins\/agent\/[^/]+\/src\/react\//u.test(file)) return [desktop('renderer')];
  if (/^plugins\/agent\/meetings\/src\/(?:tools|main)\//u.test(file)) return [desktop('scripts')];
  if (file.startsWith('scripts/') || file.startsWith('apps/desktop/scripts/')) return [desktop('scripts')];
  if (!file.startsWith('apps/desktop/src/')) return [];
  if (file.endsWith('.test.ts')) return [desktop('scripts')];
  const area = /^apps\/desktop\/src\/(?:features\/[^/]+\/)?([^/]+)\//u.exec(file)?.[1];
  if (area === 'contracts') return [desktop('main'), desktop('renderer')];
  if (area === 'web-host') return [desktop('web')];
  return ['main', 'preload', 'renderer'].includes(area) ? [desktop(area)] : [];
}

function run(files) {
  if (!files.length) {
    console.log('no changed TypeScript files');
    return 0;
  }
  const configs = [...new Set(files.flatMap(configsFor))].sort();
  if (!configs.length) {
    console.log('no CI TypeScript configs for changed TypeScript files');
    return 0;
  }
  // Use the workspace package entry directly so the same launcher works on Windows.
  const local = path.join(root, 'node_modules/tsrs/bin/tsrs');
  const launcher = existsSync(local) ? local : process.env.TSRS_BIN;
  if (!launcher) throw new Error('tsrs is unavailable. Use the pinned workspace package or set TSRS_BIN to the pinned tsrs launcher.');

  let failed = false;
  for (const config of configs) {
    console.log(`typecheck:quick: ${config}`);
    const result = spawnSync(process.execPath, [launcher, '--noEmit', '--noUncheckedSideEffectImports', 'false', '-p', config], {
      cwd: root,
      stdio: 'inherit',
    });
    if (result.error) throw result.error;
    if (result.signal) console.error(`tsrs was killed by ${result.signal}`);
    if (result.status !== 0) failed = true;
  }
  return failed ? 1 : 0;
}

try {
  process.exitCode = run(changedFiles(/\.(?:ts|tsx)$/u));
} catch (error) {
  console.error(`typecheck:quick: ${error.message}`);
  process.exitCode = 1;
}

import { existsSync } from 'node:fs';
import path from 'node:path';
import { changedFiles, root } from './changed-files.mjs';
import { typecheck } from './tsrs.mjs';

const desktop = (name) => `apps/desktop/tsconfig.${name}.json`;

function configsFor(file) {
  const workspace = /^(features\/[^/]+|packages\/[^/]+|plugins\/agent\/[^/]+)\//u.exec(file)?.[1];
  const config = workspace && `${workspace}/tsconfig.json`;
  if (config && existsSync(path.join(root, config))) return [config];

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

async function run(files) {
  if (!files.length) {
    console.log('no changed TypeScript files');
    return 0;
  }
  const configs = [...new Set(files.flatMap(configsFor))].sort();
  if (!configs.length) {
    console.log('no CI TypeScript configs for changed TypeScript files');
    return 0;
  }

  let failed = false;
  for (const config of configs) {
    console.log(`typecheck:quick: ${config}`);
    const failure = await typecheck(config, { cwd: root });
    if (failure) {
      console.error(`tsrs ${config}: ${failure}`);
      failed = true;
    }
  }
  return failed ? 1 : 0;
}

process.exitCode = await run(changedFiles(/\.(?:ts|tsx)$/u));

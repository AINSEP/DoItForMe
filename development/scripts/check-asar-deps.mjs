import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const desktopManifest = fileURLToPath(new URL('../../apps/desktop/package.json', import.meta.url));

export function findMissingDependencies(listing, rootManifest, readWorkspaceManifest) {
  const entries = new Set(listing.map((entry) => entry.replaceAll('\\', '/').replace(/^\//u, '')));
  const missing = new Set();
  const visited = new Set();

  function checkDependencies(manifest, packageDir) {
    if (visited.has(packageDir)) return;
    visited.add(packageDir);

    for (const [name, specifier] of Object.entries(manifest.dependencies ?? {})) {
      const dependencyDir = resolveDependency(entries, packageDir, name);
      if (!dependencyDir) {
        missing.add(`${manifest.name} → ${name}`);
      } else if (specifier.startsWith('workspace:')) {
        checkDependencies(readWorkspaceManifest(manifest, name), dependencyDir);
      }
    }
  }

  checkDependencies(rootManifest, '.');
  return [...missing].sort();
}

function resolveDependency(entries, packageDir, name) {
  for (let directory = packageDir; ; directory = posix.dirname(directory)) {
    if (posix.basename(directory) !== 'node_modules') {
      const candidate = posix.join(directory, 'node_modules', name);
      if (entries.has(`${candidate}/package.json`)) return candidate;
    }
    if (directory === '.') return undefined;
  }
}

function main(archive) {
  if (!archive) throw new Error('Usage: node development/scripts/check-asar-deps.mjs <app.asar>');

  // Use the same locked ASAR implementation as electron-builder under pnpm's isolated layout.
  const desktopRequire = createRequire(desktopManifest);
  const builderRequire = createRequire(desktopRequire.resolve('electron-builder'));
  const appBuilderRequire = createRequire(builderRequire.resolve('app-builder-lib'));
  const { listPackage } = appBuilderRequire('@electron/asar');

  const manifestPaths = new WeakMap();
  function readManifest(filename) {
    const manifest = JSON.parse(readFileSync(filename, 'utf8'));
    manifestPaths.set(manifest, filename);
    return manifest;
  }

  const missing = findMissingDependencies(listPackage(archive), readManifest(desktopManifest), (parent, name) => {
    const workspaceDir = realpathSync(join(dirname(manifestPaths.get(parent)), 'node_modules', name));
    return readManifest(join(workspaceDir, 'package.json'));
  });

  if (missing.length) {
    console.error(`Missing runtime dependencies in ${archive}:\n${missing.join('\n')}`);
    process.exitCode = 1;
  } else {
    console.log(`All declared desktop and workspace runtime dependencies are present in ${archive}`);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv[2]);
}

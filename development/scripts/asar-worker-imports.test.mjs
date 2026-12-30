import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { runtimeImportReferences } from '@jini-ai/devops/packaging/electron/typescript';
import ts from 'typescript';
import { parse } from 'yaml';

const root = resolve(import.meta.dirname, '../..');
const desktop = join(root, 'apps/desktop');
const desktopRequire = createRequire(join(desktop, 'package.json'));
const builderRequire = createRequire(desktopRequire.resolve('electron-builder'));
const appBuilderRequire = createRequire(builderRequire.resolve('app-builder-lib'));
const { FileMatcher } = appBuilderRequire('./fileMatcher.js');
const read = (file) => readFileSync(file, 'utf8');

function checkImports({ entry, archiveRoot, sourceRoot, packagePath, onDisk, unpacked, missing }) {
  const pending = [entry];
  const visited = new Set();
  while (pending.length) {
    const file = pending.pop();
    if (visited.has(file)) continue;
    visited.add(file);
    const archiveFile = join(archiveRoot, packagePath, 'dist', relative(sourceRoot, file).replace(/\.ts$/u, '.js'));
    if (onDisk && !unpacked(archiveFile, statSync(file))) missing.push(relative(archiveRoot, archiveFile));
    for (const { specifier, typeOnly } of runtimeImportReferences({ compiler: ts, file, source: read(file) })) {
      if (typeOnly || !specifier.startsWith('.')) continue;
      const imported = resolve(dirname(file), specifier);
      const source = existsSync(imported) ? imported : imported.replace(/\.js$/u, '.ts');
      assert.ok(existsSync(source), `${relative(root, file)} imports missing file ${specifier}`);
      pending.push(source);
    }
  }
}

test('packaged workers and their relative imports stay together', () => {
  const { asarUnpack } = parse(read(join(desktop, 'electron-builder.yml')));
  const archiveRoot = join(desktop, 'dist', 'worker-test.asar');
  const unpacked = new FileMatcher(archiveRoot, archiveRoot, (pattern) => pattern, asarUnpack).createFilter();
  const missing = [];
  const packages = globSync('features/*/package.json', { cwd: root }).map((manifest) => {
    const name = JSON.parse(read(join(root, manifest))).name;
    return { sourceRoot: join(root, dirname(manifest), 'src'), packagePath: join('node_modules', name) };
  });
  packages.push({ sourceRoot: join(desktop, 'src'), packagePath: '', scope: 'main/' });

  let onDiskEntries = 0;
  for (const { sourceRoot, packagePath, scope = '' } of packages) {
    // workerEntry redirects to app.asar.unpacked. Direct Worker URLs stay inside app.asar
    // unless electron-builder explicitly unpacks them.
    const entries = globSync(scope + '**/*-worker.ts', { cwd: sourceRoot });
    const launchers = globSync(scope + '**/*.ts', { cwd: sourceRoot, exclude: ['**/*.test.ts', '**/*.spec.ts'] });
    const redirected = new Set(launchers.flatMap((file) =>
      [...read(join(sourceRoot, file)).matchAll(/\bworkerEntry\(\{[^}]*\bstem:\s*['"]([^'"]+)['"]/gu)]
        .map(([, stem]) => join(dirname(file), stem + '.ts'))));
    for (const entry of new Set([...entries, ...redirected])) {
      const file = join(sourceRoot, entry);
      const emitted = join(archiveRoot, packagePath, 'dist', entry.replace(/\.ts$/u, '.js'));
      const onDisk = redirected.has(entry) || unpacked(emitted, statSync(file));
      if (onDisk) onDiskEntries++;
      checkImports({ entry: file, archiveRoot, sourceRoot, packagePath, onDisk, unpacked, missing });
    }
  }
  assert.ok(onDiskEntries, 'No on-disk workers were found');
  assert.deepEqual([...new Set(missing)].sort(), [], 'Worker files missing from asarUnpack');
});

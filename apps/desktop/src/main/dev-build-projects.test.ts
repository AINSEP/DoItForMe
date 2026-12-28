import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { runDevBuild } from '../../scripts/dev-build-cache.ts';
import { featureAssets, projectsStep, type ProjectsOptions } from '../../scripts/dev-build-projects.ts';

const tsrs = path.join(path.dirname(createRequire(import.meta.url).resolve('tsrs/package.json')), 'bin/tsrs');
const compilerOptions = { composite: true, declaration: true, rootDir: 'src', outDir: 'dist', types: [], module: 'NodeNext' };

// A real two-project solution, because the behaviour under test is what `tsrs -b` itself overlooks.
function fixture(t: TestContext) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'difm-dev-projects-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const at = (...parts: string[]) => path.join(root, ...parts);
  const json = (file: string, value: unknown) => writeFileSync(at(file), JSON.stringify(value));
  for (const name of ['base', 'app']) mkdirSync(at(name, 'src'), { recursive: true });
  json('package.json', { type: 'module' });
  json('tsconfig.json', { files: [], references: [{ path: './base' }, { path: './app' }] });
  json('base/tsconfig.json', { compilerOptions, include: ['src/**/*.ts'] });
  json('app/tsconfig.json', { compilerOptions, include: ['src/**/*.ts'], references: [{ path: '../base' }] });
  writeFileSync(at('base/src/value.ts'), 'export const value = 1;\n');
  writeFileSync(at('app/src/main.ts'), "export { value } from '../../base/dist/value.js';\n");
  writeFileSync(at('app/src/theme.css'), 'a {}');
  const options: ProjectsOptions = {
    name: 'projects', configs: [at('base/tsconfig.json'), at('app/tsconfig.json')], manifest: at('manifest.json'),
    inputs: () => [], assets: () => featureAssets(at('app')),
    compile: async () => spawnSync(process.execPath, [tsrs, '-b', at('tsconfig.json')], { cwd: root }).status!,
    copyAssets: async () => {
      if (existsSync(at('app/src/theme.css'))) writeFileSync(at('app/dist/theme.css'), 'a {}');
    },
  };
  const build = (override: Partial<ProjectsOptions> = {}) =>
    runDevBuild({ cache: at('cache'), steps: [projectsStep({ ...options, ...override })], signal: new AbortController().signal });
  return { at, build, options };
}

test('deleted and renamed sources and assets leave nothing loadable in dist', async (t) => {
  const { at, build } = fixture(t);
  writeFileSync(at('base/src/extra.ts'), 'export const extra = 2;\n');
  assert.deepEqual(await build(), ['projects']);
  assert.deepEqual(await build(), []);
  renameSync(at('base/src/extra.ts'), at('base/src/renamed.ts'));
  await build();
  assert.equal(existsSync(at('base/dist/extra.js')), false);
  assert.equal(existsSync(at('base/dist/extra.d.ts')), false);
  assert.equal(existsSync(at('base/dist/renamed.js')), true);
  rmSync(at('base/src/renamed.ts'));
  rmSync(at('app/src/theme.css'));
  await build();
  assert.equal(existsSync(at('base/dist/renamed.js')), false);
  assert.equal(existsSync(at('app/dist/theme.css')), false);
});

test('a missing or altered output is emitted again', async (t) => {
  const { at, build } = fixture(t);
  await build();
  const original = readFileSync(at('base/dist/value.js'), 'utf8');
  rmSync(at('base/dist/value.js'));
  assert.deepEqual(await build(), ['projects']);
  assert.equal(readFileSync(at('base/dist/value.js'), 'utf8'), original);
  writeFileSync(at('base/dist/value.js'), 'external build');
  assert.deepEqual(await build(), ['projects']);
  assert.equal(readFileSync(at('base/dist/value.js'), 'utf8'), original);
});

test('a type error is never reused and the next good build recovers', async (t) => {
  const { at, build } = fixture(t);
  await build();
  writeFileSync(at('base/src/value.ts'), "export const value: number = 'one';\n");
  await assert.rejects(build(), /TypeScript reported errors/u);
  await assert.rejects(build(), /TypeScript reported errors/u);
  writeFileSync(at('base/src/value.ts'), 'export const value = 1;\n');
  assert.deepEqual(await build(), ['projects']);
  assert.match(readFileSync(at('base/dist/value.js'), 'utf8'), /value = 1/u);
});

test('an interrupted compile trusts none of its half-written output', async (t) => {
  const { at, build, options } = fixture(t);
  await build();
  writeFileSync(at('base/src/value.ts'), 'export const value = 3;\n');
  await assert.rejects(build({ compile: async () => {
    writeFileSync(at('base/dist/value.js'), 'export const val');
    throw new Error('killed');
  } }), /killed/u);
  // Reverting the source would otherwise look current to `tsrs -b`.
  writeFileSync(at('base/src/value.ts'), 'export const value = 1;\n');
  assert.deepEqual(await build(options), ['projects']);
  assert.match(readFileSync(at('base/dist/value.js'), 'utf8'), /value = 1/u);
});

import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { filesIn, runDevBuild, type BuildStep } from '../../scripts/dev-build-cache.ts';

const metadata = ['tsconfig.json', 'package.json', 'pnpm-lock.yaml', 'build.ts'];

function fixture(t: TestContext) {
  const root = mkdtempSync(path.join(tmpdir(), 'difm-dev-cache-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'src');
  const dist = path.join(root, 'dist');
  const cache = path.join(root, 'cache');
  const input = (file: string) => path.join(source, file);
  const output = (file: string) => path.join(dist, file);
  const write = (file: string, text: string) => writeFileSync(input(file), text);
  mkdirSync(source);
  for (const file of ['index.ts', 'theme.css', ...metadata]) write(file, file);
  const step: BuildStep = {
    name: 'main', inputs: () => filesIn(source), outputs: () => filesIn(dist),
    run: async () => {
      rmSync(dist, { recursive: true, force: true });
      mkdirSync(dist);
      for (const file of filesIn(source)) {
        const name = path.basename(file).replace(/\.ts$/u, '.js');
        writeFileSync(output(name), readFileSync(file));
      }
    },
  };
  const build = (options: Partial<Parameters<typeof runDevBuild>[0]> = {}) =>
    runDevBuild({ cache, steps: [step], signal: new AbortController().signal, ...options });
  return { input, output, write, step, build };
}

test('unchanged inputs and outputs skip the step', async (t) => {
  const { build } = fixture(t);
  assert.deepEqual(await build(), ['main']);
  assert.deepEqual(await build(), []);
});

for (const file of ['index.ts', 'theme.css', ...metadata]) {
  test(`editing ${file} rebuilds the step`, async (t) => {
    const { build, write } = fixture(t);
    await build();
    write(file, 'changed');
    assert.deepEqual(await build(), ['main']);
    assert.deepEqual(await build(), []);
  });
}

test('additions, renames and deletions rebuild and leave no stale emitted JavaScript', async (t) => {
  const { build, write, input, output } = fixture(t);
  await build();
  write('added.ts', 'added');
  assert.deepEqual(await build(), ['main']);
  assert.equal(readFileSync(output('added.js'), 'utf8'), 'added');
  renameSync(input('added.ts'), input('renamed.ts'));
  assert.deepEqual(await build(), ['main']);
  assert.throws(() => readFileSync(output('added.js')), { code: 'ENOENT' });
  assert.equal(readFileSync(output('renamed.js'), 'utf8'), 'added');
  rmSync(input('renamed.ts'));
  assert.deepEqual(await build(), ['main']);
  assert.throws(() => readFileSync(output('renamed.js')), { code: 'ENOENT' });
});

test('a changed Node version or a forced build bypasses the cache', async (t) => {
  const { build } = fixture(t);
  await build({ nodeVersion: 'first' });
  assert.deepEqual(await build({ nodeVersion: 'second' }), ['main']);
  assert.deepEqual(await build({ nodeVersion: 'second' }), []);
  assert.deepEqual(await build({ nodeVersion: 'second', force: true }), ['main']);
  assert.deepEqual(await build({ nodeVersion: 'second' }), []);
});

test('a missing or replaced output rebuilds the step', async (t) => {
  const { build, output } = fixture(t);
  await build();
  rmSync(output('index.js'));
  assert.deepEqual(await build(), ['main']);
  writeFileSync(output('index.js'), 'external build');
  assert.deepEqual(await build(), ['main']);
  assert.equal(readFileSync(output('index.js'), 'utf8'), 'index.ts');
});

test('only the changed upstream step and its dependent rebuild', async (t) => {
  const { build, step, input, write } = fixture(t);
  const upstream: BuildStep = {
    name: 'upstream', inputs: () => [input('index.ts')], outputs: () => [], run: async () => {},
  };
  const independent = { ...upstream, name: 'independent', inputs: () => [input('package.json')] };
  const downstream = { ...step, inputs: () => [input('theme.css')], dependencies: [upstream.name] };
  const steps = [upstream, independent, downstream];
  await build({ steps });
  write('index.ts', 'upstream changed');
  assert.deepEqual(await build({ steps }), ['upstream', 'main']);
  assert.deepEqual(await build({ steps }), []);
});

test('a failed forced build invalidates the prior success', async (t) => {
  const { build, step } = fixture(t);
  await build();
  const fail = { ...step, run: async () => { throw new Error('build failed'); } };
  await assert.rejects(build({ steps: [fail], force: true }), /build failed/u);
  assert.deepEqual(await build(), ['main']);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  test(`a step interrupted by ${signal} cannot publish success`, async (t) => {
    const { build, step } = fixture(t);
    const controller = new AbortController();
    const interrupt = { ...step, run: async () => {
      await step.run();
      controller.abort(new Error(signal));
    } };
    await assert.rejects(build({ steps: [interrupt], signal: controller.signal }), new RegExp(signal, 'u'));
    assert.deepEqual(await build(), ['main']);
  });
}

test('an edit during a build invalidates the result', async (t) => {
  const { build, step, write } = fixture(t);
  const edit = { ...step, run: async () => {
    await step.run();
    write('index.ts', 'edited while building');
  } };
  await assert.rejects(build({ steps: [edit] }), /Inputs changed/u);
  assert.deepEqual(await build(), ['main']);
});

test('an upstream edit during a dependent build prevents publishing both results', async (t) => {
  const { build, step, write, input } = fixture(t);
  const upstream: BuildStep = {
    name: 'upstream', inputs: () => [input('index.ts')], outputs: () => [], run: async () => {},
  };
  const downstream = { ...step, inputs: () => [input('theme.css')], dependencies: [upstream.name], run: async () => {
    await step.run();
    write('index.ts', 'edited during a dependent build');
  } };
  await assert.rejects(build({ steps: [upstream, downstream] }), /while building upstream/u);
  assert.deepEqual(await build({ steps: [upstream, step] }), ['upstream', 'main']);
});

test('independent steps run together within the limit and a failure waits for the others', async (t) => {
  const { build } = fixture(t);
  let active = 0;
  let peak = 0;
  const finished: string[] = [];
  const slow = (name: string, fail = false): BuildStep => ({
    name, inputs: () => [], outputs: () => [], run: async () => {
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, fail ? 1 : 30));
      active--;
      if (fail) throw new Error('build failed');
      finished.push(name);
    },
  });
  await build({ steps: [slow('a'), slow('b'), slow('c')], limit: 2 });
  assert.equal(peak, 2);
  finished.length = 0;
  await assert.rejects(build({ steps: [slow('d', true), slow('e'), slow('f')], limit: 2 }), /build failed/u);
  assert.deepEqual(finished, ['e']);
  assert.equal(active, 0);
});

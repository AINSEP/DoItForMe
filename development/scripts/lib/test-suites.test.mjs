import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

const root = resolve(import.meta.dirname, '../../..');
const runner = 'development/scripts/run-feature-tests.mjs';
const suites = [
  'features/chat/src/adapters/chat-approval-grants.test.ts',
  'features/chat/src/adapters/chat-choice.test.ts',
  'features/library-media/src/tools/files.test.ts',
  'features/extensions/src/adapters/external-mcp.test.ts',
  'features/learning/src/adapters/service.test.ts',
  'features/library-media/src/testing/ViewerPage.test.tsx',
  'packages/pdf/test/native.test.ts',
];

function put(directory, file, content) {
  const path = join(directory, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function fixtureSource(file, failingSuite) {
  const renderer = file.endsWith('.tsx')
    ? "import React from 'react';\nimport './fixture.css';\nassert.equal((<div />).type, 'div');"
    : '';
  return `import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { test } from 'node:test';
${renderer}
test(${JSON.stringify(file)}, () => {
  appendFileSync('executed.txt', ${JSON.stringify(file + '\n')});
  assert.ok(${file !== failingSuite}, 'intentional fixture failure');
});
`;
}

function runFixture(t, failingSuite) {
  // Keep this inside the checkout so the renderer resolves its real dependencies.
  const scratch = join(root, 'coverage');
  mkdirSync(scratch, { recursive: true });
  const directory = mkdtempSync(join(scratch, 'test-suites-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  put(directory, 'package.json', '{"type":"module"}');
  put(directory, 'development/coverage/tsconfig.json', '{"compilerOptions":{"jsx":"react-jsx"}}');
  put(directory, 'features/library-media/src/testing/fixture.css', '.fixture { color: red; }');
  for (const file of [runner, 'development/scripts/lib/test-suites.mjs', 'apps/desktop/scripts/register-test-renderer.mjs']) {
    mkdirSync(join(directory, dirname(file)), { recursive: true });
    copyFileSync(join(root, file), join(directory, file));
  }
  execFileSync('git', ['init', '--quiet', directory]);
  for (const file of suites) put(directory, file, fixtureSource(file, failingSuite));
  execFileSync('git', ['-C', directory, 'add', suites[0]]);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, [runner], { cwd: directory, encoding: 'utf8', env });
  return { ...result, executed: () => readFileSync(join(directory, 'executed.txt'), 'utf8').trim().split('\n') };
}

test('the default test command runs feature and package discovery instead of a second goals selection', () => {
  const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const steps = scripts.test.split(' && ');
  assert.equal(steps.filter(step => step === 'pnpm run test:features').length, 1);
  assert.equal(scripts['test:features'], `node ${runner}`);
  assert.ok(!steps.includes('pnpm run test:goals'));
});

test('discovery executes every T01 suite once, including the renderer suite', t => {
  const result = runFixture(t);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(result.executed().sort(), [...suites].sort());
});

for (const failingSuite of [suites[0], suites.at(-1)]) {
  test(`the parent exits nonzero when ${failingSuite} fails`, t => {
    const result = runFixture(t, failingSuite);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.ok(result.stdout.includes(failingSuite), result.stdout + result.stderr);
    assert.match(result.stdout, /intentional fixture failure/u);
    assert.deepEqual(result.executed().sort(), [...suites].sort());
  });
}

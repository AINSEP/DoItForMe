import { spawnSync } from 'node:child_process';
import { discoverTests, isNativeTest, rendererFlags, tsxConfig } from './lib/test-suites.mjs';

const tests = discoverTests().filter(file => file.startsWith('features/') || file.startsWith('packages/'));
const native = tests.filter(isNativeTest);
const renderer = tests.filter(file => !native.includes(file));

function run(paths, flags) {
  if (!paths.length) return;
  console.log('Running', paths.length === 1 ? paths[0] : paths.length + ' test files');
  const result = spawnSync(process.execPath, [
    ...flags, '--disable-warning=ExperimentalWarning', '--test', '--test-concurrency=2', ...paths,
  ], {
    stdio: 'inherit',
    env: { ...process.env, TSX_TSCONFIG_PATH: tsxConfig },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = 1;
}

run(native, []);
run(renderer, ['--conditions=@difm/source', ...rendererFlags]);

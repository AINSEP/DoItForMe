// Runs every discovered test except those the tool-coverage job runs against the built web host.
import { spawnSync } from 'node:child_process';
import { relative } from 'node:path';
import { discoverTests, isNativeTest, needsWebHost, rendererFlags, tsxConfig } from './lib/test-suites.mjs';

function run(cwd, paths, flags) {
  if (!paths.length) return;
  console.log('Running', paths.length === 1 ? paths[0] : paths.length + ' test files in ' + cwd);
  const result = spawnSync(process.execPath, [
    ...flags, '--disable-warning=ExperimentalWarning', '--test', ...paths.map(file => relative(cwd, file)),
  ], {
    cwd, stdio: 'inherit',
    env: { ...process.env, TSX_TSCONFIG_PATH: tsxConfig },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = 1;
}

const desktop = 'apps/desktop';
const tests = discoverTests().filter(file => !needsWebHost(file));
const root = tests.filter(file => !file.startsWith(desktop + '/'));
const native = root.filter(isNativeTest);

run('.', native, []);
// Several of these launch Chromium, so keep fewer files running at once.
run('.', root.filter(file => !native.includes(file)), ['--conditions=@difm/source', ...rendererFlags, '--test-concurrency=2']);
// Desktop tests rely on their working directory.
run(desktop, tests.filter(file => file.startsWith(desktop + '/')), rendererFlags);

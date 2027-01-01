import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { evaluateFloor, loadLcov } from '@jini-ai/devops/checks/coverage';
import { Report } from 'c8';
import { discoverTests, isNativeTest, needsWebHost, regressions, rendererFlags, testTimeoutFlag, tsxConfig } from '../scripts/lib/test-suites.mjs';

// Emit maps only for coverage. c8 can then credit workspace imports, native
// fixtures and the spawned web host before applying the existing dist filter.
for (const args of [
  ['-b', 'tsconfig.workspaces.json', '--force'],
  ['-p', 'packages/pdf'],
  ['-p', 'packages/scheduler'],
  ['-p', 'apps/desktop/tsconfig.web.json'],
]) {
  const build = spawnSync('tsrs', [...args, '--sourceMap'], { stdio: 'inherit' });
  if (build.error) throw build.error;
  if (build.status !== 0) throw new Error(`Coverage build failed for ${args[1]}`);
}

const tests = discoverTests();
const desktop = 'apps/desktop';
const tools = 'development/tool-coverage/';
const output = 'coverage';
mkdirSync(output, { recursive: true });
// Each run needs fresh counters, including subprocesses launched from other workspaces.
const tempDirectory = mkdtempSync(resolve(output, 'v8-'));

function measure(cwd, paths, flags) {
  if (!paths.length) return;
  console.log('Measuring', paths.length === 1 ? paths[0] : paths.length + ' files in ' + cwd);
  const result = spawnSync(process.execPath, [
    ...flags, '--disable-warning=ExperimentalWarning', testTimeoutFlag, '--test', '--test-concurrency=2',
    ...paths.map(file => relative(cwd, file)),
  ], {
    cwd, stdio: 'inherit',
    env: { ...process.env, NODE_V8_COVERAGE: tempDirectory, TSX_TSCONFIG_PATH: tsxConfig },
  });
  if (result.error) throw result.error;
  // Keep collecting evidence after a failed suite and propagate failure to CI.
  if (result.status !== 0) process.exitCode = 1;
}

// Desktop relies on its working directory. Browser fixtures share resources, so serialize them.
measure(desktop, tests.filter(file => file.startsWith(desktop + '/')), rendererFlags);
const root = tests.filter(file => !file.startsWith(desktop + '/'));
const shared = root.filter(file => !needsWebHost(file));
const native = shared.filter(isNativeTest);
measure('.', native, []);
const sourceFlags = ['--conditions=@difm/source', ...rendererFlags];
measure('.', shared.filter(file => !native.includes(file)), sourceFlags);
for (const file of root.filter(needsWebHost)) measure('.', [file], file.startsWith(tools) ? [] : sourceFlags);

await new Report({
  tempDirectory, reportsDirectory: output, reporter: ['lcovonly', 'json-summary', 'text-summary'],
  // Merge one process report at a time to avoid retaining every test process's counters.
  mergeAsync: true,
  // Include untouched sources in the denominator and apply exclusions after source-map remapping.
  all: true, extension: ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.mts', '.cjs', '.cts'],
  exclude: ['**/dist/**', '**/*.d.ts', '**/*.test.*', regressions],
  excludeAfterRemap: true, excludeNodeModules: true,
}).run();

// Istanbul uses absolute keys. Keep the uploaded summary portable.
const summary = output + '/coverage-summary.json';
const rows = Object.entries(JSON.parse(readFileSync(summary, 'utf8')));
writeFileSync(summary, JSON.stringify(Object.fromEntries(rows.map(([key, value]) =>
  [key === 'total' ? key : relative('.', key), value])), null, 2) + '\n');

// The floors are the level measured when the gate was added. Raise them as coverage grows.
const floors = JSON.parse(readFileSync('development/coverage/floors.json', 'utf8'));
const files = loadLcov({ lcovPath: output + '/lcov.info', repoRoot: resolve('.'), reader: { readText: ({ path }) => readFileSync(path, 'utf8') } });
const measured = evaluateFloor({ files, floors });
console.log(`Coverage over ${measured.count} files: line ${measured.line.toFixed(2)}% (floor ${floors.line}), ` +
  `branch ${measured.branch.toFixed(2)}% (floor ${floors.branch}), funcs ${measured.funcs.toFixed(2)}% (floor ${floors.funcs}).`);
for (const failure of measured.failures) console.error('Coverage below the floor: ' + failure);
if (measured.failures.length) process.exitCode = 1;

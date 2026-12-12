import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { matchesGlob, relative, resolve } from 'node:path';
import { Report } from 'c8';

const files = execFileSync('git', ['ls-files', '-coz', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 8_000_000 }).split('\0');
const regressions = 'development/evals/demo-cloud-run-2026-12-08/regressions/*.mts';
const tests = files.filter(file => /\.test\.[cm]?[jt]sx?$/u.test(file) || matchesGlob(file, regressions));
const desktop = 'apps/desktop';
const tools = 'development/tool-coverage/';
const output = 'coverage';
mkdirSync(output, { recursive: true });
// Each run needs fresh counters, including subprocesses launched from other workspaces.
const tempDirectory = mkdtempSync(resolve(output, 'v8-'));
const renderer = ['--import', 'tsx', '--import', resolve(desktop, 'scripts/register-test-renderer.mjs')];

function measure(cwd, paths, flags) {
  if (!paths.length) return;
  console.log('Measuring', paths.length === 1 ? paths[0] : paths.length + ' files in ' + cwd);
  const result = spawnSync(process.execPath, [
    ...flags, '--disable-warning=ExperimentalWarning', '--test', '--test-concurrency=2',
    ...paths.map(file => relative(cwd, file)),
  ], {
    cwd, stdio: 'inherit',
    env: { ...process.env, NODE_V8_COVERAGE: tempDirectory, TSX_TSCONFIG_PATH: resolve('development/coverage/tsconfig.json') },
  });
  if (result.error) throw result.error;
  // Keep collecting evidence after a failed suite and propagate failure to CI.
  if (result.status !== 0) process.exitCode = 1;
}

// Desktop relies on its working directory. Browser fixtures share resources, so serialize them.
measure(desktop, tests.filter(file => file.startsWith(desktop + '/')), renderer);
const root = tests.filter(file => !file.startsWith(desktop + '/') && !file.startsWith(tools));
// The workbook regression needs the native loader used by test:demo-regressions.
// Loading its dependencies through tsx too creates duplicate service registrations.
const native = root.filter(file => file.endsWith('/workbook-selection.mts') || file.startsWith('packages/pdf/'));
measure('.', native, []);
measure('.', root.filter(file => !native.includes(file)), ['--conditions=@difm/source', ...renderer]);
for (const file of tests.filter(file => file.startsWith(tools))) measure('.', [file], []);

await new Report({
  tempDirectory, reportsDirectory: output, reporter: ['lcovonly', 'json-summary', 'text-summary'],
  // Include untouched modules so a new workspace cannot disappear from the denominator.
  all: true, extension: ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.mts', '.cjs', '.cts'],
  exclude: ['**/dist/**', '**/*.d.ts', '**/*.test.*', regressions],
  excludeNodeModules: true,
}).run();

// Istanbul uses absolute keys. Keep the uploaded summary portable.
const summary = output + '/coverage-summary.json';
const rows = Object.entries(JSON.parse(readFileSync(summary, 'utf8')));
writeFileSync(summary, JSON.stringify(Object.fromEntries(rows.map(([key, value]) =>
  [key === 'total' ? key : relative('.', key), value])), null, 2) + '\n');

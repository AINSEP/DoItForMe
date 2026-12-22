import { execFileSync } from 'node:child_process';
import { basename, matchesGlob, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');
export const regressions = 'development/evals/demo-cloud-run-2026-12-08/regressions/*.mts';

export const rendererFlags = ['--import', 'tsx', '--import', resolve(root, 'apps/desktop/scripts/register-test-renderer.mjs')];
export const tsxConfig = resolve(root, 'development/coverage/tsconfig.json');

// CI runs whatever this returns, so a new test file needs no other registration.
export function discoverTests() {
  const files = execFileSync('git', ['ls-files', '-coz', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 8_000_000 }).split('\0');
  return files.filter(file => /[._-](test|spec)\.[cm]?[jt]sx?$/u.test(file) || matchesGlob(file, regressions));
}

// The workbook regression needs Node's native loader.
// Loading its dependencies through tsx too creates duplicate service registrations.
const workbookRegressions = ['workbook-selection.mts', 'calculator-sheet.mts'];
export function isNativeTest(file) {
  return workbookRegressions.includes(basename(file)) || file.startsWith('packages/pdf/');
}

// These start the built web host, so development/tool-coverage/run.mjs runs them after build:web.
// development/scripts/run-tests.mjs runs every other test.
export function needsWebHost(file) {
  return file.startsWith('development/tool-coverage/') || file === 'development/owed-perf/codex-resume.test.mjs';
}

import { execFileSync } from 'node:child_process';
import { matchesGlob, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');
export const regressions = 'development/evals/demo-cloud-run-2026-12-08/regressions/*.mts';

export const rendererFlags = ['--import', 'tsx', '--import', resolve(root, 'apps/desktop/scripts/register-test-renderer.mjs')];
export const tsxConfig = resolve(root, 'development/coverage/tsconfig.json');

export function discoverTests() {
  const files = execFileSync('git', ['ls-files', '-coz', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 8_000_000 }).split('\0');
  return files.filter(file => /\.test\.[cm]?[jt]sx?$/u.test(file) || matchesGlob(file, regressions));
}

// The workbook regression needs the native loader used by test:demo-regressions.
// Loading its dependencies through tsx too creates duplicate service registrations.
export function isNativeTest(file) {
  return file.endsWith('/workbook-selection.mts') || file.startsWith('packages/pdf/');
}

import { demoFixtureMetadata } from './lib/guard-demo-fixtures.mjs';
import { scanStorageSource } from './lib/guard-storage.mjs';
import { scanErrorSource } from './lib/guard-errors.mjs';
// An explicit Cloud guard smoke command. No desktop, network calls or test runner.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cycleFindings, scanBoundaries } from './lib/guard-boundaries.mjs';
import { scanLint } from './lib/guard-lint.mjs';
import { compareDebt, exactRenames } from './lib/guard-ratchet.mjs';
import { git } from './lib/guard-source.mjs';
import { scanWhy } from './lib/guard-why.mjs';

const root = mkdtempSync(path.join(os.tmpdir(), 'difm-guard-fixtures-'));
const put = (file, text) => {
  const absolute = path.join(root, file);
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, typeof text === 'string' ? text : JSON.stringify(text));
};

async function boundaries() {
  put('package.json', { name: 'fixture' });
  put('pnpm-workspace.yaml', 'packages:\n  - apps/*\n  - features/*\n');
  put('apps/desktop/package.json', { name: 'difm-desktop' });
  put('features/alpha/package.json', { name: '@difm/alpha', kind: 'feature', private: true,
    exports: { '.': { '@difm/source': './src/index.ts', types: './dist/index.d.ts', default: './dist/index.js' } } });
  put('features/alpha/tsconfig.json', { compilerOptions: { baseUrl: '.', paths: { '@shell/*': ['../../apps/desktop/src/main/*'] } } });
  const host = 'apps/desktop/src/main/private.ts';
  const binder = 'apps/desktop/src/main/composition/slices/alpha.ts';
  const composition = 'apps/desktop/src/main/composition/index.ts';
  const manifest = 'apps/desktop/src/main/composition/manifest.ts';
  const feature = 'features/alpha/src/index.ts';
  put(host, 'export type Host = string;\n');
  put(binder, 'export function bindAlpha() {}\n');
  put(manifest, "import { bindAlpha } from './slices/alpha.ts';\nexport const slices = [{ bind: bindAlpha }];\n");
  put(composition, "import { slices } from './manifest.ts';\nfor (const slice of slices) slice.bind();\n");
  put(feature, 'export type Alpha = string;\n');
  put('features/alpha/dist/index.d.ts', 'export type Alpha = string;\n');
  put('features/alpha/dist/index.js', 'export {};\n');
  const files = [host, binder, composition, manifest, feature];
  const clean = await scanBoundaries(root, files);
  assert.deepEqual(clean.findings, []);
  put(feature, "import type { Host } from '@shell/private';\nexport type Alpha = Host;\n");
  put(manifest, "import { bindAlpha } from './slices/alpha.ts';\nexport const slices = [];\n");
  const changed = await scanBoundaries(root, files);
  const result = compareDebt({ actual: changed.findings, proposed: [], trusted: clean.findings });
  assert.ok(result.regressions.some(({ rule, related }) => rule === 'boundary/feature-to-app' && related[0] === host));
  assert.ok(result.regressions.some(({ rule }) => rule === 'boundary/bind-completeness'));

  // A computed loader is admitted only at its modeled site and follows the shipped catalog.
  const upstream = 'apps/desktop/src/main/plugins/bundled-catalog.ts';
  put('plugins/agent/catalog.json', { absent: 'Missing upstream', local: { source: 'local' } });
  put(upstream, 'export const resolve = (id) => import.meta.resolve(`@jini-ai/agent-plugins/${id}`);');
  const bundled = (await scanBoundaries(root, [upstream])).findings;
  assert.ok(bundled.some(({ rule, key }) => rule === 'boundary/unresolved-import' && key === 'resolution:@jini-ai/agent-plugins/absent'));
  assert.ok(!bundled.some(({ rule, key }) => rule === 'boundary/unmodeled-loader' || key.endsWith('/local')));
  put(upstream, 'export const resolve = (id) => import.meta.resolve(`@jini-ai/agent-plugins/${id}/extra`);');
  assert.ok((await scanBoundaries(root, [upstream])).findings.some(({ rule }) => rule === 'boundary/unmodeled-loader'));
}

function branching(count) {
  return `export function branch(value: number) {\n${Array.from({ length: count }, (_, i) => `  if (value === ${i}) return ${i};\n`).join('')}  return -1;\n}\n`;
}

async function ratchet() {
  git(root, ['init', '--quiet']);
  const from = 'packages/kernel/src/old.ts';
  const to = 'packages/kernel/src/renamed.ts';
  put(from, branching(12));
  git(root, ['add', '--', from]);
  git(root, ['-c', 'user.name=Guard fixture', '-c', 'user.email=guard@example.invalid', 'commit', '--quiet', '--no-gpg-sign', '-m', 'fixture base']);
  const base = git(root, ['rev-parse', 'HEAD']).trim();
  const trusted = (await scanLint(root, [from])).findings;
  assert.ok(trusted.some(({ rule }) => rule === 'lint/sonarjs/cognitive-complexity'));
  renameSync(path.join(root, from), path.join(root, to));
  git(root, ['add', '-A', '--', from, to]);
  const renames = exactRenames(root, base);
  assert.equal(renames.get(from), to);
  const actual = (await scanLint(root, [to])).findings;
  assert.deepEqual(compareDebt({ actual, proposed: actual, trusted, renames }).regressions, []);
  assert.ok(compareDebt({ actual, proposed: actual, trusted }).regressions.length > 0);
  put(to, branching(14));
  const worsened = (await scanLint(root, [to])).findings;
  const result = compareDebt({ actual: worsened, proposed: worsened, trusted, renames: exactRenames(root, base) });
  assert.ok(result.regressions.length > 0 && result.raised.length > 0);
  const unchangedPath = worsened.map((row) => ({ ...row, file: from }));
  assert.ok(compareDebt({ actual: unchangedPath, proposed: unchangedPath, trusted }).regressions.length > 0);
}

async function lintScopes() {
  const css = 'packages/kernel/src/theme-test.css';
  const tsx = 'apps/desktop/src/features/alpha/renderer/View.tsx';
  put(css, 'a { color: #abcdef; font-family: Arial; }\n');
  put(tsx, "export function View() { fetch('/effect'); return <div />; }\n");
  put('apps/desktop/tsconfig.renderer.json', { compilerOptions: { jsx: 'preserve' }, include: ['src/**/*.tsx'] });
  const { findings, hard } = await scanLint(root, [css, tsx]);
  assert.deepEqual(hard, []);
  assert.equal(findings.filter(({ file, rule }) => file === css && rule === 'lint/difm/theme-values').length, 2);
  assert.ok(findings.some(({ file, rule }) => file === tsx && rule === 'lint/difm/renderer-effects'));
}

function rationale() {
  const repo = path.join(root, 'rationale');
  const file = 'packages/kernel/src/reason.ts';
  const note = '// Preserve café accents from the original workspace label.\n';
  const commit = () => {
    git(repo, ['add', '-A']);
    git(repo, ['-c', 'user.name=Guard fixture', '-c', 'user.email=guard@example.invalid', 'commit', '--quiet', '--no-gpg-sign', '-m', 'rationale fixture']);
  };
  put(`rationale/${file}`, note + 'export const original = true;\n');
  git(repo, ['init', '--quiet']);
  commit();
  const base = git(repo, ['rev-parse', 'HEAD']).trim();
  put(`rationale/${file}`, 'export const original = true;\n');
  commit();
  assert.deepEqual(scanWhy(repo, base).map(({ rule, file }) => ({ rule, file })), [{ rule: 'why/lost-rationale', file }]);
  put('rationale/packages/kernel/src/new-home.ts', note + 'export const moved = true;\n');
  commit();
  assert.deepEqual(scanWhy(repo, base), []);
}

function errorCopy() {
  const file = 'packages/kernel/src/retry.ts';
  const scan = (text) => scanErrorSource(file, text).map(({ rule }) => rule).sort();
  const good = 'try { work(); } catch (error) { return reporter.describe({ error }); }';
  assert.deepEqual(scan(good), []);
  assert.deepEqual(scan('try { work(); } catch { return null; }'), ['errors/catch-uses-error']);
  assert.deepEqual(scan('work().catch((error) => reporter.describe({ error }));'), []);
  assert.deepEqual(scan('work().catch((error) => ({ error: "Something went wrong" }));'), [
    'errors/catch-reporter-copy', 'errors/catch-uses-error', 'errors/specific-copy',
  ]);
  assert.deepEqual(scan('try { work(); } catch (error) { throw new Error("Retry the export."); }'), [
    'errors/catch-reporter-copy', 'errors/catch-uses-error',
  ]);
  assert.deepEqual(scan('try { work(); } catch (error) { setError(error.message); }'), ['errors/catch-reporter-copy']);
  const old = scanErrorSource(file, 'try { work(); } catch { return null; }');
  const fixed = scanErrorSource(file, good);
  assert.equal(compareDebt({ actual: fixed, proposed: old, trusted: old }).stale.length, 1);
  assert.equal(compareDebt({ actual: old, proposed: old, trusted: fixed }).raised.length, 1);
}

try {
  await boundaries();
  const typeCycle = cycleFindings([{ from: 'a.ts', to: 'b.ts', kind: 'module' }, { from: 'b.ts', to: 'a.ts', kind: 'type' }]);
  assert.equal(typeCycle.filter(({ rule }) => rule === 'boundary/type-cycle').length, 2);
  assert.ok(typeCycle.every(({ rule }) => rule !== 'boundary/runtime-cycle'));
  await ratchet();
  await lintScopes();
  rationale();
  errorCopy();
  storage();
  await demoFixtureMetadata();
  console.log('Guard fixture diagnostics confirmed. Edge, bind, exact rename, moved and increased debt, CSS, feature TSX, rationale, and error handling.');
} finally {
  rmSync(root, { recursive: true, force: true });
}

function storage() {
  const file = 'packages/example/src/sqlite.ts';
  const trusted = scanStorageSource(file, `db.exec('CREATE TABLE legacy (id INTEGER)');`);
  const actual = scanStorageSource(file, `
    db.exec('CREATE TABLE legacy (id INTEGER)');
    db.exec('ALTER TABLE added ADD COLUMN name TEXT');
    db.exec('begin deferred; UPDATE legacy SET id = 1; commit');
    db.exec('SAVEPOINT inner');
    db.exec('ROLLBACK TO inner; RELEASE inner');
  `);
  const result = compareDebt({ actual, proposed: actual, trusted });
  assert.deepEqual(result.regressions.map(({ key }) => key).sort(), ['BEGIN', 'COMMIT', 'RELEASE', 'ROLLBACK', 'SAVEPOINT', 'added']);
  assert.equal(compareDebt({ actual: [], proposed: trusted, trusted }).stale.length, 1);
  assert.equal(compareDebt({ actual: trusted, proposed: trusted, trusted: [] }).raised.length, 1);
  const managed = scanStorageSource(file, `
    import { migrate } from '@jini-ai/db/migrate';
    await migrate({ kernel, ledgerTable, steps: [{ up: () => db.exec('CREATE TABLE ledgered (id INTEGER)') }] });
    db.exec('CREATE TABLE legacy (id INTEGER)');
    db.exec('CREATE TRIGGER update_legacy AFTER INSERT ON legacy BEGIN UPDATE legacy SET id = 1; END');
  `);
  assert.deepEqual(managed.map(({ key }) => key), ['legacy']);
  console.log('Storage negative fixtures confirmed unledgered DDL, raw transactions, stale debt, and raised debt.');
}

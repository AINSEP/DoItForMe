import { appPrepareCalls, pluginAppImports, toolAdapterImports } from './lib/guard-structure.mjs';
import { demoFixtureMetadata } from './lib/guard-demo-fixtures.mjs';
import { scanStorageSource } from './lib/guard-storage.mjs';
import { scanErrorSource } from './lib/guard-errors.mjs';
// An explicit Cloud guard smoke command. No desktop, network calls or test runner.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cycleFindings, scanBoundaries } from './lib/guard-boundaries.mjs';
import { scanLint } from './lib/guard-lint.mjs';
import { scanLocale } from './lib/guard-locale.mjs';
import { compareDebt, exactRenames } from './lib/guard-ratchet.mjs';
import { git, sourceFiles } from './lib/guard-source.mjs';
import { rewordingsFile, scanWhy } from './lib/guard-why.mjs';

const root = mkdtempSync(path.join(os.tmpdir(), 'difm-guard-fixtures-'));
const fixtureWriter = (workspace) => (file, text) => {
  const absolute = path.join(workspace, file);
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, typeof text === 'string' ? text : JSON.stringify(text));
};
const put = fixtureWriter(root);
const rendererProject = 'apps/desktop/tsconfig.renderer.json';
const rendererConfig = { compilerOptions: { jsx: 'preserve' }, include: ['src/**/*.tsx'] };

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
  put(rendererProject, rendererConfig);
  const { findings, hard } = await scanLint(root, [css, tsx]);
  assert.deepEqual(hard, []);
  assert.equal(findings.filter(({ file, rule }) => file === css && rule === 'lint/difm/theme-values').length, 2);
  assert.ok(findings.some(({ file, rule }) => file === tsx && rule === 'lint/difm/renderer-effects'));
}

const uiRule = /^lint\/difm\/(?:icon-button-name|dialog-close|visible-mime|theme-values)$/u;

async function rendererUi() {
  // In CI, typescript-eslint caches a Program per tsconfig path. This project
  // must be complete before linting, not added to the one lintScopes parsed.
  const workspace = path.join(root, 'renderer-ui');
  const put = fixtureWriter(workspace);
  const tsx = 'packages/kernel/src/ui-fixture.tsx';
  const css = 'plugins/agent/sample/src/react/ui-fixture.css';
  const plugin = 'plugins/agent/sample/src/react/ui-fixture.tsx';
  const frozen = ['apps/desktop/src/renderer/views/CanvasEditor.tsx'];
  const themes = ['apps/desktop/src/renderer/styles/themes.css', 'apps/desktop/src/renderer/styles/difm-theme.css'];
  const files = [tsx, css, plugin, ...frozen, ...themes];
  const clean = `
    export const Good = () => <>
      <button title={t('Save')}><Glyph name="save-line" /></button>
      <IconButton icon="save-line" label={t('Save')} />
      <button aria-labelledby="save-label"><svg /></button>
      <button><Glyph />{t('Save')}</button>
      <dialog><DialogX onClose={close} /></dialog>
      <dialog><button aria-label={t('Close')} onClick={close}><svg /></button></dialog>
      <dialog><Header closeControl={<IconButton icon="close-line" label={t('Close')} onClick={close} />} /></dialog>
      <dialog><form method="dialog"><button aria-label={t('Close')}>×</button></form></dialog>
      <WorkspaceDialog onClose={close} />
      <p>{file.mime && t(fileTypeLabel(file.mime) ?? 'File')}</p>
      <p>{file.mime === 'text/plain' ? t('Text document') : t('File')}</p>
      <input type="file" accept="application/pdf,text/plain" />
      <div style={{ color: 'var(--accent)', background: 'rgb(var(--channels) / .5)' }} />
    </>;
  `;
  const bad = `
    export const Bad = () => <>
      <button><svg /></button>
      <IconButton icon="save-line" label="Save" />
      <span role="button" aria-labelledby={undefined}><SaveIcon /></span>
      <div role="dialog" onKeyDown={close}><p>{t('Details')}</p></div>
      <dialog><div hidden><DialogX onClose={close} /></div></dialog>
      <dialog><div style={{ display: 'none' }}><DialogX onClose={close} /></div></dialog>
      <dialog><dialog><DialogX onClose={close} /></dialog></dialog>
      <dialog><button onClick={close}>{t('Cancel')}</button></dialog>
      <dialog><form method="dialog"><button type="reset" aria-label={t('Close')}>×</button></form></dialog>
      <dialog><DialogX onClose={undefined} /></dialog>
      <dialog>{loaded && <DialogX onClose={close} />}</dialog>
      <WorkspaceDialog close={close} />
      <p>application/vnd.openxmlformats-officedocument.wordprocessingml.document</p>
      <p title="text/plain">{file['mimeType']}</p>
      <p>{t('Type: {value}', { value: file.mime })}</p>
      <div style={{ color: '#abcd', background: 'rgba(1, 2, 3, .5)', borderColor: 'hsl(30deg 20% 50% / .5)' }} />
    </>;
  `;
  const badCss = 'a { color: #abcdef; background: hsla(10, 25%, 30%, .5); border-color: var(--border, rgb(1 2 3 / .5)); }';
  put(tsx, clean);
  put(css, 'a { color: var(--accent); background: url(#abc); content: "hsl(20 50% 50%)"; }');
  put(plugin, 'export const SafePlugin = () => <button><Glyph />{t("Save")}</button>;');
  for (const file of frozen) put(file, `${bad}\nexport const Effect = () => fetch('/effect');\n`);
  for (const file of themes) put(file, badCss);
  put(rendererProject, rendererConfig);
  const scan = async () => {
    const { findings, hard } = await scanLint(workspace, files);
    assert.deepEqual(hard, []);
    for (const file of frozen) {
      assert.ok(findings.some((row) => row.file === file && row.rule === 'lint/difm/renderer-effects'), file);
    }
    return findings.filter(({ rule }) => uiRule.test(rule));
  };
  assert.deepEqual(await scan(), []);

  put(tsx, bad);
  put(css, badCss);
  put(plugin, 'export const UnlabeledPlugin = () => <button><Glyph /></button>;');
  const actual = await scan();
  const counts = (file) => Object.fromEntries(['icon-button-name', 'dialog-close', 'visible-mime', 'theme-values']
    .map((rule) => [rule, actual.filter((row) => row.file === file && row.rule === `lint/difm/${rule}`).length]));
  assert.deepEqual(counts(tsx), { 'icon-button-name': 3, 'dialog-close': 9, 'visible-mime': 4, 'theme-values': 3 });
  assert.deepEqual(counts(css), { 'icon-button-name': 0, 'dialog-close': 0, 'visible-mime': 0, 'theme-values': 3 });
  assert.deepEqual(counts(plugin), { 'icon-button-name': 1, 'dialog-close': 0, 'visible-mime': 0, 'theme-values': 0 });
  assert.ok(actual.every(({ file }) => [tsx, css, plugin].includes(file)));

  const rejected = compareDebt({ actual, proposed: actual, trusted: [] });
  assert.deepEqual(rejected.regressions, rejected.raised);
  assert.equal(rejected.regressions.length, actual.length);
  assert.equal(compareDebt({ actual: [], proposed: actual, trusted: actual }).stale.length, actual.length);
  assert.deepEqual(compareDebt({ actual: [], proposed: [], trusted: actual }).stale, []);
  console.log('Renderer UI fixtures confirmed names, visible dialog X controls, friendly MIME labels, theme colors, exclusions and shrink-only debt.');
  console.log('Frozen canvas fixtures still report renderer-effect violations in CanvasEditor.tsx and BoardCanvas.tsx.');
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
  const body = Array.from({ length: 12 }, (_, i) => `export const value${i} = ${i};\n`).join('');
  const gone = 'packages/kernel/src/retired.ts';
  put(`rationale/${gone}`, '// Retired feature: explains code that is deleted along with it.\n' + body);
  commit();
  const beforeDelete = git(repo, ['rev-parse', 'HEAD']).trim();
  rmSync(path.join(repo, gone));
  commit();
  assert.deepEqual(scanWhy(repo, beforeDelete), []);
  const kept = 'packages/kernel/src/kept.ts';
  put(`rationale/${kept}`, '// Renamed files keep their reasons with them.\n' + body.replaceAll('value', 'kept'));
  commit();
  const beforeRename = git(repo, ['rev-parse', 'HEAD']).trim();
  rmSync(path.join(repo, kept));
  put('rationale/packages/kernel/src/kept-renamed.ts', body.replaceAll('value', 'kept'));
  commit();
  assert.deepEqual(scanWhy(repo, beforeRename).map(({ rule, file }) => ({ rule, file })), [{ rule: 'why/lost-rationale', file: kept }]);
}

function rationaleRewordings() {
  const repo = path.join(root, 'rewordings');
  const write = fixtureWriter(repo);
  const file = 'packages/kernel/src/reason.ts';
  const other = 'packages/kernel/src/elsewhere.ts';
  const from = 'preserve café accents from the original workspace label.';
  const to = 'retain diacritics when displaying the original workspace label.';
  const entry = { file, from, to };
  const body = 'export const original = true;\n';
  const commit = () => {
    git(repo, ['add', '-A']);
    git(repo, ['-c', 'user.name=Guard fixture', '-c', 'user.email=guard@example.invalid', 'commit', '--quiet', '--no-gpg-sign', '-m', 'rewording fixture']);
    return git(repo, ['rev-parse', 'HEAD']).trim();
  };
  const rules = (base, files) => scanWhy(repo, base, files).map(({ rule }) => rule);
  write(file, `// ${from}\n${body}`);
  git(repo, ['init', '--quiet']);
  const base = commit();

  write(file, `// ${to}\n${body}`);
  commit();
  assert.deepEqual(rules(base), ['why/lost-rationale']);

  write(rewordingsFile, [entry]);
  assert.deepEqual(rules(base, [file]), []);
  assert.deepEqual(rules(base), ['why/lost-rationale']);
  const reviewed = commit();
  assert.deepEqual(rules(base), []);
  assert.deepEqual(rules(reviewed), []);

  write(file, body);
  write(rewordingsFile, []);
  commit();
  assert.deepEqual(rules(base), ['why/lost-rationale']);

  write(other, `// ${to}\n${body}`);
  write(rewordingsFile, [entry]);
  commit();
  assert.deepEqual(rules(base), ['why/stale-rewording', 'why/lost-rationale']);
  assert.deepEqual(rules(reviewed), ['why/stale-rewording']);

  write(file, `// ${to}\n${body}`);
  write(rewordingsFile, [{ ...entry, from: 'unrelated text absent from the base.' }]);
  commit();
  assert.deepEqual(rules(base), ['why/stale-rewording', 'why/lost-rationale']);
  assert.deepEqual(rules(reviewed, []), ['why/stale-rewording']);
  console.log('Rationale rewording fixtures confirmed review, deletion, committed and working checks, and stale entries.');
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
  assert.deepEqual(scan('try { work(); } catch (error) { setError(String(error)); }'), ['errors/catch-reporter-copy']);
  assert.deepEqual(scan("try { work(); } catch (error) { report(error); setError(foo('Raw words')); }"), ['errors/catch-reporter-copy']);
  assert.deepEqual(scan('import { operationError as copy } from "@difm/contracts"; try { work(); } catch (problem) { setError(copy({ error: problem, fallback: "Retry the export." })); }'), []);
  assert.deepEqual(scan('try { work(); } catch (error) { setError(describeFailure(error)); }'), ['errors/catch-reporter-copy']);
  assert.deepEqual(scan('function catalogFailure(error) { return error.message; } try { work(); } catch (error) { setError(catalogFailure(error)); }'), ['errors/catch-reporter-copy']);
  assert.deepEqual(scan('import { operationError } from "./lookalike"; try { work(); } catch (error) { setError(operationError(error)); }'), ['errors/catch-reporter-copy']);
  assert.deepEqual(scan('import { operationError } from "@difm/contracts"; function run(operationError) { try { work(); } catch (error) { setError(operationError(error)); } }'), ['errors/catch-reporter-copy']);
  const old = scanErrorSource(file, 'try { work(); } catch { return null; }');
  const fixed = scanErrorSource(file, good);
  assert.equal(compareDebt({ actual: fixed, proposed: old, trusted: old }).stale.length, 1);
  assert.equal(compareDebt({ actual: old, proposed: old, trusted: fixed }).raised.length, 1);
}

function localeDates() {
  const screen = 'features/alpha/src/react/When.tsx';
  const shell = 'apps/desktop/src/renderer/when.ts';
  put(screen, 'export const When = ({ at, locale }) => <time>{at.toLocaleString(locale)} {at.toLocaleDateString("es", {})}</time>;\n');
  put(shell, 'export const when = (at, locale) => at.toLocaleTimeString(locale);\n');
  assert.deepEqual(scanLocale(root, [screen, shell]), []);
  put(screen, 'export const When = ({ at }) => <time>{at.toLocaleString()} {at.toLocaleDateString(undefined, { month: "short" })}</time>;\n');
  put(shell, 'export const when = (at) => at["toLocaleTimeString"]([]);\n');
  assert.equal(scanLocale(root, [screen, shell]).length, 3);
}

function appSql() {
  const actual = appPrepareCalls('apps/desktop/src/main/example.ts', 'db.prepare("SELECT 1"); db["prepare"]("SELECT 2");');
  const trusted = appPrepareCalls('apps/desktop/src/main/example.ts', 'db.prepare("SELECT 1");');
  assert.equal(compareDebt({ actual, proposed: trusted, trusted }).regressions.length, 1);
  assert.deepEqual(appPrepareCalls('apps/desktop/src/main/migrations/example.ts', 'db.prepare("SELECT 1");'), []);
  assert.deepEqual(appPrepareCalls('apps/desktop/src/main/example.test.ts', 'db.prepare("SELECT 1");'), []);
}

function toolsBoundary() {
  const file = 'features/sample/src/tools/input.ts';
  const source = 'import type { A } from "../adapters/a"; import { type B } from "../adapters/b"; import { type C, D } from "../adapters/c";';
  const rows = toolAdapterImports(file, source);
  assert.deepEqual(rows.map(({ key }) => key), ['../adapters/c']);
  assert.equal(compareDebt({ actual: rows, proposed: [], trusted: [] }).regressions.length, 1);
}

function pluginBoundary() {
  const file = 'plugins/sample.ts';
  const target = '../apps/desktop/src/renderer/page.ts';
  put(file, 'import { page } from "' + target + '";');
  assert.ok(sourceFiles(root).includes(file));
  const trusted = pluginAppImports(file, 'import type { Page } from "' + target + '";');
  const actual = pluginAppImports(file, 'import { page } from "' + target + '";');
  assert.equal(trusted.length, 1);
  assert.equal(compareDebt({ actual, proposed: trusted, trusted }).regressions.length, 1);
  assert.deepEqual(pluginAppImports(file, 'import { contract } from "@difm/contracts";'), []);
}

function savedChartsQueue() {
  const workspace = path.join(root, 'charts');
  const write = fixtureWriter(workspace);
  const queued = 'development/jini-queued.json';
  const charts = 'features/admin/src/adapters/saved-charts.ts';
  write(queued, { modules: [], signals: [] });
  write(charts, 'export const empty = [];\n');
  git(workspace, ['init', '-q']);
  git(workspace, ['add', '.']);
  git(workspace, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Initial files']);
  write(queued, { modules: [{ path: charts, jini: 'queued Jini move' }], signals: [] });
  write(charts, 'export const empty = [];\nexport const more = [];\n');
  const script = path.resolve(import.meta.dirname, '../../scripts/check-jini-first-diff.mjs');
  const result = spawnSync(process.execPath, [script], {
    cwd: workspace, encoding: 'utf8', env: { ...process.env, JINI_FIRST_BASE: 'HEAD' },
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /saved-charts\.ts grew by 1 line/u);
}

function privatePdfFixtures() {
  const directory = 'packages/pdf/fixtures/real/';
  const sample = directory + 'regression.pdf';
  const repo = new URL('../../', import.meta.url);
  const ignored = spawnSync('git', ['check-ignore', '-v', '--no-index', '--', sample], { cwd: repo, encoding: 'utf8' });
  assert.equal(ignored.status, 0, ignored.stderr);
  assert.equal(ignored.stdout.split('\t')[0]?.split(':').at(-1), '/' + directory);
  const tracked = spawnSync('git', ['ls-files', '--', directory], { cwd: repo, encoding: 'utf8' });
  assert.equal(tracked.status, 0, tracked.stderr);
  assert.ok(!tracked.stdout, 'Private PDF fixtures must never be tracked');
}

async function typeCycles() {
  const typeCycle = cycleFindings([{ from: 'a.ts', to: 'b.ts', kind: 'module' }, { from: 'b.ts', to: 'a.ts', kind: 'type' }]);
  assert.equal(typeCycle.filter(({ rule }) => rule === 'boundary/type-cycle').length, 2);
  assert.ok(typeCycle.every(({ rule }) => rule !== 'boundary/runtime-cycle'));
}

try {
  const fixtures = [boundaries, typeCycles, ratchet, lintScopes, rendererUi, rationale, rationaleRewordings, errorCopy,
    appSql, localeDates, toolsBoundary, pluginBoundary, savedChartsQueue, storage, demoFixtureMetadata, privatePdfFixtures];
  // Every fixture runs, even after one fails.
  for (const fixture of fixtures) {
    try {
      await fixture();
    } catch (error) {
      console.error(`Guard fixture ${fixture.name} failed:`, error);
      process.exitCode = 1;
    }
  }
  if (!process.exitCode) console.log('Guard fixture diagnostics confirmed. Edge, bind, exact rename, moved and increased debt, CSS, feature TSX, rationale, and error handling.');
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
  const split = scanStorageSource(file, `
    import { migrate } from '@jini-ai/db/migrate';
    function early() { return [{ up: () => db.exec('CREATE TABLE first (id INTEGER)') }]; }
    function later() { return [{ up: () => db.exec('CREATE TABLE second (id INTEGER)') }]; }
    function stray() { db.exec('CREATE TABLE stray (id INTEGER)'); return []; }
    await migrate({ kernel, ledgerTable, steps: [...early(), ...later(), { up: stray }] });
  `);
  assert.deepEqual(split.map(({ key }) => key), ['stray']);
  console.log('Storage negative fixtures confirmed unledgered DDL, raw transactions, stale debt, and raised debt.');
}

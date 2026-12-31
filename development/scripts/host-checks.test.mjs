import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { parseHostProfile } from '@jini-ai/devops/host-checks';
import { checkErrorRatchet } from './lib/guard-error-ratchet.mjs';
import { scanErrorSource } from './lib/guard-errors.mjs';
import { adoptionSource, baselineFile, resolvedBase, snapshot, trustedSnapshot, workingSnapshot } from './lib/guard-ratchet.mjs';
import { scanWhy } from './lib/guard-why.mjs';
import { git } from './lib/guard-source.mjs';
import { checkStorageRatchet, scanStorageSource } from './lib/guard-storage.mjs';

const profile = {
  version: 1,
  roots: ['.', 'features/sample'],
  include: ['src/**/*.ts', 'scripts/*.mjs'],
  exclude: [],
  corpusExclude: ['fixtures/**'],
  complexity: { debt: 'config/complexity.json', cyclomatic: 10, cognitive: 10 },
  whyComments: { debt: 'config/rationale.json', additionalRoots: ['packages/sample'] },
};

test('host-check profiles accept literal roots, source globs and separate debt policies', () => {
  assert.deepEqual(parseHostProfile(JSON.stringify(profile)), profile);
  const { complexity: _complexity, ...onlyRationale } = profile;
  assert.deepEqual(parseHostProfile(JSON.stringify(onlyRationale)), onlyRationale);
});

test('host-check profiles refuse ambiguous or out-of-repository configuration', () => {
  const { complexity: _complexity, whyComments: _whyComments, ...noChecks } = profile;
  const cases = [
    [JSON.stringify(noChecks), /No checks configured/u],
    [JSON.stringify({ ...profile, roots: ['../sample'] }), /POSIX-relative/u],
    [JSON.stringify({ ...profile, roots: ['features/*'] }), /literal path/u],
    [JSON.stringify({ ...profile, include: ['src/**case.ts'] }), /Invalid globstar/u],
    [JSON.stringify({ ...profile, complexity: { ...profile.complexity, debt: '/baseline.json' } }), /POSIX-relative/u],
    [JSON.stringify({ ...profile, complexity: { ...profile.complexity, cognitive: 0 } }), /positive safe integer/u],
    [JSON.stringify({ ...profile, whyComments: { ...profile.whyComments, enabled: false } }), /Unknown profile key/u],
    [JSON.stringify(profile).replace('"version":1', '"version":1,"version":1'), /Duplicate JSON key/u],
  ];
  for (const [text, reason] of cases) assert.throws(() => parseHostProfile(text), reason);
});

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'host-guard-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, ['init', '--quiet']);
  const write = (file, text) => {
    const target = path.join(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, typeof text === 'string' ? text : JSON.stringify(text));
  };
  const read = (file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
  const commit = () => {
    git(root, ['add', '--all']);
    git(root, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '--no-gpg-sign', '-m', 'fixture']);
    return git(root, ['rev-parse', 'HEAD']).trim();
  };
  return { root, write, read, commit };
}

test('working debt edits cannot replace the baseline at the trusted integration commit', (t) => {
  const { root, write, commit } = fixture(t);
  const row = { rule: 'example', file: 'scripts/sample.mjs', key: 'sample', related: [], value: 1 };
  const accepted = snapshot([row], { [row.file]: 12 });
  assert.deepEqual(accepted, { version: 1, source: adoptionSource, findings: [row], sizes: { [row.file]: 12 } });
  write(baselineFile, accepted);
  const base = commit();

  const raised = { ...accepted, findings: [{ ...row, value: 2 }] };
  write(baselineFile, raised);
  assert.deepEqual(trustedSnapshot(root, resolvedBase(root, base)), accepted);
  assert.deepEqual(workingSnapshot(root), raised);

  write(baselineFile, { ...raised, findings: [{ ...row, value: 0 }] });
  assert.throws(() => workingSnapshot(root), /Invalid finding/u);
  write(baselineFile, { ...raised, source: 'unexpected base' });
  assert.throws(() => workingSnapshot(root), /invalid working guard baseline/u);
  const unrelated = commit();
  git(root, ['checkout', '--quiet', '--detach', base]);
  assert.throws(() => resolvedBase(root, unrelated), /not an ancestor/u);
});

test('storage guard can shrink committed debt and refuses to capture a new raw transaction', (t) => {
  const { root, write, read, commit } = fixture(t);
  const file = 'packages/sample/src/schema.ts';
  const ledger = 'development/quality/storage-baseline.json';
  const original = "db.exec('CREATE TABLE previous (value TEXT)');";
  write(file, original);
  const findings = snapshot(scanStorageSource(file, original), {}).findings;
  assert.deepEqual(findings.map(({ key }) => key), ['previous']);
  write(ledger, { source: 'd5c0ea32', findings });
  const base = commit();

  write(file, [
    'import { migrate as applySteps } from "@jini-ai/db/migrate";',
    'function steps() { return [{ up: () => db.exec("CREATE TABLE current (value TEXT)") }]; }',
    'applySteps({ steps: [...steps()] });',
  ].join('\n'));
  assert.deepEqual(checkStorageRatchet({ root, base, files: [file], prepare: true }), []);
  assert.deepEqual(read(ledger).findings, []);

  write(file, "db.exec('BEGIN; COMMIT');");
  const refused = checkStorageRatchet({ root, base, files: [file], prepare: true,
    save: () => assert.fail('A new transaction must never be written to the allowance.') });
  assert.equal(refused.filter((issue) => issue.includes('storage/raw-transaction regressions')).length, 2);
  assert.deepEqual(read(ledger).findings, []);
});

test('error debt preparation removes fixed findings and refuses a new unreviewed error message', (t) => {
  const { root, write, read, commit } = fixture(t);
  const file = 'packages/sample/src/export.ts';
  const ledger = 'development/quality/error-baseline.json';
  const original = 'try { exportFile(); } catch { return null; }';
  const findings = snapshot(scanErrorSource(file, original), {}).findings;
  assert.deepEqual(findings.map(({ rule }) => rule), ['errors/catch-uses-error']);
  write(file, original);
  write(ledger, { source: 'ae8f2edbe914b3012d7d821ec150999f2c5735a4', copyTraversal: true, findings });
  const base = commit();

  write(file, [
    'import { operationError as explain } from "@difm/contracts";',
    'try { exportFile(); } catch (error) {',
    '  throw new Error(explain({ error, fallback: "Choose an accessible export folder." }));',
    '}',
  ].join('\n'));
  assert.deepEqual(checkErrorRatchet({ root, base, files: [file], prepare: true }), []);
  assert.deepEqual(read(ledger).findings, []);

  write(file, 'try { exportFile(); } catch ({ message }) { report({ detail: message }); }');
  const refused = checkErrorRatchet({ root, base, files: [file], prepare: true,
    save: () => assert.fail('Unreviewed error copy must never become baseline debt.') });
  assert.equal(refused.filter((issue) => issue.includes('errors/catch-reporter-copy regressions')).length, 1);
  assert.deepEqual(read(ledger).findings, []);
});

test('committed rationale follows a rename even when the worktree restores the comment', (t) => {
  const { root, write, commit } = fixture(t);
  const why = '// Keep updates ordered because an older reply can finish after the latest request.\n';
  const body = 'export const version = 1;\n'.repeat(10);
  write('scripts/old.mjs', why + body);
  const base = commit();
  git(root, ['mv', 'scripts/old.mjs', 'scripts/current.mjs']);
  write('scripts/current.mjs', body);
  commit();
  write('scripts/current.mjs', why + body);
  assert.deepEqual(scanWhy(root, base).map(({ file, rule }) => [file, rule]), [['scripts/old.mjs', 'why/lost-rationale']]);
  assert.deepEqual(scanWhy(root, base, ['scripts/current.mjs']), []);
});

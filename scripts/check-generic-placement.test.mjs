import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check-generic-placement.mjs', import.meta.url));

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'generic-placement-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'development'));
  mkdirSync(join(root, 'packages/existing'), { recursive: true });
  mkdirSync(join(root, 'plugins/agent/existing/nested'), { recursive: true });
  writeFileSync(join(root, 'plugins/agent/existing/rpc.mjs'), '');
  const paths = ['packages/existing', 'plugins/agent/existing', 'plugins/agent/existing/rpc.mjs'];
  const allowlist = paths.map((path) => ({
    path,
    reason: 'pre-12-19, queued for Jini (see audit)',
    jiniGap: 'development/inbox.md#' + path.replace(/[/.]/gu, '-'),
    expires: '2099-01-01',
  }));
  writeFileSync(join(root, 'development/app-local-allowlist.json'), JSON.stringify(allowlist));
  writeFileSync(join(root, 'development/inbox.md'), allowlist.map(({ path, reason, jiniGap }) =>
    '## ' + jiniGap.split('#')[1] + '\n\n' + reason + ' for `' + path + '`.').join('\n'));
  return root;
}

function runGuard(root) {
  const result = spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

test('allows the existing folders and RPC file', (t) => {
  const result = runGuard(fixture(t));
  assert.equal(result.status, 0, result.stderr);
});

test('rejects new top-level folders in both guarded roots', (t) => {
  const root = fixture(t);
  mkdirSync(join(root, 'packages/new-package'));
  mkdirSync(join(root, 'plugins/agent/new-plugin'));

  const result = runGuard(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unallowlisted path: packages\/new-package/);
  assert.match(result.stderr, /Unallowlisted path: plugins\/agent\/new-plugin/);
});

test('rejects unallowlisted RPC files inside an allowlisted plugin', (t) => {
  const root = fixture(t);
  writeFileSync(join(root, 'plugins/agent/existing/rpc.mts'), '');
  writeFileSync(join(root, 'plugins/agent/existing/nested/rpc.mjs'), '');

  const result = runGuard(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unallowlisted path: plugins\/agent\/existing\/rpc\.mts/);
  assert.match(result.stderr, /Unallowlisted path: plugins\/agent\/existing\/nested\/rpc\.mjs/);
});

test('rejects allowlist entries for removed folders and RPC files', (t) => {
  const root = fixture(t);
  rmSync(join(root, 'packages/existing'), { recursive: true });
  rmSync(join(root, 'plugins/agent/existing/rpc.mjs'));

  const result = runGuard(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Stale allowlist entry: packages\/existing/);
  assert.match(result.stderr, /Stale allowlist entry: plugins\/agent\/existing\/rpc\.mjs/);
});


test('ignores a symlinked dependency directory and its installed RPC file', (t) => {
  const root = fixture(t);
  const dependency = join(root, 'plugins/agent/existing/node_modules/@jini-ai/example');
  mkdirSync(dependency, { recursive: true });
  writeFileSync(join(dependency, 'rpc.mjs'), '');
  symlinkSync(dependency, join(root, 'plugins/agent/existing/nested/dependency'), 'junction');

  const result = runGuard(root);
  assert.equal(result.status, 0, result.stderr);
});

test('placement exceptions need a matching integration gap and current review date', (t) => {
  const root = fixture(t);
  const file = join(root, 'development/app-local-allowlist.json');
  const entries = JSON.parse(readFileSync(file, 'utf8'));
  entries[0].jiniGap = entries[1].jiniGap;
  entries[1].expires = '2000-01-01';
  entries[2].expires = '2099-02-30';
  writeFileSync(file, JSON.stringify(entries));
  const result = runGuard(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Missing named Jini gap for packages\/existing/);
  assert.equal(result.stderr.match(/expired Jini review date/g)?.length, 2);
});

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./check-jini-first-diff.mjs', import.meta.url));
const queued = {
  modules: [{ path: 'features/chat/src/react/audio', jini: '@jini-ai/voice/react usePushToTalk' }],
  signals: [{ what: 'vendor connector API', pattern: 'api\\.notion\\.com', jini: 'an optional @jini-ai/agent-plugins connector' }],
};

function write(root, path, text) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

function git(root, ...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' });
}

function commit(root, message) {
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-q', '-m', message);
}

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'jini-first-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, 'init', '-q');
  write(root, 'development/jini-queued.json', JSON.stringify(queued));
  write(root, 'development/app-local-allowlist.json', JSON.stringify([{ path: 'plugins/agent/existing', reason: 'baseline', jiniGap: '' }]));
  write(root, 'features/chat/src/react/audio/use-push-to-talk.ts', 'export const a = 1;\n');
  commit(root, 'base');
  return { root, base: git(root, 'rev-parse', 'HEAD').trim() };
}

function runGuard({ root, base }, env = {}) {
  const result = spawnSync(process.execPath, [script], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, JINI_FIRST_BASE: base, DIFM_GUARD_BASE: '', GITHUB_BASE_REF: '', GITHUB_EVENT_NAME: 'pull_request', APP_LOCAL_APPROVED: '', ...env },
  });
  assert.ifError(result.error);
  return result;
}

const lines = (count) => Array.from({ length: count }, (_, index) => `export const line${index} = ${index};`).join('\n');

test('passes an ordinary change', (t) => {
  const repo = fixture(t);
  write(repo.root, 'features/tasks/src/core/titles.ts', 'export const title = (text) => text.trim();\n');
  commit(repo.root, 'ordinary change');
  const result = runGuard(repo);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /check-jini-first-diff: ok/);
});

test('rejects a vendor connector API added outside Jini', (t) => {
  const repo = fixture(t);
  write(repo.root, 'features/notes/src/notion.ts', "export const endpoint = 'https://api.notion.com/v1';\n");
  commit(repo.root, 'notion');
  const result = runGuard(repo);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /features\/notes\/src\/notion\.ts: .*vendor connector API/);
});

test('rejects growth in a module queued for Jini', (t) => {
  const repo = fixture(t);
  write(repo.root, 'features/chat/src/react/audio/use-push-to-talk.ts', `${lines(12)}\n`);
  commit(repo.root, 'grow audio');
  const result = runGuard(repo);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /features\/chat\/src\/react\/audio grew by 11 lines, but it is queued for Jini: @jini-ai\/voice\/react usePushToTalk/);
});

test('accepts queued-module growth only with a trailer naming a Jini entry or a JINI GAP', (t) => {
  const repo = fixture(t);
  write(repo.root, 'features/chat/src/react/audio/use-push-to-talk.ts', `${lines(12)}\n`);
  commit(repo.root, 'grow audio\n\nJini-check: looked at it');
  assert.equal(runGuard(repo).status, 1, 'a trailer without an entry point or gap must not count');
  write(repo.root, 'features/chat/src/react/audio/other.ts', 'export const b = 2;\n');
  commit(repo.root, 'note gap\n\nJini-check: JINI GAP: expose a Space-hold composer hook');
  const result = runGuard(repo);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Jini-check trailer present/);
});

test('rejects a new allowlist entry without the owner label, even with a trailer', (t) => {
  const repo = fixture(t);
  write(repo.root, 'development/app-local-allowlist.json', JSON.stringify([
    { path: 'plugins/agent/existing', reason: 'baseline', jiniGap: '' },
    { path: 'plugins/agent/notion', reason: 'self-approved', jiniGap: 'JINI GAP: notion' },
  ]));
  commit(repo.root, 'allowlist notion\n\nJini-check: JINI GAP: notion connector');
  const rejected = runGuard(repo);
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /New app-local exceptions need the owner's OK .*plugins\/agent\/notion/);
  assert.equal(runGuard(repo, { APP_LOCAL_APPROVED: 'true' }).status, 0);
});

test('ignores a trailer naming a Jini entry that the diff never uses', (t) => {
  const repo = fixture(t);
  write(repo.root, 'features/chat/src/react/audio/use-push-to-talk.ts', `${lines(12)}\n`);
  commit(repo.root, 'grow audio\n\nJini-check: @jini-ai/voice/react usePushToTalk');
  assert.equal(runGuard(repo).status, 1, 'naming an entry without importing it must not count');
  write(repo.root, 'features/chat/src/react/audio/mic.tsx', "import { usePushToTalk } from '@jini-ai/voice/react';\n");
  commit(repo.root, 'use the Jini hook\n\nJini-check: @jini-ai/voice/react usePushToTalk');
  const result = runGuard(repo);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Jini-check trailer present/);
});

test('uses the base copy of the queued list, so deleting it does not switch the guard off', (t) => {
  const repo = fixture(t);
  rmSync(join(repo.root, 'development/jini-queued.json'));
  write(repo.root, 'features/notes/src/notion.ts', "export const endpoint = 'https://api.notion.com/v1';\n");
  commit(repo.root, 'notion without the queued list');
  const result = runGuard(repo);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /vendor connector API/);
});

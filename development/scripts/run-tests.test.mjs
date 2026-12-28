import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { discoverTests, needsWebHost } from './lib/test-suites.mjs';

const root = resolve(import.meta.dirname, '../..');
const whatsapp = 'apps/desktop/src/main/composition/bridges/channel-whatsapp.test.ts';

// Loaded ahead of the runner: each batch is written down and reports `status` without running.
const recorder = `
import childProcess from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
childProcess.spawnSync = (command, args, { cwd }) => {
  appendFileSync(process.env.RUN_TESTS_LOG, JSON.stringify({ cwd, files: args.slice(args.indexOf('--test') + 1) }) + '\\n');
  return { status: Number(process.env.RUN_TESTS_STATUS) };
};
syncBuiltinESMExports();`;

function batches(t, status) {
  const directory = mkdtempSync(join(tmpdir(), 'difm-run-tests-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const log = join(directory, 'batches.jsonl');
  const run = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(recorder),
    'development/scripts/run-tests.mjs'], { cwd: root, encoding: 'utf8',
    env: { ...process.env, RUN_TESTS_LOG: log, RUN_TESTS_STATUS: String(status) } });
  const files = readFileSync(log, 'utf8').trim().split('\n').map((line) => {
    const { cwd, files } = JSON.parse(line);
    return files.map((file) => relative(root, resolve(root, cwd, file)));
  });
  return { files, status: run.status };
}

test('the WhatsApp fixture runs alone after every other batch, and no test is dropped or repeated', (t) => {
  const { files, status } = batches(t, 0);
  assert.equal(status, 0);
  assert.deepEqual(files.at(-1), [whatsapp]);
  assert.deepEqual(files.flat().sort(), discoverTests().filter((file) => !needsWebHost(file)).sort());
});

test('a failing batch does not stop the WhatsApp fixture, and the run fails', (t) => {
  const { files, status } = batches(t, 1);
  assert.equal(status, 1);
  assert.deepEqual(files.at(-1), [whatsapp]);
});

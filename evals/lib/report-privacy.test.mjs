import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeReport } from './report.mjs';
import { PRIVATE, privateAttempt, privateOptions, privateRunDir } from './report-privacy.fixture.mjs';

test('no private value reaches the committed report or its JSON twin', async (t) => {
  const repo = await mkdtemp(join(tmpdir(), 'eval-privacy-'));
  t.after(() => rm(repo, { recursive: true }));
  const skipped = { id: 'later', engine: 'test', status: 'skipped', skip: `needs ${PRIVATE.email}`, checks: [], seconds: 0,
    batch: null, batchPosition: null, reset: { status: 'skipped' } };
  // The same argument forms run.mjs hands over, joined as main joined them when not an array.
  const { file } = await writeReport({ repo, startedAt: '2026-01-01', tier: 'case', options: privateOptions.join(' '),
    attempts: [privateAttempt(), skipped], runDir: privateRunDir });
  const md = await readFile(file, 'utf8');
  const json = await readFile(file.replace(/\.md$/u, '.json'), 'utf8');
  for (const text of [md, json]) {
    for (const [name, value] of Object.entries(PRIVATE)) assert.ok(!text.includes(value), `${name} survived`);
    assert.doesNotMatch(text, /janeroe|555-0132|My Evals/u);
  }
  const saved = JSON.parse(json);
  assert.equal(saved.options, '--suite demo --summary --data-root --ainsep-repo');
  const [attempt] = saved.attempts;
  assert.deepEqual(attempt.approvals, [{ kind: 'approved', via: 'button', matched: true }]);
  assert.deepEqual([attempt.status, attempt.session, attempt.batch, attempt.reset.status, attempt.trace],
    ['fail', 1, 1, 'failed', 'traces/task-test-1/trace.md']);
  assert.deepEqual(saved.rows.map(({ status, approvals }) => [status, approvals]), [['fail', 1], ['skipped', 0]]);
  assert.match(md, /\| task \| test \| 1 \| fail \| 1 \| 1 \| 1 \| failed \|/u);
});

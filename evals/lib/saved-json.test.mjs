import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import { saveAttempts, saveBrowserRecords, saveResult } from './reduced-attempt.mjs';
import { redactText, safeDiagnostic } from './redact.mjs';
import { PRIVATE, privateAttempt, privateRecords } from './report-privacy.fixture.mjs';

test('no private value reaches attempts.json, result.json or browser-records.json', async (t) => {
  const dir = await mkdtemp(join(os.tmpdir(), 'eval-saved-'));
  t.after(() => rm(dir, { recursive: true }));
  const files = ['attempts.json', 'result.json', 'browser-records.json'].map((name) => join(dir, name));
  await saveAttempts(files[0], [privateAttempt()]);
  await saveResult(files[1], privateAttempt());
  await saveBrowserRecords(files[2], privateRecords);
  for (const file of files) {
    const text = await readFile(file, 'utf8');
    for (const [name, value] of Object.entries(PRIVATE)) assert.ok(!text.includes(value), `${name} survived in ${file}`);
    assert.doesNotMatch(text, /janeroe|555-0132/u);
  }
  assert.deepEqual(JSON.parse(await readFile(files[2], 'utf8')),
    [{ kind: 'submit', route: '/form', result: 'saved', fieldCount: 1, queryCount: 1 }]);
});

test('console text loses secrets and this home folder, and free text is redacted before it is cut', () => {
  const line = redactText(`${os.homedir()}/run ${PRIVATE.email}`);
  assert.equal(line, '~/run [REDACTED:email]');
  assert.equal(safeDiagnostic('route #/tasks / file /Users/janeroe/a.txt'), 'route #/tasks / file [REDACTED:path]');
  assert.doesNotMatch(safeDiagnostic(`${'x '.repeat(30)}${PRIVATE.email}`, 70), /jane/u);
});

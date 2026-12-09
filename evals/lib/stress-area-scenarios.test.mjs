import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { createFakeCalendar, editFakeCalendar, setFakeCalendarFault } from '../fixtures/fake-calendar.mjs';
import { buildFile } from './fixture-files.mjs';
import { fill, loadScenarios, selectRuns } from './scenarios.mjs';

const dir = path.resolve(import.meta.dirname, '../scenarios');
const seeds = JSON.parse(await readFile(new URL('../fixtures/seeds.json', import.meta.url), 'utf8'));
const all = await loadScenarios({ dir });
const stress = all.filter(({ file }) => file.startsWith('stress-area-'));

test('depth scenarios load in the stress tier with concrete app outcomes', () => {
  const outcome = new Set(['calendarEvent', 'calendarSlot', 'deck', 'endsOn', 'fileBytes', 'fixtureEvent', 'library',
    'memory', 'note', 'office', 'schedule', 'setting', 'sql', 'task', 'trash', 'unchanged', 'url']);
  const areas = new Map();
  for (const c of stress) {
    assert.equal(c.tier, 'stress', c.id);
    assert.ok(c.title && !c.skip && fill(c, new Date('2026-12-08T12:00:00Z')).turns.some(({ say }) => say), c.id);
    assert.ok(c.checks.some(({ type }) => outcome.has(type)), c.id);
    assert.ok(!c.seed || Object.hasOwn(seeds, c.seed), c.id);
    areas.set(c.file, (areas.get(c.file) ?? 0) + 1);
  }
  assert.equal(areas.size, 11);
  for (const [file, count] of areas) assert.ok(count >= 8, file);
  const runs = [undefined, 'ainsep'].flatMap((suite) => selectRuns({ cases: stress, suite, stress: true, repeat: 1 }));
  assert.deepEqual(new Set(runs.map(({ c }) => c.id)), new Set(stress.map(({ id }) => id)));
});

test('malformed busy interactions and non-fixture faults are rejected before launch', async (t) => {
  const { writeFile } = await import('node:fs/promises');
  const scratch = await mkdtemp(path.join(os.tmpdir(), 'stress-schema-'));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const check = async (extra, message) => {
    await writeFile(path.join(scratch, 'bad.json'), JSON.stringify({ cases: [{
      id: 'bad-case', turns: [{ say: 'test' }], checks: [], ...extra,
    }] }));
    await assert.rejects(loadScenarios({ dir: scratch }), message);
  };
  await check({ turns: [{ say: 'test', whileBusy: 'send' }] }, /nextPrompt/);
  await check({ calendarFault: 'slow-once' }, /require the fake calendar/);
});

test('image-only PDF fixture is byte-stable and contains a raster on each page', async () => {
  const spec = { name: 'Scan sample.pdf', imagePages: 2 };
  const a = buildFile({ spec });
  assert.deepEqual(a, buildFile({ spec }));
  const bytes = Buffer.from(a.b64, 'base64');
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 2);
  assert.equal((bytes.toString('ascii').match(/ BI \/W 8 \/H 8 /g) ?? []).length, 2);
  assert.doesNotMatch(bytes.toString('ascii'), /\bBT\b/);
});

test('calendar faults are isolated, one-shot and abortable', async (t) => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'stress-calendar-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  editFakeCalendar(dataDir, { id: 'resilient', title: 'Resilient kiln', start: '2026-12-09T09:00:00Z', end: '2026-12-09T10:00:00Z' });
  const calendar = createFakeCalendar(dataDir);
  const args = { timeMin: '2026-12-09T08:00:00Z', timeMax: '2026-12-09T11:00:00Z' };
  setFakeCalendarFault(dataDir, 'fail-once');
  await assert.rejects(calendar.call('list', args, new AbortController().signal), /synthetic calendar read failure/i);
  assert.match(JSON.stringify(await calendar.call('list', args, new AbortController().signal)), /Resilient kiln/);
  setFakeCalendarFault(dataDir, 'slow-once');
  const controller = new AbortController();
  const delayed = calendar.call('list', args, controller.signal);
  controller.abort();
  await assert.rejects(delayed, { name: 'AbortError' });
  assert.match(JSON.stringify(await calendar.call('list', args, new AbortController().signal)), /Resilient kiln/);
  const journal = await readFile(path.join(dataDir, 'eval-events.jsonl'), 'utf8');
  assert.deepEqual(journal.trim().split('\n').map((line) => JSON.parse(line).event), ['calendar-failed', 'calendar-delayed']);
});

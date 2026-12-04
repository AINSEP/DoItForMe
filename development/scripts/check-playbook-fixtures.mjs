import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { cooperative, people } from '../../apps/desktop/scripts/demo/content.ts';
import { readFakeCalendar } from '../../evals/fixtures/fake-calendar.mjs';
import { query } from '../../evals/lib/db.mjs';
import { removeTempProfile } from '../../evals/lib/temp-profile.mjs';

const repo = path.join(import.meta.dirname, '../..');
const guide = path.join(repo, 'plugins/agent/difm-playbook');
const scratch = await mkdtemp(path.join(os.tmpdir(), 'difm-playbook-gate-'));
const dataDir = path.join(scratch, 'demo');

function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

async function fixtureNames() {
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/seed-demo.mjs', '--user-data', dataDir], { cwd: repo });
  const names = [];
  for (const sql of [
    'SELECT name FROM library_items',
    'SELECT title AS name FROM office_items UNION ALL SELECT title FROM tasks UNION ALL SELECT title FROM trash_items',
    "SELECT json_extract(draft,'$.title') AS name FROM office_slide_decks UNION ALL SELECT json_extract(draft,'$.spec.title') FROM editable_views",
    "SELECT name FROM file_folders UNION ALL SELECT title FROM design_boards UNION ALL SELECT title FROM design_screens",
    "SELECT json_extract(input,'$.name') AS name FROM scheduler_schedules UNION ALL SELECT json_extract(spec,'$.chart.title') FROM saved_visualizations",
    'SELECT title AS name FROM action_items',
  ]) names.push(...query({ dataDir, sql }).map(({ name }) => name));
  const phone = query({ dataDir, db: 'chats', sql: 'SELECT title, channel FROM phone_runs' }).flatMap(({ title, channel }) => [title, channel]);
  const calendar = readFakeCalendar(dataDir).events.flatMap(({ summary, location }) => [summary, location]);
  // Proper names from the fictional workspace catch shortened references to a longer fixture title.
  return new Set([...names, ...phone, ...calendar, cooperative, 'Lantern Kelp', 'Moonpool', 'KELP-4827', ...people]
    .filter(Boolean).map(normalize).filter((name) => name.length > 3));
}

try {
  const names = await fixtureNames();
  const files = await readdir(guide, { recursive: true, withFileTypes: true });
  const violations = [];
  for (const file of files.filter((item) => item.isFile())) {
    const source = path.join(file.parentPath, file.name);
    const relative = path.relative(guide, source);
    const candidate = ' ' + normalize(relative + ' ' + await readFile(source, 'utf8')) + ' ';
    for (const name of names) if (candidate.includes(' ' + name + ' ')) violations.push(`${relative}: ${name}`);
  }
  if (violations.length) throw new Error('Demo fixtures found in the playbook / Datos de demostración en la guía:\n' + violations.join('\n'));
  console.log(`Playbook fixture check passed (${names.size} fixture names). / La guía no contiene nombres de demostración.`);
} finally {
  await removeTempProfile(scratch);
}

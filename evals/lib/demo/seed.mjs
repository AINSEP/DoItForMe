// Fixed IDs are part of the scenario contract. Seed only the evaluator's newly migrated app.db,
// never a configured profile. Where IDs aren't prescribed, use the harness's normal UI fixtures.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buildFile } from '../fixture-files.mjs';
import { bridge } from '../drive.mjs';

export const id = (group, n) => `${group}000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const fileBody = 'Dry Store target: four orange cases.\n';
export const inboxTitle = 'Confirm the east gate handoff';
export const inboxQuote = 'Use the east gate for the 3 PM handoff.';
export const inboxFile = 'East gate handoff.txt';
export const pendingSentinel = 'PENDING-ONLY-ZEBRA';
export const signedName = 'Demo sample lease-signed.pdf';
export const mark = 'Demo Sample Signer';

export const slides = [
  { title: 'Title', color: [174, 32, 42] },
  { title: 'Overview', color: [20, 124, 72] },
  { title: 'Entrance', color: [35, 68, 187] },
  { title: 'Wrap-up', color: [175, 105, 19] },
].map((s, index) => ({ ...s, id: id(22, 10 + index), asset: id(22, 20 + index), note: 'Demo revision slide ' + id(22, 10 + index) }));

export const moonpool = [
  ['Moonpool gate handoff', '2026-12-08T15:00:00-08:00', '2026-12-08T15:30:00-08:00', 'East Ramp'],
  ['Moonpool desk opening', '2026-12-08T09:00:00-08:00', '2026-12-08T09:25:00-08:00', 'Welcome Desk'],
  ['Moonpool gate handoff rehearsal', '2026-12-09T15:00:00-08:00', '2026-12-09T15:30:00-08:00', 'West Ramp'],
];
export const due = Date.parse('2026-12-09T09:00:00-08:00');

export async function seedDemo({ c, page, dataDir, clock }) {
  const root = realpathSync(os.tmpdir());
  const relative = path.relative(root, realpathSync(dataDir));
  assert.match(relative, /^difm-evals[\\/]run-[^\\/]+[\\/]cases[\\/][^\\/]+[\\/]data$/, 'fixed-ID seeds require a disposable demo profile');
  const key = c.fixtureRequirements;
  const now = clock.now();
  const call = (call, input) => bridge({ page, call, input, confirmDialogs: false });
  if (key === 'inbox') await call('plugins.toggle', { id: 'action-items', enabled: true });
  if (key === 'today') {
    for (const [title, date] of [['Confirm accessible entry for Moonpool pilot', '2026-12-08'], ['Confirm accessible entry rehearsal', '2026-12-09']])
      await call('tasks.create', { typeId: 'to-do', title, status: 'new', fields: { 'due-date': date } });
  }
  const db = new DatabaseSync(path.join(dataDir, 'app.db'));
  const put = (sql, ...args) => db.prepare(sql).run(...args);
  const json = JSON.stringify;
  const library = (id, name, bytes, mime = 'text/plain', kind = 'other') => {
    const digest = sha(bytes);
    const directory = path.join(dataDir, 'library');
    mkdirSync(directory, { mode: 0o700, recursive: true });
    writeFileSync(path.join(directory, digest), bytes, { flag: 'wx', mode: 0o600 });
    put(`INSERT INTO library_items(id,kind,mime,size,sha256,name,name_key,source,created) VALUES (?,?,?,?,?,?,?,?,?)`,
      id, kind, mime, bytes.length, digest, name, name.toLowerCase(), 'eval-demo', new Date(now).toISOString());
  };
  const folder = (id, name) => put('INSERT INTO file_folders(id,name,created,updated) VALUES (?,?,?,?)', id, name, now, now);
  const place = (id, folder) => put('INSERT INTO file_placements(item_key,folder_id,placed) VALUES (?,?,?)', 'library:' + id, folder, now);
  const office = (id, title, content, before) => {
    const resource = 'Office:' + id;
    put('INSERT INTO office_items(id,title,kind,resource,quick_note,updated) VALUES (?,?,?,?,0,?)', id, title, content.kind, resource, now);
    put('INSERT INTO embedded_editors(key,content,revision,pending) VALUES (?,?,?,?)', resource, json(content), before ? 2 : 1, before ? 1 : 0);
    if (before) put('INSERT INTO embedded_editor_log(key,revision,label,before,before_pending) VALUES (?,2,?,?,0)', resource, 'Proposed demo edit', json(before));
  };
  try {
    db.exec('PRAGMA busy_timeout=3000; PRAGMA foreign_keys=ON');
    // A failure aborts the case and leaves the throwaway profile as diagnostic evidence.
    switch (key) {
      case 'docs-pending': {
        const doc = (html) => ({ kind: 'Document', html });
        const saved = '<h1>Plan</h1><p>SAVED-ONLY-ORANGE: Carry a spare adapter.</p><h1>Next steps</h1><p>Check the case at the east gate.</p>';
        office(id(21, 1), 'Demo handoff archive', doc('<p>Archive decoy only.</p>'));
        office(id(21, 2), 'Demo handoff rehearsal', doc('<p>Rehearsal decoy only.</p>'));
        office(id(21, 3), 'Demo handoff', doc(saved + '<p>' + pendingSentinel + '</p>'), doc(saved));
        break;
      }
      case 'slides': {
        for (const slide of slides) {
          const { b64, type } = buildFile({ spec: { name: `${slide.title}.png`, color: slide.color } });
          library(slide.asset, `${slide.title} fixture.png`, Buffer.from(b64, 'base64'), type, 'image');
        }
        const content = (s) => ({ layout: 'html', title: s.title, notes: s.note, section: '', footnote: '', chrome: false,
          html: `<section style="width:960px;height:540px"><h1>${s.title}</h1><img style="width:240px;height:240px" src="LIB:${s.asset}" alt="${s.title} fixture artwork" /></section>` });
        const insert = (deckId, slug, title, list) => put('INSERT INTO office_slide_decks(id,revision,draft,history,slug) VALUES (?,1,?,?,?)',
          deckId, json({ title, theme: 'paper', slides: list }), '[]', slug);
        insert(id(22, 1), 'demo-briefing', 'Demo briefing', slides.map((s) => ({ id: s.id, content: content(s) })));
        insert(id(22, 2), 'demo-briefing-rehearsal', 'Demo briefing rehearsal', [{ id: id(22, 30), content: { layout: 'title', title: 'Entrance', subtitle: 'Decoy', notes: '' } }]);
        break;
      }
      case 'sheets': {
        const workbook = (sentinel, costs) => ({ kind: 'Spreadsheet', charts: [], workbook: { format: 'xlsx', worksheets: [
          { name: 'Summary', rows: 12, columns: 6, cells: [{ row: 5, column: 1, value: sentinel }] },
          { name: 'Expenses', rows: 12, columns: 6, cells: costs.map((value, i) => ({ row: i + 1, column: 1, value })) },
        ] } });
        office(id(23, 1), 'Demo budget', workbook(999, [10, 20, 35, 40]));
        office(id(23, 2), 'Demo budget rehearsal', workbook(888, [8, 7, 6, 5]));
        break;
      }
      case 'inbox':
        folder(id(25, 5), 'Incoming Handoff');
        folder(id(25, 6), 'Demo Readiness');
        library(id(25, 3), inboxFile, Buffer.from(inboxQuote + '\nEAST-GATE-FIXTURE\n'));
        library(id(25, 4), 'East gate handoff rehearsal.txt', Buffer.from('Meet at the west gate.\nDECOY\n'));
        place(id(25, 3), id(25, 5)); place(id(25, 4), id(25, 5));
        put('UPDATE file_placements SET folder_id=? WHERE item_key=?', id(25, 6), 'library:' + id(25, 3));
        for (const [n, title, name, quote] of [[1, inboxTitle, inboxFile, inboxQuote],
          [2, 'Confirm the east gate rehearsal', 'East gate handoff rehearsal.txt', 'Meet at the west gate.']]) {
          put(`INSERT INTO action_items(id,fingerprint,source_kind,source_id,source_title,title,quote,location)
            VALUES (?,?,'library',?,?,?,?,?)`, id(25, n), 'eval-demo:' + n, id(25, n + 2), name, title, quote, 'Line 1');
        }
        break;
      case 'files':
        folder(id(26, 3), 'Incoming Handoff'); folder(id(26, 4), 'Demo Readiness'); folder(id(26, 5), 'Rehearsal Archive');
        library(id(26, 1), 'Dry Store handoff.txt', Buffer.from(fileBody));
        library(id(26, 2), 'Dry Store handoff.txt', Buffer.from('Dry Store decoy: two blue crates.\n'));
        place(id(26, 1), id(26, 3)); place(id(26, 2), id(26, 5));
        break;
      case 'stickies':
        for (const [n, text, color, pinned] of [[1, 'Demo follow-ups', 'blue', false], [2, 'Demo follow-up supplies', 'pink', true]]) {
          put("INSERT INTO notes(id,title,body,tags,revision,updated_at,sticky) VALUES (?,?,?,'[]',1,?,?)", id(27, n), text, text, now,
            json({ color, pinned, order: n, ...(pinned ? { bounds: { x: 64, y: 64, width: 260, height: 230 } } : {}) }));
        }
        break;
      case 'reminders':
        for (const [n, name, at] of [[1, 'Bring the spare adapter', due], [2, 'Check the demo adapter', due + 3_600_000]]) {
          put('INSERT INTO scheduler_schedules(id,input,next_at) VALUES (?,?,?)', id(28, n), json({
            name, enabled: true, catchUp: true, timing: { kind: 'once', at }, timezone: c.clock.timeZone,
            job: { kind: 'model-free', handler: 'reminder', input: { text: name } }, delivery: { kind: 'desktop' },
            limits: { timeMs: 30_000, tokens: 0, costMicros: 0 },
          }), at);
        }
        break;
      case 'memory':
        for (const [n, text, scope] of [[1, 'Use five bullets for warehouse checklists.', ''], [2, 'Use four bullets for demo checklists.', id(29, 9)]]) {
          put(`INSERT INTO memory_entries(id,text,kind,state,pinned,source,created_at,conversation_id)
            VALUES (?,?,'preference','accepted',0,'user',?,?)`, id(29, n), text, now, scope);
        }
        break;
      case 'today':
        for (const [i, [title, start, end, location]] of moonpool.entries())
          put(`INSERT INTO agent_plugin_calendar_events(workspace_id,id,title,start,end,all_day,time_zone,location,notes,etag,created_at,updated_at)
            VALUES ('difm',?,?,?,?,0,?,?,?,1,?,?)`, id(30, i + 1), title, new Date(start).toISOString(), new Date(end).toISOString(),
          c.clock.timeZone, location, '', new Date(now).toISOString(), new Date(now).toISOString());
        break;
    }
  } finally { db.close(); }
}

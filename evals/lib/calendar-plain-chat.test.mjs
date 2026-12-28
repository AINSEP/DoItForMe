import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { calendarStore } from '../../plugins/agent/difm-calendar/src/adapters/store.mts';
import { registerCalendar } from '../../plugins/agent/difm-calendar/src/tools/index.mts';
import scenario from '../scenarios/calendar-plain-chat.json' with { type: 'json' };
import { runChecks } from './checks.mjs';
import { fill } from './scenarios.mjs';

function commandsFor(db) {
  const commands = new Map();
  registerCalendar({ registry: { register: (cmd) => commands.set(cmd.id, cmd) }, command: (cmd) => cmd,
    store: calendarStore(db, { refuse: (code) => new Error(code), report: assert.fail }), carried: { refused: [], olderVersionChanged: false },
    changed() {}, refuse: (code) => new Error(code) });
  return commands;
}

function createSchema(db) {
  db.exec(`CREATE TABLE difm_calendar_visibility(source TEXT PRIMARY KEY, visible INTEGER NOT NULL) STRICT;
    CREATE TABLE command_operations(id, command, actor, risk, state, at)`);
}

test('Calendar persists individual source overrides and clears only a hidden selection', () => {
  const db = new DatabaseSync(':memory:');
  try {
    createSchema(db);
    const commands = commandsFor(db);
    const apply = (name, input = {}) => {
      const cmd = commands.get('calendar.' + name);
      return cmd.apply(cmd.input.parse(input), {});
    };
    assert.deepEqual(apply('context').visibility, { task: true, event: true, schedule: false });
    apply('select', { id: 'event:dentist' });
    apply('visibility', { source: 'task', visible: false });
    assert.equal(apply('context').selected, 'event:dentist');
    apply('visibility', { source: 'event', visible: false });
    assert.equal(apply('context').selected, null);
    apply('visibility', { source: 'event', visible: true });
    apply('visibility', { source: 'schedule', visible: true });
    apply('tab', { tab: 'events' });
    const expected = { task: false, event: true, schedule: true };
    assert.deepEqual(apply('context').visibility, expected);
    assert.deepEqual(commandsFor(db).get('calendar.context').apply({}).visibility, expected);
  } finally {
    db.close();
  }
});

test('tomorrow at 3pm survives a spring clock change and a Calendar reopen', async (t) => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/New_York';
  t.after(() => { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; });
  const dataDir = mkdtempSync(join(tmpdir(), 'calendar-'));
  t.after(() => rmSync(dataDir, { recursive: true }));
  const c = fill(scenario.cases[0], new Date('2026-03-07T23:30:00-05:00'));
  assert.deepEqual(c.turns[1], { reload: true });
  const file = join(dataDir, 'app.db');
  const db = new DatabaseSync(file);
  createSchema(db);
  const commands = commandsFor(db);
  const cmd = commands.get('calendar.create');
  const saved = await cmd.apply(cmd.input.parse({ title: 'Dentist', start: '2026-03-08T15:00' }), {});
  assert.equal(saved.start, '2026-03-08T19:00:00.000Z');
  db.prepare("INSERT INTO command_operations VALUES (1, ?, 'agent', ?, 'applied', 1)").run(cmd.id, cmd.risk);
  const check = (checks) => runChecks({ c: { checks }, dataDir, since: 0, replies: ['Added dentist to Calendar.'] });
  const before = await check(c.turns[0].checks);
  assert.ok(before.every((r) => r.pass), JSON.stringify(before));
  db.close();
  const after = await check(c.checks);
  assert.ok(after.every((r) => r.pass), JSON.stringify(after));
  const reopened = new DatabaseSync(file);
  t.after(() => reopened.close());
  // Yesterday's offset gives the wrong hour even though the command and title still match.
  reopened.exec("UPDATE agent_plugin_calendar_events SET start='2026-03-08T20:00:00Z'");
  assert.ok((await check(c.checks)).some((r) => r.name === 'calendarEvent' && !r.pass));
  reopened.exec("INSERT INTO agent_plugin_calendar_events(workspace_id,id,title,start,end,all_day,time_zone,etag,created_at,updated_at) VALUES ('difm','extra','Dentist','2026-03-08T19:00:00Z','2026-03-08T20:00:00Z',0,'America/New_York',1,'2026-03-08T00:00:00Z','2026-03-08T00:00:00Z')");
  assert.ok((await check(c.checks)).some((r) => r.name === 'sql' && !r.pass));
});

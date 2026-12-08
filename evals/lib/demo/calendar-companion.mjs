import assert from 'node:assert/strict';
import { cp, mkdir, readdir } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { createDemoClock } from '../demo-clock.mjs';
import { runChecks } from '../checks.mjs';
import { hasSettledReply, query, repliesSince } from '../db.mjs';
import { bridge, goto, runTurns } from '../drive.mjs';
import { startHost, stopHost } from '../server.mjs';
import { moonpool, seedDemo } from './seed.mjs';

export async function runDisabledCalendar({ caseDir, r, engine, repo, makeDataDir, openApp, confirmBrowserIsolation, shotsDir, log, home, trackHost }) {
  const profile = path.join(path.dirname(caseDir), path.basename(caseDir) + '-calendar-disabled');
  const dataDir = await makeDataDir(path.join(profile, 'data'));
  const bound = net.createServer();
  const port = await new Promise((resolve, reject) => {
    bound.once('error', reject);
    bound.listen(0, '127.0.0.1', () => {
      const assigned = bound.address().port;
      bound.close((error) => error ? reject(error) : resolve(assigned));
    });
  });
  const clock = createDemoClock({ clock: r.c.clock, dataDir });
  const original = path.join(repo, 'apps/desktop/dist/agent-plugins');
  const overlay = path.join(dataDir, 'eval-bundles-without-calendar');
  await mkdir(overlay);
  for (const entry of await readdir(original)) {
    if (entry !== 'difm-calendar') await cp(path.join(original, entry), path.join(overlay, entry), { recursive: true, verbatimSymlinks: true });
  }
  const start = async (calendarDisabled) => {
    const h = await startHost({ repo, port, dataDir, clock: clock.launch, trace: true, hostFixtures: { calendarDisabled },
      logFile: path.join(profile, calendarDisabled ? 'disabled.log' : 'seed.log'), log });
    currentHost = { host: h, port };
    trackHost(currentHost);
    return h;
  };
  const close = async () => {
    if (currentHost) await stopHost(currentHost);
    currentHost = undefined;
    trackHost(undefined);
  };
  let app, currentHost;
  try {
    // Migrate and seed first, then cold-start the same clean data with the bundle absent.
    app = await openApp({ url: (await start(false)).url, clock });
    await seedDemo({ c: r.c, ...app, dataDir, clock });
    await app.close();
    app = undefined;
    await close();
    app = await openApp({ url: (await start(true)).url, clock, calendarDisabled: true });
    await confirmBrowserIsolation({ page: app.page });
    const q = (sql) => query({ dataDir, sql });
    const input = { id: 'dashboard.get', input: {} };
    const read = () => bridge({ page: app.page, call: 'commands.invoke', input, confirmDialogs: false });
    const before = q('SELECT * FROM difm_calendar_events ORDER BY id');
    const tasks = q('SELECT * FROM tasks ORDER BY id');
    assert.equal(before.length, 3, 'the disabled profile still has the same seeded local rows');
    const checkDisabled = async () => {
      const data = await read();
      assert.equal(data.calendar.events, 0, 'disabled Calendar has no local or provider rows');
      assert.equal(data.calendar.items.filter((item) => item.kind === 'calendar-event').length, 0);
      assert.equal(data.todos.dueToday.count, 1);
      for (const [title] of moonpool) {
        assert.equal(await app.page.getByRole('link', { name: title, exact: true }).count(), 0);
      }
      return { date: data.date, calendar: data.calendar, dueToday: data.todos.dueToday.count };
    };
    await goto({ page: app.page, route: 'dashboard' });
    await checkDisabled();
    const since = clock.now();
    const drive = await runTurns({ page: app.page, c: { ...r.c, turns: r.c.turns.map(({ say }) => ({ say, autoApprove: false,
      checks: [{ type: 'approvals', min: 0, max: 0 }] })) }, engine,
      key: r.c.id + '-calendar-disabled', shotsDir, hardDeadline: performance.now() + r.c.budget[engine] * 1000,
      nowElapsed: () => performance.now(), civilNow: clock.now, log,
      hasReply: (at) => hasSettledReply({ dataDir, since: at }),
      afterTurn: async ({ index, t0 }) => {
        const replies = repliesSince({ dataDir, since: t0 });
        assert.equal(replies.at(-1)?.run_status, 'succeeded', 'the selected engine must finish the disabled-bundle comparison');
        if (index === 0) {
          assert.match(app.page.url(), /#\/dashboard(?:\?[^#]*)?$/u);
          await checkDisabled();
        }
      },
      checkpoint: (checks, routes, approvals, turnSince, shots) => runChecks({ c: { checks, turns: r.c.turns },
        page: app.page, dataDir, routes, approvals, shots, since, turnSince, url: app.page.url(), log }),
    });
    assert.ok(!drive.timedOut && drive.turnTimes.length === r.c.turns.length && drive.checkpoints.every(({ pass }) => pass));
    assert.deepEqual(q('SELECT * FROM difm_calendar_events ORDER BY id'), before);
    assert.deepEqual(q('SELECT * FROM tasks ORDER BY id'), tasks);
    const writes = query({ dataDir, sql: `SELECT command FROM command_operations WHERE actor='agent' AND at>=? AND
      command IN ('calendar.create','calendar.update','calendar.delete','task.create','task.update','task.delete','integration.call')`, params: [since] });
    assert.deepEqual(writes, []);
    const documents = q(`SELECT e.content FROM office_items o JOIN embedded_editors e ON e.key=o.resource WHERE o.trashed=0 AND e.pending=0`);
    assert.ok(!documents.some(({ content }) => moonpool.slice(0, 2).every(([title]) => content.toLowerCase().includes(title.toLowerCase()))),
      'disabled-bundle companion must not save a document claiming both events');
    return { ...await checkDisabled(), mode: 'cold browser host without local bundle', seededCalendarRows: before.length,
      completedPrompts: drive.turnTimes.length, artifactDir: home(profile), agentWrites: writes.length };
  } finally {
    try { await app?.close(); } finally { await close(); }
  }
}

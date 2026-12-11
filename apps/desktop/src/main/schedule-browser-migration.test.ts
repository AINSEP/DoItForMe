import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { migrateScheduler } from '@difm/scheduler/sqlite';
import { migrateScheduleBrowser } from './schedule-browser-migration.ts';

test('schedule migration preserves explicit grants, defaults legacy jobs and tracks edits', async () => {
  const file = ':memory:';
  const db = new DatabaseSync(file);
  const job = (browserAccess?: string) => JSON.stringify({ job: { handler: 'run-prompt', input: { browserAccess } } });
  try {
    migrateScheduler({ db });
    const add = db.prepare('INSERT INTO scheduler_schedules(id,input) VALUES (?,?)');
    add.run('legacy', job());
    add.run('approved', job('full'));
    add.run('reminder', '{"job":{"handler":"reminder"}}');
    await migrateScheduleBrowser({ db, file });
    await migrateScheduleBrowser({ db, file });
    const access = (id: string) => db.prepare('SELECT browser_access FROM scheduler_schedules WHERE id=?').get(id)?.['browser_access'];
    assert.equal(access('legacy'), 'read-only');
    assert.equal(access('approved'), 'full');
    assert.equal(access('reminder'), 'none');
    db.prepare("UPDATE scheduler_schedules SET input=? WHERE id='approved'").run(job('none'));
    assert.equal(access('approved'), 'none');
    assert.throws(() => add.run('bad', job('unknown')), /CHECK constraint/u);
    assert.equal(db.prepare('SELECT count(*) AS n FROM difm_schedule_migrations').get()?.['n'], 1);
  } finally { db.close(); }
});

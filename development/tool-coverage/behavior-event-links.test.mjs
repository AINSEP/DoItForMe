import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before } from 'node:test';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';

let fixture;
const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE, () => fixture?.page);
before(async () => { fixture = await createFixture(); });
after(async () => { await fixture?.close(); });

function pendingEvent(linkId) {
  const id = randomUUID();
  const db = new DatabaseSync(join(fixture.host.profile, 'app.db'), { timeout: 2000 });
  try {
    db.prepare(`INSERT INTO task_incoming_events (id, link_id, duplicate_key, body_hash, received_at, reason)
      VALUES (?, ?, ?, ?, ?, 'unusable-fields')`).run(id, linkId, 'fixture-key', 'fixture-hash', Date.now());
    return id;
  } finally { db.close(); }
}

function command(call, toolId, input = {}) {
  return call('execute_delegated_tool', { toolId, input });
}

test('Create an event link with approval, inspect the saved target, pause it and dismiss an event', [
  'eventLink.overview', 'eventLink.create', 'eventLink.change', 'eventLink.event',
], async () => {
  const name = 'Incoming task fixture';
  const created = await fixture.turn(async ({ call, approve }) => {
    const { targets } = await command(call, 'eventLink.overview');
    const target = targets.find(({ id }) => id === 'to-do');
    assert.ok(target);
    const [result] = await Promise.all([
      command(call, 'eventLink.create', { name, targetId: target.id, profile: 'github', fields: { title: 'title', fallbackTitle: 'Incoming' } }),
      approve([name, target.name]),
    ]);
    assert.match(result.message, /Event links panel/u);
    assert.deepEqual(Object.keys(result).sort(), ['id', 'message', 'name']);
    return result;
  });
  const event = pendingEvent(created.id);
  await fixture.turn(async ({ call }) => {
    await command(call, 'eventLink.change', { id: created.id, action: 'pause' });
    const view = await command(call, 'eventLink.overview');
    assert.equal(view.links.find(({ id }) => id === created.id)?.paused, true);
    assert.equal(view.attention.find(({ id }) => id === event)?.reason, 'unusable-fields');
    await command(call, 'eventLink.event', { id: event, action: 'dismiss' });
    assert.equal((await command(call, 'eventLink.overview')).attention.some(({ id }) => id === event), false);
  });
});

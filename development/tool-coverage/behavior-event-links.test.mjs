import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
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
      VALUES (?, ?, ?, ?, ?, 'unusable-fields')`).run(id, linkId, id, 'fixture-hash', Date.now());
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
  await fixture.turn(async ({ call, approve }) => {
    await command(call, 'eventLink.change', { id: created.id, action: 'pause' });
    const view = await command(call, 'eventLink.overview');
    assert.equal(view.links.find(({ id }) => id === created.id)?.paused, true);
    assert.equal(view.links.find(({ id }) => id === created.id)?.pending, 1);
    assert.equal(view.attention.find(({ id }) => id === event)?.reason, 'unusable-fields');
    await Promise.all([command(call, 'eventLink.event', { id: event, action: 'dismiss' }), approve([name, 'cannot be undone'])]);
    assert.equal((await command(call, 'eventLink.overview')).attention.some(({ id }) => id === event), false);
  });
  pendingEvent(created.id);
  await fixture.turn(async ({ call, approve }) => {
    await Promise.all([command(call, 'eventLink.change', { id: created.id, action: 'delete' }),
      approve([name, 'removed with this link: 1'])]);
    assert.equal((await command(call, 'eventLink.overview')).links.some(({ id }) => id === created.id), false);
  });
});

const outsideTitle = 'Zebra outside title';
const outsideDetails = 'Zebra outside details';

/** Marks an existing task as made from a web event, the way the receiver records it. */
function fromEventLink(taskId) {
  const db = new DatabaseSync(join(fixture.host.profile, 'app.db'), { timeout: 2000 });
  try {
    db.prepare(`INSERT INTO task_event_sources (task_id, link_id, link_name, labels) VALUES (?, 'fixture', 'Fixture link', '[]')`).run(taskId);
  } finally { db.close(); }
}

/** Everything the result says outside its quoted outside-content blocks. */
function unquoted(result) {
  return JSON.stringify(result ?? null, (key, value) => key === 'externalContent' ? undefined : value);
}

function assertMarked(toolId, result) {
  assert.ok(!/zebra[- ]outside/iu.test(unquoted(result)), toolId + ' returned outside text unmarked: ' + unquoted(result));
}

test('Every assistant command that returns a task title or details marks text from an event link', [
  'task.list', 'task.get', 'task.create', 'task.update', 'task.delete', 'note.links', 'schedule.context',
  'actionItems.weeklyTasks', 'dashboard.get', 'calendar.read', 'trash.list', 'notification.inbox', 'view.place', 'view.inspect',
], async () => {
  const due = new Date().toISOString().slice(0, 10);
  await fixture.turn(async ({ call, approve }) => {
    const task = await command(call, 'task.create', { title: outsideTitle, reason: outsideDetails, due, status: 'waiting-on-you' });
    const trashed = await command(call, 'task.create', { title: outsideTitle + ' to delete' });
    fromEventLink(task.id);
    fromEventLink(trashed.id);
    await Promise.all([command(call, 'task.delete', { id: trashed.id }), approve([outsideTitle])]);
    const dependent = await command(call, 'task.create', { title: 'Waits on the event', dependencyIds: [task.id] });
    assertMarked('task.create', dependent);
    const cases = [
      ['task.list', {}], ['task.get', { id: task.id }], ['task.get', { id: dependent.id }],
      ['task.update', { id: task.id, status: 'new' }], ['task.update', { id: task.id, status: 'waiting-on-you' }],
      ['task.update', { id: dependent.id, status: 'in-progress' }],
      ['note.links', { query: 'Zebra' }], ['schedule.context', {}], ['actionItems.weeklyTasks', {}],
      ['dashboard.get', {}], ['calendar.read', { start: new Date(Date.now() - 5 * 86_400_000).toISOString(), end: new Date(Date.now() + 5 * 86_400_000).toISOString() }],
      ['trash.list', {}],
    ];
    for (const [toolId, input] of cases) {
      const result = await command(call, toolId, input);
      assertMarked(toolId, result);
      if (['task.list', 'task.get', 'note.links', 'trash.list'].includes(toolId)) {
        assert.ok(JSON.stringify(result).includes('Zebra outside'), toolId + ' lost the quoted text');
      }
      // An empty reply would pass the marking check without proving anything.
      if (toolId === 'calendar.read') assert.ok(result.entries.some(({ taskId }) => taskId === task.id), 'calendar.read has no task entry');
      if (toolId === 'actionItems.weeklyTasks') assert.ok(result.waiting.some(({ id }) => id === task.id), 'weekly report has no task');
    }
    const page = await command(call, 'view.place', {
      spec: { title: 'Waiting tasks', root: 'tasks', nodes: [{ id: 'tasks', component: 'DataTable', label: 'Tasks', props: { title: 'Tasks', columns: ['Task'], rows: [] } }] },
      bindings: [{ node: 'tasks', slot: 'rows', select: ['rows'], refresh: { mode: 'onOpen' },
        source: { kind: 'query', command: 'tasks.list', args: { query: 'Zebra', format: 'table', fields: ['title'] } } }],
      params: {},
    });
    const inspected = await command(call, 'view.inspect', { id: page.id, revision: page.revision });
    assertMarked('view.inspect', inspected);
    assert.deepEqual(inspected.components[0].sampleRows, [['Task from an event link']]);
    // Notifications are written by a background pump.
    let inbox = await command(call, 'notification.inbox');
    for (let tries = 0; tries < 40 && !inbox.entries.some(({ event }) => event.target.id === task.id); tries++) {
      await delay(250);
      inbox = await command(call, 'notification.inbox');
    }
    assert.ok(inbox.entries.some(({ event }) => event.target.id === task.id), 'no task notification arrived');
    assertMarked('notification.inbox', inbox);
  });
});

test('The open page and its address keep event link text away from the assistant', [
  'task.create', 'task.update', 'task.open', 'page.context', 'get_page_context',
], async () => {
  await fixture.turn(async ({ call }) => {
    const task = await command(call, 'task.create', { title: 'Before the event', status: 'waiting-on-you' });
    fromEventLink(task.id);
    // A new title gives the task a new readable address.
    await command(call, 'task.update', { id: task.id, title: outsideTitle + ' on screen', reason: outsideDetails });
    assertMarked('task.open', await command(call, 'task.open', { id: task.id }));
    let page;
    for (let tries = 0; tries < 40 && page?.openRecord?.id !== task.id; tries++) {
      if (tries) await delay(250);
      page = await command(call, 'page.context');
    }
    assert.equal(page.openRecord?.id, task.id, 'the task did not open');
    assertMarked('page.context', page);
    // Control labels come from the page itself and are marked untrusted as a whole.
    const { elements, ...snapshot } = await command(call, 'get_page_context');
    assert.ok(Array.isArray(elements), 'the page controls moved to another field');
    assert.ok(snapshot.visibleEntities.some(({ id }) => id === task.id), 'the open task is not in the page context');
    assertMarked('get_page_context', snapshot);
  });
});

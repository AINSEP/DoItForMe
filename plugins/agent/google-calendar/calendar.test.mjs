import assert from 'node:assert/strict';
import { test } from 'node:test';
import { updateEvent } from './calendar.mjs';

// A synthetic calendar holding one event. It never reaches Google.
const event = { id: 'event1', etag: '"v1"', summary: 'Budget review',
  start: { dateTime: '2030-01-02T10:00:00+01:00' }, end: { dateTime: '2030-01-02T11:00:00+01:00' } };
const change = { calendarId: 'primary', eventId: 'event1', etag: '"v1"', currentTitle: 'Budget review',
  currentStart: '2030-01-02T09:00:00Z', location: 'Room 2', sendUpdates: 'all' };

async function update(input, current = event) {
  const methods = [];
  const fetch = async (_url, { method }) => { methods.push(method); return Response.json(current); };
  const run = updateEvent(input, { credential: 'synthetic', signal: new AbortController().signal, fetch });
  return { run, methods };
}

test('an update is written when the approved title and start match the live event', async () => {
  const { run, methods } = await update(change);
  assert.equal((await run).status, 'updated');
  assert.deepEqual(methods, ['GET', 'PATCH']);
});

test('a different title, start or version is refused before anything is written', async () => {
  for (const wrong of [{ currentTitle: 'Team lunch' }, { currentStart: '2030-01-02T10:00:00Z' }, { currentStart: undefined },
    { etag: '"v0"' }]) {
    const { run, methods } = await update({ ...change, ...wrong });
    await assert.rejects(run, /does not match the approved title and start/);
    assert.deepEqual(methods, ['GET']);
  }
});

test('an all-day event is matched by its date', async () => {
  const allDay = { ...event, start: { date: '2030-01-02' }, end: { date: '2030-01-03' } };
  assert.equal((await (await update({ ...change, currentStart: '2030-01-02' }, allDay)).run).status, 'updated');
  await assert.rejects((await update({ ...change, currentStart: '2030-01-03' }, allDay)).run, /does not match/);
});

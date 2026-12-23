import { verifyEventSignature } from './signatures.ts';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { bindEventReceiver } from '../../core/event-links/receiver.ts';
import type { EventLink, MappedEvent } from '../../core/event-links/types.ts';

const now = 1_800_000_000_000;
const signingKey = Buffer.alloc(32, 1);
const body = Buffer.from('{"title":" Build ","summary":" Details ","targetId":"other","linkId":"other"}');

function fixture(profile: EventLink['profile'] = 'standard') {
  const link: EventLink = { id: 'link', name: 'Issues', paused: false, profile, targetId: 'saved-target', priority: 'high',
    labels: ['received'], fields: { title: 'title', details: 'summary', fallbackTitle: 'Incoming event' } };
  const records = new Map<string, { saved: EventLink; event: MappedEvent }>();
  let reads = 0;
  const receive = bindEventReceiver({ verify: verifyEventSignature, now: () => now, newId: () => 'record',
    findLink: (id) => id === link.id ? link : undefined,
    secrets: async () => { reads++; return [signingKey]; },
    record: (saved, event) => {
      const key = saved.id + ':' + event.duplicateKey;
      if (!records.has(key)) records.set(key, { saved, event });
      return true;
    },
  });
  return { link, receive, records, reads: () => reads };
}

function standard(id = 'event', timestamp = String(now / 1000)) {
  const digest = createHmac('sha256', signingKey).update(id + '.' + timestamp + '.').update(body).digest('base64');
  return { id, timestamp, signature: 'v1,wrong v1,' + digest };
}

void test('standard authenticates the raw bytes, id and timestamp before mapping saved fields', async () => {
  const { link, receive, records } = fixture();
  const proof = standard();
  const send = (fields: Partial<typeof proof>, bytes = body) => receive({ linkId: link.id, body: bytes, proof: { standard: { ...proof, ...fields } } });
  const changed = Buffer.from(body);
  changed[0] = 0xff;
  assert.equal(await send({}, changed), 'unauthenticated');
  assert.equal(await send({ id: 'changed' }), 'unauthenticated');
  assert.equal(await send({ timestamp: String(now / 1000 + 1) }), 'unauthenticated');
  assert.equal(await send(standard('old', String(now / 1000 - 301))), 'unauthenticated');
  assert.equal(await send(standard('future', String(now / 1000 + 301))), 'unauthenticated');
  assert.equal(await send({ signature: 'v1,a' }), 'unauthenticated');
  assert.equal(await send({ signature: '' }), 'unauthenticated');
  assert.equal(records.size, 0);
  assert.equal(await send({}), 'accepted');
  assert.deepEqual(records.get('link:event')?.event.fields, { title: 'Build', details: 'Details' });
  assert.equal(records.get('link:event')?.saved.targetId, 'saved-target');
});

void test('GitHub deliveries with the same signed body use the same duplicate key despite unsigned headers', async () => {
  const { link, receive, records } = fixture('github');
  const signature = 'sha256=' + createHmac('sha256', signingKey).update(body).digest('hex');
  for (const [deliveryId, eventName] of [['first', 'issues'], ['second', 'issues'], ['first', 'push']]) {
    const github = { signature, deliveryId, eventName };
    assert.equal(await receive({ linkId: link.id, body, proof: { github } }), 'accepted');
  }
  const [record] = records.values();
  assert.equal(records.size, 1);
  assert.equal(record?.event.duplicateKey, record?.event.bodyHash);
});

void test('paused and unknown links have the same outcome without a secret lookup', async () => {
  const { link, receive, reads } = fixture();
  link.paused = true;
  for (const linkId of [link.id, 'unknown']) {
    assert.equal(await receive({ linkId, body, proof: {} }), 'missing');
  }
  assert.equal(reads(), 0);
});

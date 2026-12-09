import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { routeHashWithRecordIds } from './route-slugs.mjs';

test('route identity resolves readable addresses and preserves legacy UUIDs', (t) => {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'difm-eval-route-slugs-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const wanted = '21000000-0000-4000-8000-000000000003';
  const other = '21000000-0000-4000-8000-000000000004';
  const db = new DatabaseSync(path.join(dataDir, 'app.db'));
  try {
    db.exec('CREATE TABLE route_record_slugs (family TEXT, id TEXT, slug TEXT)');
    const insert = db.prepare('INSERT INTO route_record_slugs VALUES (?, ?, ?)');
    insert.run('doc', wanted, 'demo-handoff');
    insert.run('doc', other, 'not-the-handoff');
    insert.run('sheet', other, 'demo-handoff');
    insert.run('event', wanted, 'demo-bike-fitting');
  } finally { db.close(); }

  const toIds = (hash) => routeHashWithRecordIds(dataDir, hash);
  const doc = (address) => `#/office-docs?id=${address}&tab=editor`;
  assert.equal(toIds(doc('demo-handoff')), doc(wanted));
  assert.equal(toIds(doc(wanted)), doc(wanted));
  assert.equal(toIds(doc('not-the-handoff')), doc(other));
  assert.notEqual(toIds(doc('not-the-handoff')), doc(wanted));
  assert.notEqual(toIds(doc('unknown-slug')), doc(wanted));
  assert.equal(toIds('#/office-sheets?id=demo-handoff'), `#/office-sheets?id=${other}`);
  assert.equal(toIds('#/calendar?event=demo-bike-fitting&date=2026-12-09'), `#/calendar?event=event%3A${wanted}&date=2026-12-09`);
});

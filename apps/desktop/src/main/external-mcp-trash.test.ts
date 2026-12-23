import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { transaction } from '@difm/storage/transaction';
import { createExternalMcp, createExternalMcpStore } from './composition/bridges/extensions-adapters.ts';
import { createTrashService } from './composition/bridges/admin-storage.ts';

const url = 'https://mcp.example.test/mcp';

test('deleting a server from Trash ends its sign-in only when no saved server still uses the address', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys = ON');
  const trash = createTrashService({ db, retention: () => 'never', changed: () => {} });
  const store = createExternalMcpStore({ db, trash });
  const forgotten: string[] = [];
  const mcp = createExternalMcp({ store, connect: async () => assert.fail('unexpected connection'), adapter: {
    authorize: async () => {}, bearerFor: () => undefined,
    // The real vault clears inside its own transaction, so this must run after the delete commits.
    forget: ({ config }) => {
      assert.equal(db.isTransaction, false, 'sign-out must run after the removal commits');
      transaction(db, () => {});
      forgotten.push(config.transport === 'http' ? config.url : '');
    },
    cancel: () => {}, requiresWrite: () => false, policy: () => ({}), close: async () => {},
  } });
  t.after(() => mcp.close());
  const config = { transport: 'http' as const, url, label: 'Added' };
  store.add({ id: 'first', config });
  store.add({ id: 'second', config });
  const purge = (id: string) => {
    trash.move('integration', [id], { actor: 'user' });
    assert.deepEqual(forgotten, [], 'moving to Trash keeps the sign-in for a restore');
    assert.deepEqual(trash.purge(trash.list().map((item) => item.id)).failed, []);
  };
  purge('first');
  assert.deepEqual(forgotten, [], 'the other saved server still uses it');
  purge('second');
  assert.deepEqual(forgotten, [url]);
});

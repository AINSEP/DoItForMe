import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LibraryItem, LibraryRepository } from '../core/index.js';

type Fixture = { repository: LibraryRepository; cleanup: () => void | Promise<void> };
type Factory = () => Fixture | Promise<Fixture>;

const item = (id: string, fields: Partial<LibraryItem> = {}): LibraryItem => ({
  id, name: id, kind: 'document', mime: 'text/plain', size: 1, sha256: id.padStart(64, '0'),
  tags: [], source: 'import', created: '2026-12-06T00:00:00Z', shared: false, ...fields,
});

export function runLibraryRepositoryContractTests(factory: Factory) {
  test('Library repository orders newest first and pages consistently', async (context) => {
    const { repository, cleanup } = await factory();
    context.after(cleanup);
    const first = item('1', { name: 'First' });
    const second = item('2', { name: 'Second', tags: ['match'] });
    repository.insert({ entries: [{ item: first }, { item: second }] });
    assert.deepEqual(repository.list({ limit: 1 }), { items: [second], more: true });
    assert.deepEqual(repository.list({ limit: 1, offset: 1 }), { items: [first], more: false });
    assert.deepEqual(repository.list({ query: 'MATCH' }).items, [second]);
  });
  test('Library repository commits links with the item and rolls back failed batches', async (context) => {
    const { repository, cleanup } = await factory();
    context.after(cleanup);
    const first = item('1');
    const second = item('2');
    const link = { kind: 'chat', targetId: 'a' } as const;
    repository.insert({ entries: [{ item: first, link }] });
    assert.deepEqual(repository.links(first), [link]);
    assert.throws(() => repository.insert({ entries: [{ item: second, link }, { item: first }] }));
    assert.equal(repository.get(second), undefined);
    assert.deepEqual(repository.links(second), []);
    assert.equal(repository.hasBlob(second), false);
    assert.deepEqual(repository.links(first), [link]);
    assert.throws(() => repository.insert({ entries: [{ item: second, link }], onInsert: () => { throw new Error('failed'); } }), /failed/u);
    assert.deepEqual(repository.links(first), [link]);
    assert.equal(repository.get(second), undefined);
    assert.deepEqual(repository.links(second), []);
    assert.equal(repository.hasBlob(second), false);
  });
  test('Library repository preserves local visibility and removes links on delete', async (context) => {
    const { repository, cleanup } = await factory();
    context.after(cleanup);
    const first = item('1', { source: 'artifact' });
    const link = { kind: 'chat', targetId: 'a' } as const;
    repository.insert({ entries: [{ item: first, link }] });
    assert.deepEqual(repository.list({ visibleToChat: { source: 'artifact', targetId: 'b' } }).items, []);
    assert.deepEqual(repository.list({ visibleToChat: { source: 'artifact', targetId: 'a' } }).items, [first]);
    repository.share({ id: first.id, shared: true });
    assert.equal(repository.get(first)?.shared, true);
    repository.delete(first);
    assert.deepEqual(repository.links(first), []);
    assert.equal(repository.hasBlob(first), false);
  });
}

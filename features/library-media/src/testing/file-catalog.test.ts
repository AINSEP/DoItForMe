import assert from 'node:assert/strict';
import test from 'node:test';
import { CommandRefusal } from '@difm/commands';
import { createFileCatalog } from '../adapters/files/catalog.js';

test('find refuses an unknown item key as an input error', () => {
  const catalog = createFileCatalog({ db: {} as never, library: { get: () => undefined } as never,
    officeItem: () => undefined, visibility: { pages: '1' } });
  for (const type of ['library', 'office']) {
    assert.throws(() => catalog.find(`${type}:00000000-0000-4000-8000-000000000000`),
      (error) => error instanceof CommandRefusal && error.code === 'INPUT' && error.reason === 'This item is unavailable.');
  }
});

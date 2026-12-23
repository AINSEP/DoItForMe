import { equal } from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { openSlideMarkups } from '../adapters/slides/markups.js';
import type { SlideMarkups } from '../core/slide-markups.js';

type Fixture<Storage> = { storage: Storage; close?: () => void };

export function createMemorySlideMarkups(): SlideMarkups {
  const rows = new Map<string, NonNullable<ReturnType<SlideMarkups['get']>>>();
  const key = ({ id, slideId }: Parameters<SlideMarkups['get']>[0]) => JSON.stringify([id, slideId]);
  return {
    get: (input) => structuredClone(rows.get(key(input))),
    save: ({ id, slideId, revision, dataUrl, note }) => rows.set(key({ id, slideId, revision }), { revision, data: dataUrl, note }),
  };
}

export function createSqliteSlideMarkupFixture(): Fixture<SlideMarkups> {
  const db = new DatabaseSync(':memory:');
  return { storage: openSlideMarkups(db), close: () => db.close() };
}

export function runSlideMarkupsContractTests(factory: () => Fixture<SlideMarkups>) {
  const { storage, close } = factory();
  try {
    const target = { id: 'deck', slideId: 'one', revision: 1 };
    equal(storage.get(target), undefined);
    storage.save({ ...target, dataUrl: 'data:image/png;base64,AAAA', note: 'First review' });
    equal(storage.get({ ...target, slideId: 'two' }), undefined);
    storage.save({ ...target, revision: 2, dataUrl: 'data:image/png;base64,BBBB', note: 'Updated review' });
    const saved = storage.get(target);
    equal(saved?.revision, 2);
    equal(saved?.data, 'data:image/png;base64,BBBB');
    equal(saved?.note, 'Updated review');
  } finally { close?.(); }
}

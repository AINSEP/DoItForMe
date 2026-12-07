import assert from 'node:assert/strict';
import type { DraftRevision, OfficeSession } from '@difm/contracts';
import { createNotes } from '../core/notes.js';
import type { NoteStorage } from '../core/storage.js';

export function runNoteStorageContractTests(factory: () => { storage: NoteStorage; close?: () => void }) {
  const { storage, close } = factory();
  let sequence = 0;
  const notes = createNotes({ storage, now: () => sequence, newId: () => '12345678-1234-4123-8123-' + String(++sequence).padStart(12, '0') });
  try {
    const original = notes.create({ title: 'Shopping list', body: 'Oats', tags: ['Groceries', 'groceries'], links: [] });
    const link = { kind: 'note', id: original.id } as const;
    const linked = notes.create({ title: 'Meal plan', body: 'Breakfast', tags: [], links: [link, link] });
    assert.deepEqual(linked.links, [link]);
    assert.deepEqual(notes.get(link).tags, ['groceries']);
    assert.deepEqual(notes.find({ query: 'shop groc' }).notes.map(({ id }) => id), [original.id]);
    assert.deepEqual(notes.backlinks(link).map(({ id }) => id), [linked.id]);
    const next = notes.append({ id: original.id, revision: original.revision, markdown: 'Fruit' });
    assert.equal(next.body, 'Oats\n\nFruit');
    assert.throws(() => notes.remove({ id: original.id, revision: original.revision }));
    notes.remove(next);
    assert.deepEqual(notes.get(linked).links, []);
    assert.throws(() => notes.get(link));
  } finally {
    close?.();
  }
}

export async function runOfficeSessionContractTests(factory: () => OfficeSession<AbortSignal>) {
  const session = factory();
  const run = {};
  const address = { id: '12345678-1234-4123-8123-123456789012' };
  const clean: DraftRevision = { revision: 1, storedRevision: 1, dirty: false };
  const draft: DraftRevision = { revision: 2, storedRevision: 1, dirty: true };
  assert.equal(session.ownsDraft(run, address, draft), false);
  session.recordDraft(run, address, clean, draft);
  assert.equal(session.ownsDraft(run, address, draft), true);
  assert.equal(session.ownsDraft({}, address, draft), false);
  assert.equal(session.ownsDraft(run, { ...address, node: 'other' }, draft), false);
  session.recordDraft(run, address, { ...draft, revision: 3 }, { ...draft, revision: 4 });
  assert.equal(session.ownsDraft(run, address, { ...draft, revision: 4 }), false);
  const steps: string[] = [];
  const input = { navigate: () => { steps.push('navigate'); }, activate: () => { steps.push('activate'); }, documentId: address.id,
    waitForDocument: async () => { steps.push('ready'); return clean; }, signal: new AbortController().signal };
  await session.open(input);
  assert.deepEqual(steps, ['navigate', 'ready', 'activate']);
  await assert.rejects(session.open({ ...input, signal: AbortSignal.abort() }));
}

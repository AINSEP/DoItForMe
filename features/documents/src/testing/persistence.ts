import { deepStrictEqual, equal, throws } from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { PdfSigningDraft } from '@difm/contracts';
import type { PdfSignatureAppearance } from '@jini-ai/office/pdf';
import { signingStore } from '../adapters/pdf/signing-store.js';
import { openSlideMarkups } from '../adapters/slides/markups.js';
import type { SlideMarkups } from '../core/slide-markups.js';

type SigningStore = ReturnType<typeof signingStore>;
type Fixture<Storage> = { storage: Storage; close?: () => void };
const source = 'ec2ebb5e-dc71-441f-9136-d8a1c79ce6be';

export function createMemoryPdfSigningStore(): SigningStore {
  const drafts = new Map<string, PdfSigningDraft>();
  let saved: PdfSignatureAppearance | null = null;
  const read = (id: string) => structuredClone(drafts.get(id) ?? { revision: 0, fields: [], appearances: {} });
  const write = (id: string, draft: PdfSigningDraft) => {
    drafts.set(id, structuredClone(draft));
    return draft;
  };
  const requireRevision: SigningStore['requireRevision'] = ({ id, revision }) => {
    const draft = read(id);
    if (draft.revision !== revision) throw new Error('Stale fixture signing revision.');
    return draft;
  };
  return {
    read, write, requireRevision,
    saved: () => structuredClone(saved),
    adopt: (appearance) => { saved = structuredClone(appearance); },
    commit: ({ id, revision, item }) => {
      const draft = requireRevision({ id, revision });
      write(id, { ...draft, revision: revision + 1, appearances: {}, signedCopy: { id: item.id, name: item.name, status: 'local', signed: true } });
    },
  };
}

export function createSqlitePdfSigningFixture(): Fixture<SigningStore> {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE library_items (id TEXT PRIMARY KEY) STRICT');
  db.prepare('INSERT INTO library_items VALUES (?)').run(source);
  return { storage: signingStore(db), close: () => db.close() };
}

export function runPdfSigningStoreContractTests(factory: () => Fixture<SigningStore>) {
  const { storage, close } = factory();
  try {
    const target = { id: source, revision: 1 };
    const initial = storage.read(source);
    const artwork = { kind: 'type', name: 'Fixture', initials: 'F', font: 'Allura' } as const;
    equal(initial.revision, 0);
    equal(storage.saved(), null);
    storage.adopt(artwork);
    deepStrictEqual(storage.saved(), artwork);
    storage.write(source, { ...initial, revision: 1, appearances: { fixture: artwork } });
    throws(() => storage.requireRevision({ ...target, revision: 0 }));
    const item = { id: 'copy', name: 'Fixture-signed.pdf', kind: 'document', mime: 'application/pdf',
      size: 20, sha256: 'copy-hash', tags: [], source: 'pdf-signed', created: '2026-12-06', shared: false } as const;
    const commit: Parameters<SigningStore['commit']>[0] = { ...target, item: { ...item, tags: [] }, actor: 'user',
      certificate: { id: 'certificate', sourceHash: 'source-hash', finalizedAt: '2026-12-06T00:00:00.000Z' } };
    storage.commit(commit);
    throws(() => storage.commit(commit));
    const finished = storage.read(source);
    equal(finished.revision, 2);
    equal(finished.signedCopy?.id, item.id);
    deepStrictEqual(finished.appearances, {});
    storage.adopt(null);
    equal(storage.saved(), null);
  } finally { close?.(); }
}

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

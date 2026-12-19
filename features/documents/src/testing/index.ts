import { deepStrictEqual, equal, throws } from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { slideSize, type DeckDraft, type DeckSummary, type DeckTarget } from '@difm/contracts';
import { createDeckStore, type DeckPersistence, type DeckRecord } from '../core/deck-store.js';
import type { DocumentFile, FileExporter } from '../core/library-ports.js';
import type { OpenSlideCapture } from '../core/slide-ports.js';
import { sqliteDeckPersistence } from '../adapters/slides/store.js';

// Let Slides tests load their adapter and commands without loading the PDF adapter.
export { openSlideDecks } from '../adapters/slides/store.js';
export { registerDeckCommands } from '../tools/slides/tools.js';

export function createMemoryDeckPersistence(): DeckPersistence {
  const rows = new Map<string, DeckRecord>();
  return {
    read: ({ id }) => structuredClone(rows.get(id)),
    list: () => [...rows.entries()].reverse().map(([id, { revision, draft }]): DeckSummary =>
      ({ id, revision, title: draft.title, theme: draft.theme, slideCount: draft.slides.length })),
    insert: (id, draft) => {
      if (rows.has(id)) throw new Error('Duplicate deck ID.');
      rows.set(id, { revision: 1, draft: structuredClone(draft), history: [] });
    },
    update: ({ id, revision }: DeckTarget, draft, history) => {
      if (rows.get(id)?.revision !== revision) return false;
      rows.set(id, structuredClone({ revision: revision + 1, draft, history }));
      return true;
    },
  };
}

export function createSqliteDeckFixture(db = new DatabaseSync(':memory:')) {
  return { storage: sqliteDeckPersistence(db), close: () => db.close() };
}

/** Exercise the same revision, ordering and rejected-write contract with memory or SQLite. */
export function runDeckPersistenceContractTests(factory: () => { storage: DeckPersistence; close?: () => void }) {
  const { storage, close } = factory();
  try {
    const changes: number[] = [];
    let id = 0;
    const store = createDeckStore({ storage, newId: () => String(++id), changed: () => changes.push(id),
      sanitizer: { sanitizeSlide: (value) => value, sanitizeStyle: (value) => value } });
    const first = store.create({ title: 'First' });
    const second = store.create({ title: 'Second' });
    deepStrictEqual(store.list().map((entry) => entry.id), [second.id, first.id]);
    const changed = store.edit({ id: first.id, revision: 1, type: 'rename', title: 'Renamed' });
    equal(changed.revision, 2);
    equal(changed.canUndo, true);
    throws(() => store.edit({ id: first.id, revision: 1, type: 'undo' }));
    throws(() => store.edit({ id: first.id, revision: 2, type: 'rename', title: 'Rejected' }, () => { throw new Error('Rejected'); }));
    deepStrictEqual(store.get(first), changed);
    const restored = store.edit({ id: first.id, revision: 2, type: 'undo' });
    equal(restored.title, first.title);
    equal(restored.revision, 3);
    equal(restored.canUndo, false);
    equal(changes.length, 4);
  } finally {
    close?.();
  }
}

export function createSlideCaptureDouble(outputs: { png: Uint8Array; pdf: Uint8Array }) {
  const calls: string[] = [];
  const open: OpenSlideCapture = async ({ scale, signal }) => {
    signal?.throwIfAborted();
    calls.push(`open:${scale}`);
    return {
      load: async (html) => { calls.push(html); },
      captureScreenshot: async () => {
        calls.push('screenshot');
        return { bytes: outputs.png.slice(), mime: 'image/png', width: slideSize.width * scale, height: slideSize.height * scale };
      },
      print: async () => { calls.push('print'); return outputs.pdf.slice(); },
      close: async () => { calls.push('close'); },
    };
  };
  return { open, calls };
}

export function createFileExporterDouble() {
  const files: (DocumentFile & { mime: string; chatId?: string })[] = [];
  const exportFile: FileExporter = async (file, { chatId, signal }) => {
    signal?.throwIfAborted();
    files.push({ ...file, bytes: file.bytes.slice(), chatId });
    const id = String(files.length);
    return { libraryId: id, name: file.name, reference: `LIB:${id}`, path: `#/library/${id}` };
  };
  return { files, exportFile };
}

export { createMemoryPdfSigningStore, createSqlitePdfSigningFixture, runPdfSigningStoreContractTests,
  createMemorySlideMarkups, createSqliteSlideMarkupFixture, runSlideMarkupsContractTests } from './persistence.js';

export const pdfStylesUrl = new URL('../react/pdf/pdf.css', import.meta.url);

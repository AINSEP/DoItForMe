import assert from 'node:assert/strict';
import test from 'node:test';
import type { PdfApi } from '@difm/pdf';
import { createPdfCatalog } from '../core/pdf-catalog.ts';
import type { PdfLibrary } from '../core/pdf-library.ts';

test('listing counts pages without full inspection and lets the thread run between files', async () => {
  const order: string[] = [];
  const entries = ['one', 'two'].map((id) => ({ id, name: `${id}.pdf`, status: 'local' as const, size: 1 }));
  const library = { list: () => entries, read: async ({ id }: { id: string }) => ({ bytes: new TextEncoder().encode(id) }) };
  const api = { inspectStructure: async ({ bytes }: { bytes: Uint8Array }) => {
    order.push(new TextDecoder().decode(bytes));
    if (order.length === 1) setTimeout(() => order.push('other work'), 0);
    return { kind: 'ok', value: { pageCount: 3 } };
  } };
  const catalog = createPdfCatalog({ library: library as unknown as PdfLibrary, api: api as unknown as PdfApi });
  const listed = await catalog.list();
  assert.deepEqual(listed.map(({ pages }) => pages), [3, 3]);
  assert.deepEqual(order, ['one', 'other work', 'two']);
});

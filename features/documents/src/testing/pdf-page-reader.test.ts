import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPdfPageReader } from '../adapters/pdf/page-reader.js';
import { movedOrder } from '../react/pdf/page-order.js';

const word = (text: string) => ({ text, left: 0.1, top: 0.2, right: 0.3, bottom: 0.25, confidence: 0.9 });

function fakes({ pages = 3, fail = new Set<number>(), delay = 0 } = {}) {
  const calls = { raster: [] as number[], recognized: 0, opened: 0, closed: 0 };
  const openRaster = async () => ({
    pageCount: pages,
    raster: async ({ page }: { page: number }) => { calls.raster.push(page); return { bytes: new Uint8Array([page]), width: 10, height: 20 }; },
    close: async () => { calls.closed++; },
  });
  const startOcr = () => {
    calls.opened++;
    return {
      recognize: async (raster: { bytes: Uint8Array }) => {
        calls.recognized++;
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        if (fail.has(raster.bytes[0]!)) throw new Error('boom');
        return [{ text: 'Example St', words: [word('Example'), word('St')] }];
      },
      close: () => {},
    };
  };
  return { calls, openRaster, startOcr };
}

test('OCR results are cached per file and page', async () => {
  const { calls, openRaster, startOcr } = fakes();
  const reader = createPdfPageReader({ openRaster, startOcr });
  const bytes = new Uint8Array([1, 2, 3]);
  const first = await reader.ocr({ bytes, pages: [2, 1] });
  assert.deepEqual(first.pages.map(({ page }) => page), [1, 2]);
  await reader.ocr({ bytes, pages: [1, 2] });
  assert.equal(calls.recognized, 2);
  await reader.ocr({ bytes: new Uint8Array([9]), pages: [1] });
  assert.equal(calls.recognized, 3);
});

test('OCR stops at the page limit and reports skipped pages', async () => {
  const { openRaster, startOcr } = fakes({ pages: 5 });
  const reader = createPdfPageReader({ openRaster, startOcr, limits: { maxPages: 2 } });
  const outcome = await reader.ocr({ bytes: new Uint8Array([1]), pages: [1, 2, 3, 4] });
  assert.deepEqual(outcome.pages.map(({ page }) => page), [1, 2]);
  assert.deepEqual(outcome.skipped, [{ page: 3, reason: 'limit' }, { page: 4, reason: 'limit' }]);
});

test('a failing page is skipped and the rest are still read', async () => {
  const { openRaster, startOcr } = fakes({ fail: new Set([2]) });
  const outcome = await createPdfPageReader({ openRaster, startOcr }).ocr({ bytes: new Uint8Array([1]), pages: [1, 2, 3] });
  assert.deepEqual(outcome.pages.map(({ page }) => page), [1, 3]);
  assert.deepEqual(outcome.skipped, [{ page: 2, reason: 'failed' }]);
});

test('pages left when the time budget runs out are skipped with a timeout reason', async () => {
  const { openRaster, startOcr } = fakes({ delay: 40 });
  const reader = createPdfPageReader({ openRaster, startOcr, limits: { timeoutMs: 20 } });
  const outcome = await reader.ocr({ bytes: new Uint8Array([1]), pages: [1, 2, 3] });
  assert.ok(outcome.skipped.length >= 2);
  assert.ok(outcome.skipped.every(({ reason }) => reason === 'timeout'));
});

test('page images are PNG renders limited to 1600 px and reject pages out of range', async () => {
  const requested: unknown[] = [];
  const openRaster = async () => ({ pageCount: 2, close: async () => {},
    raster: async (input: unknown) => { requested.push(input); return { bytes: new Uint8Array([1]), width: 1200, height: 1600 }; } });
  const reader = createPdfPageReader({ openRaster, startOcr: fakes().startOcr });
  const image = await reader.image({ bytes: new Uint8Array([1]), page: 2 });
  assert.deepEqual(requested, [{ page: 2, longEdge: 1600, format: 'png' }]);
  assert.equal(image.pageCount, 2);
  assert.ok('png' in image);
  assert.deepEqual(await reader.image({ bytes: new Uint8Array([1]), page: 3 }), { outOfRange: true, pageCount: 2 });
});

test('moving a page builds a full page order and refuses moves off the ends', () => {
  assert.deepEqual(movedOrder({ count: 4, page: 3, delta: -1 }), [1, 3, 2, 4]);
  assert.deepEqual(movedOrder({ count: 4, page: 1, delta: 1 }), [2, 1, 3, 4]);
  assert.equal(movedOrder({ count: 4, page: 1, delta: -1 }), undefined);
  assert.equal(movedOrder({ count: 4, page: 4, delta: 1 }), undefined);
});

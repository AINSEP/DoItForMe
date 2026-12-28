import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createRequire } from 'node:module';
import type PptxGenJS from 'pptxgenjs';
import { importPresentation } from '@jini-ai/office/slides';
import { openSlideDecks } from '../adapters/slides/store.js';
import { readPresentation } from '../adapters/slides/presentation-reader.js';

const PowerPoint = createRequire(import.meta.url)('pptxgenjs') as typeof PptxGenJS.default;
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const reference = 'LIB:00000000-0000-4000-8000-000000000001';

function open(t: test.TestContext) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const store = openSlideDecks({ db, changed: () => {} });
  const saved: string[] = [];
  const run = (bytes: Uint8Array) => importPresentation({ name: 'Plan.pptx', bytes, store, context: randomUUID(), port: {
    open: async () => ({ name: 'Plan.pptx', bytes }), read: readPresentation,
    savePictures: async (pictures) => pictures.map(({ mime }) => { saved.push(mime); return reference; }),
  } });
  return { store, saved, run };
}

test('a PowerPoint file opens as HTML slides with its text, notes and pictures', async (t) => {
  const deck = new PowerPoint();
  deck.layout = 'LAYOUT_16x9';
  const slide = deck.addSlide();
  slide.addText('Quarterly <revenue>', { x: 1, y: 1, w: 6, h: 1, fontSize: 30, color: '112233' });
  slide.addImage({ data: `data:image/png;base64,${png}`, x: 1, y: 3, w: 1, h: 1 });
  slide.addNotes('Say hello');
  const { store, saved, run } = open(t);

  const result = await run(new Uint8Array(await deck.write({ outputType: 'nodebuffer' }) as Buffer));

  assert.equal(result.title, 'Plan');
  const [first] = store.get({ id: result.id }).slides;
  assert.ok(first?.content.layout === 'html');
  assert.match(first.content.html, /Quarterly &(?:#60|lt);revenue/u);
  assert.match(first.content.html, /color:#112233/u);
  assert.ok(first.content.html.includes(`src="${reference}"`));
  assert.equal(first.content.notes, 'Say hello');
  assert.deepEqual(saved, ['image/png']);
});

test('a presentation that is too large is refused before any of its pictures are saved', async (t) => {
  const deck = new PowerPoint();
  const slide = deck.addSlide();
  slide.addImage({ data: `data:image/png;base64,${png}`, x: 1, y: 1, w: 1, h: 1 });
  slide.addText('x'.repeat(100_001), { x: 1, y: 3, w: 6, h: 1 });
  const { store, saved, run } = open(t);

  await assert.rejects(run(new Uint8Array(await deck.write({ outputType: 'nodebuffer' }) as Buffer)), /slide size limit/u);

  assert.deepEqual([saved, store.list()], [[], []]);
});

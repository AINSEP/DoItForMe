import assert from 'node:assert/strict';
import test from 'node:test';
import PptxGenJS from 'pptxgenjs';
import { readPresentation } from '../adapters/slides/pptx-import.js';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// The test loader wraps this package's default export; plain Node ESM does not.
const PowerPoint = (PptxGenJS.default ?? PptxGenJS) as typeof PptxGenJS.default;

async function presentation() {
  const deck = new PowerPoint();
  deck.layout = 'LAYOUT_16x9';
  const slide = deck.addSlide();
  slide.addText('Quarterly <revenue>', { x: 1, y: 1, w: 6, h: 1, fontSize: 30, color: '112233' });
  slide.addImage({ data: `data:image/png;base64,${png}`, x: 1, y: 3, w: 1, h: 1 });
  slide.addNotes('Say hello');
  return new Uint8Array(await deck.write({ outputType: 'nodebuffer' }) as Buffer);
}

test('a PowerPoint file opens as HTML slides with its text, notes and pictures', async () => {
  const saved: string[] = [];
  const reference = 'LIB:00000000-0000-4000-8000-000000000001';
  const result = await readPresentation({ file: { name: 'Plan.pptx', bytes: await presentation() },
    saveImages: async (images) => images.map(({ name, mime }) => { saved.push(`${name} ${mime}`); return reference; }) });
  assert.equal(result.title, 'Plan');
  assert.equal(result.slides.length, 1);
  const [slide] = result.slides;
  assert.ok(slide?.layout === 'html');
  assert.match(slide.html, /Quarterly &#60;revenue&#62;/u);
  assert.match(slide.html, /color:#112233/u);
  assert.ok(slide.html.includes(`<img src="${reference}"`));
  assert.equal(slide.notes, 'Say hello');
  assert.deepEqual(saved, ['Plan - picture 1.png image/png']);
});

test('a presentation that is too large is refused before any of its pictures are saved', async () => {
  const deck = new PowerPoint();
  const slide = deck.addSlide();
  slide.addImage({ data: `data:image/png;base64,${png}`, x: 1, y: 1, w: 1, h: 1 });
  slide.addText('x'.repeat(100_001), { x: 1, y: 3, w: 6, h: 1 });
  const bytes = new Uint8Array(await deck.write({ outputType: 'nodebuffer' }) as Buffer);
  let saves = 0;
  await assert.rejects(readPresentation({ file: { name: 'Big.pptx', bytes },
    saveImages: async () => { saves += 1; return []; } }), /too much content/u);
  assert.equal(saves, 0);
});

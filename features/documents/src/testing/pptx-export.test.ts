import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import type { SlideDeck } from '@difm/contracts';
import { createSlideRenderer } from '../adapters/slides/render.js';
import { createSlideCaptureDouble } from './index.js';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const deck = {
  id: 'deck', revision: 1, title: 'Plan', theme: 'paper', canUndo: false,
  slides: [{ id: 'slide', content: { title: 'Plan', notes: 'Say hello' } }],
} as unknown as SlideDeck;

test('a designed slide exports to PowerPoint with its text editable over the picture', async () => {
  const double = createSlideCaptureDouble({ png, pdf: new Uint8Array() });
  const renderer = createSlideRenderer({ open: async (input) => ({
    ...await double.open(input),
    separateText: async () => ({ pictureText: false, boxes: [{ x: 96, y: 96, w: 480, h: 60, align: 'left', runs: [{
      text: 'Quarterly revenue', font: 'Arial', size: 40, bold: true, italic: false, underline: false,
      color: '112233', alpha: 1, spacing: 0,
    }] }] }),
  }) });
  const file = await JSZip.loadAsync(await renderer.render(deck, async () => '<p>slide</p>', 'pptx', 0));
  const xml = await file.file('ppt/slides/slide1.xml')!.async('string');
  assert.match(xml, /<a:t>Quarterly revenue<\/a:t>/u);
  assert.match(xml, /<p:pic>/u);
  assert.equal(double.calls.filter((call) => call === 'close').length, 1);
});

for (const operation of ['load', 'separateText', 'captureScreenshot'] as const) {
  test(`a PowerPoint export stops with a clear message when ${operation} never answers`, async () => {
    const double = createSlideCaptureDouble({ png, pdf: new Uint8Array() });
    const renderer = createSlideRenderer({ timeoutMs: 20, open: async (input) => ({
      ...await double.open(input),
      separateText: async () => ({ pictureText: true, boxes: [] }),
      [operation]: () => new Promise<never>(() => {}),
    }) });
    await assert.rejects(renderer.render(deck, async () => '<p>slide</p>', 'pptx', 0), /took longer than 0\.02 seconds/u);
    assert.equal(double.calls.filter((call) => call === 'close').length, 1);
  });
}

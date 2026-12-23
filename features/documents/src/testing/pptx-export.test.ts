import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import type { SlideDeck } from '@difm/contracts';
import { slideTextScript } from '@jini-ai/office/slides/capture';
import { createElectronSlideCapture } from '@jini-ai/office/slides/capture-electron';
import { createSlideRenderer } from '@jini-ai/office/slides/pptx';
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

type Operation = 'load' | 'read-text' | 'screenshot';

/** A window whose chosen step never answers. */
function hangingWindow(operation: Operation, closed: string[]) {
  const never = () => new Promise<never>(() => {});
  return class {
    destroyed = false;
    debugger = { attach: () => {}, detach: () => {}, isAttached: () => false,
      sendCommand: () => operation === 'screenshot' ? never() : Promise.resolve({ data: png.toString('base64') }) };
    webContents = {
      debugger: this.debugger, setWindowOpenHandler: () => {}, on: () => {}, setZoomFactor: () => {},
      session: { setPermissionRequestHandler: () => {}, setPermissionCheckHandler: () => {}, webRequest: { onBeforeRequest: () => {} } },
      executeJavaScript: (code: string) => operation === 'read-text' && code === slideTextScript ? never() : Promise.resolve(true),
      printToPDF: never,
    };
    loadURL = () => operation === 'load' ? never() : Promise.resolve();
    setContentSize = () => {};
    isDestroyed = () => this.destroyed;
    destroy = () => { this.destroyed = true; closed.push('close'); };
  };
}

for (const operation of ['load', 'read-text', 'screenshot'] as const) {
  test(`a PowerPoint export stops with a clear message when ${operation} never answers`, async () => {
    const closed: string[] = [];
    const Window = hangingWindow(operation, closed) as unknown as Parameters<typeof createElectronSlideCapture>[0];
    const renderer = createSlideRenderer({ open: createElectronSlideCapture(Window, { timeoutMs: 20 }) });
    await assert.rejects(renderer.render(deck, async () => '<p>slide</p>', 'pptx', 0),
      { message: `Slide capture step "${operation}" on slide 1 timed out after 20 ms.` });
    assert.deepEqual(closed, ['close']);
  });
}

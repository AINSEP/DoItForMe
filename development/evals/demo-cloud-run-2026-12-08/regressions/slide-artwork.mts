import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { unzipSync } from 'fflate';
import type { SlideDeck } from '@difm/contracts';
import { openSlideCapture } from '../../../../apps/desktop/src/main/slides/render.ts';
import { bindSlideAssets } from '../../../../apps/desktop/src/main/slides/assets.ts';
import { createSlideDocuments } from '../../../../features/documents/src/adapters/slides/html.ts';
// The root package does not depend on the Slides engine, so this resolves it the way the documents feature does.
import { createSlideRenderer } from '../../../../features/documents/node_modules/@jini-ai/office/dist/slides/pptx.js';
import { buildFile } from '../../../../evals/lib/fixture-files.mjs';
import { chromiumPath } from './chromium.mjs';

function sampleSwatch(png: Uint8Array) {
  return [...execFileSync('ffmpeg', ['-loglevel', 'error', '-threads', '1', '-i', 'pipe:0', '-frames:v', '1',
    '-vf', 'format=rgb24,crop=1:1:100:100', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { input: png })];
}

test('the Chromium slide export raster preserves an opaque PNG swatch exactly', async () => {
  const scratch = await mkdtemp(path.join(os.tmpdir(), 'difm-demo-swatch-'));
  const source = path.join(scratch, 'fixture.png');
  const id = '22000000-0000-4000-8000-000000000020';
  const color = [174, 32, 42];
  try {
    const { b64 } = buildFile({ spec: { name: 'fixture.png', color } });
    await writeFile(source, Buffer.from(b64, 'base64'));
    const ports = { library: { get: ({ id: requested }: { id: string }) => requested === id ? { id, kind: 'image', mime: 'image/png' } : null },
      files: { blobPath: () => source } };
    const assets = bindSlideAssets(ports as unknown as Parameters<typeof bindSlideAssets>[0]);
    const bytes = await assets.image('LIB:' + id);
    if (chromiumPath) process.env.DIFM_CHROMIUM_PATH = chromiumPath;
    const capture = await openSlideCapture({ scale: 2 });
    try {
      const mime = bytes[0] === 0x89 ? 'image/png' : 'image/jpeg';
      await capture.load('<!doctype html><img style="width:240px;height:240px" src="data:' + mime + ';base64,' + Buffer.from(bytes).toString('base64') + '">');
      const png = (await capture.captureScreenshot({})).bytes;
      assert.deepEqual(sampleSwatch(png), color, 'the slide export raster must not perturb its original solid color');
    } finally {
      await capture.close();
    }
    const deck: SlideDeck = { id, revision: 1, title: 'Artwork', theme: 'paper', canUndo: false, slides: [{ id, content: {
      layout: 'html', title: 'Swatch', notes: '', section: '', footnote: '', chrome: false,
      html: `<img width="240" height="240" src="LIB:${id}" alt="Swatch">`,
    } }] };
    const documents = createSlideDocuments({ assets, compileCss: async () => '' });
    const pptx = await createSlideRenderer({ open: openSlideCapture }).render(deck, documents, 'pptx', 0);
    const raster = Object.entries(unzipSync(pptx)).filter(([name]) => /^ppt\/media\/.+\.png$/u.test(name));
    assert.equal(raster.length, 1);
    assert.deepEqual(sampleSwatch(raster[0]![1]), color, 'the embedded PPTX slide raster preserves the same exact RGB');
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

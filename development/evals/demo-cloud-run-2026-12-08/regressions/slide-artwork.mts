import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { openSlideCapture } from '../../../../apps/desktop/src/main/slides/render.ts';
import { bindSlideAssets } from '../../../../apps/desktop/src/main/slides/assets.ts';
import { buildFile } from '../../../../evals/lib/fixture-files.mjs';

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
    const bytes = await bindSlideAssets(ports as unknown as Parameters<typeof bindSlideAssets>[0]).image('LIB:' + id);
    process.env.DIFM_CHROMIUM_PATH ??= '/usr/bin/chromium';
    const capture = await openSlideCapture({ scale: 2 });
    try {
      const mime = bytes[0] === 0x89 ? 'image/png' : 'image/jpeg';
      await capture.load('<!doctype html><img style="width:240px;height:240px" src="data:' + mime + ';base64,' + Buffer.from(bytes).toString('base64') + '">');
      const png = (await capture.captureScreenshot({})).bytes;
      const rgb = execFileSync('ffmpeg', ['-loglevel', 'error', '-threads', '1', '-i', 'pipe:0', '-frames:v', '1',
        '-vf', 'format=rgb24,crop=1:1:100:100', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { input: png });
      assert.deepEqual([...rgb], color, 'the slide export raster must not perturb its original solid color');
    } finally {
      await capture.close();
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

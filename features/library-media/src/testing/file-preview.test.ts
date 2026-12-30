import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { bindFilePreview } from '../adapters/files/preview.js';

test('a small recording reaches the renderer as bytes and a large one does not', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'difm-preview-'));
  const filePath = path.join(directory, 'audio');
  await writeFile(filePath, new Uint8Array([1, 2, 3]));
  const items: Record<string, { mime: string; kind: string; size: number }> = {
    small: { mime: 'audio/wav', kind: 'file', size: 3 },
    large: { mime: 'audio/wav', kind: 'file', size: 32 * 1024 * 1024 + 1 },
    other: { mime: 'application/zip', kind: 'file', size: 3 },
  };
  const preview = bindFilePreview({
    service: { find: (key: string) => ({ libraryId: key }) },
    library: { get: ({ id }: { id: string }) => items[id] },
    files: { blobPath: () => filePath },
    raster: async () => { throw new Error('A recording is not rasterised.'); },
  } as unknown as Parameters<typeof bindFilePreview>[0]);
  try {
    assert.deepEqual(await preview('small'), { bytes: new Uint8Array([1, 2, 3]) });
    assert.deepEqual(await preview('large'), {});
    assert.deepEqual(await preview('other'), {});
  } finally { await rm(directory, { recursive: true, force: true }); }
});

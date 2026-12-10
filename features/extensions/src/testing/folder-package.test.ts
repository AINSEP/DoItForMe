import { test } from 'node:test';
import assert from 'node:assert/strict';
import yauzl from 'yauzl';
import { packageFolderFiles, zipFolder } from '../react/folder-package.ts';

const blob = (text: string) => new Blob([text]);

async function unzip(bytes: Uint8Array) {
  const zip = await (yauzl as unknown as { fromBufferPromise(buffer: Buffer, options?: object): Promise<{ eachEntry(): AsyncIterable<{ fileName: string; compressionMethod: number }>; openReadStreamPromise(entry: unknown): Promise<AsyncIterable<Buffer>>; close(): void }> })
    .fromBufferPromise(Buffer.from(bytes), { strictFileNames: true, validateEntrySizes: true });
  const out = new Map<string, string>();
  for await (const entry of zip.eachEntry()) {
    assert.equal(entry.compressionMethod, 0);
    const chunks: Buffer[] = [];
    for await (const chunk of await zip.openReadStreamPromise(entry)) chunks.push(chunk);
    out.set(entry.fileName, Buffer.concat(chunks).toString('utf8'));
  }
  zip.close();
  return out;
}

test('a chosen folder loses its own name and tooling folders', () => {
  const files = packageFolderFiles([
    { path: 'my-plugin/plugin.json', file: blob('{}') },
    { path: 'my-plugin/skills/a/SKILL.md', file: blob('# A') },
    { path: 'my-plugin/node_modules/x/index.js', file: blob('x') },
    { path: 'my-plugin/.git/HEAD', file: blob('ref') },
    { path: 'my-plugin/.DS_Store', file: blob('') },
  ]);
  assert.deepEqual(files.map(({ path }) => path), ['plugin.json', 'skills/a/SKILL.md']);
});

test('files already at the root keep their paths', () => {
  const files = packageFolderFiles([{ path: 'plugin.json', file: blob('{}') }, { path: 'docs/readme.md', file: blob('r') }]);
  assert.deepEqual(files.map(({ path }) => path), ['plugin.json', 'docs/readme.md']);
});

test('the folder ZIP round-trips through the same unzip library the installer uses', async () => {
  const bytes = await zipFolder([
    { path: 'plugin.json', file: blob('{"id":"demo"}') },
    { path: 'skills/día/SKILL.md', file: blob('# Hola') },
  ], { maxBytes: 1024 * 1024 });
  const files = await unzip(bytes);
  assert.deepEqual([...files], [['plugin.json', '{"id":"demo"}'], ['skills/día/SKILL.md', '# Hola']]);
});

test('a folder over the package limit is refused before upload', async () => {
  await assert.rejects(zipFolder([{ path: 'plugin.json', file: blob('x'.repeat(200)) }], { maxBytes: 100 }), /up to 32 MiB/u);
});

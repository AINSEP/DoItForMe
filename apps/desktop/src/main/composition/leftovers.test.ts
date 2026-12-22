import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { removeLeftoverWorkFolders } from './leftovers.ts';

test('startup removes only the working folders a crash left behind', async (t) => {
  const userData = await mkdtemp(path.join(tmpdir(), 'difm-leftovers-'));
  t.after(() => rm(userData, { recursive: true, force: true }));
  // A new profile has no runtimes folder yet.
  await removeLeftoverWorkFolders({ userData });
  for (const folder of ['chat-images-a1', 'computer-mcp-b2', 'library', 'plugin-runtimes/download-c3', 'plugin-runtimes/kept']) {
    await mkdir(path.join(userData, folder), { recursive: true });
    await writeFile(path.join(userData, folder, 'file'), 'x');
  }
  await writeFile(path.join(userData, 'chat-images-note.txt'), 'x');
  await removeLeftoverWorkFolders({ userData });
  assert.deepEqual((await readdir(userData)).sort(), ['chat-images-note.txt', 'library', 'plugin-runtimes']);
  assert.deepEqual(await readdir(path.join(userData, 'plugin-runtimes')), ['kept']);
});

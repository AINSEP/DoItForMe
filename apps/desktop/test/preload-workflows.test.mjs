import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const ipcRenderer = new EventEmitter();
const calls = [];
let bridge;

test.before(() => {
  const electron = require.resolve('electron');
  const prior = require.cache[electron];
  const contextBridge = { exposeInMainWorld(name, api) { if (name === 'difm') bridge = api; } };
  const webUtils = { getPathForFile: (file) => file.syntheticPath };
  ipcRenderer.invoke = async (...args) => { calls.push(args); return { imported: true }; };
  require.cache[electron] = { exports: { contextBridge, ipcRenderer, webUtils }, loaded: true };
  try { require('../src/preload/preload.cts'); }
  finally {
    if (prior) require.cache[electron] = prior;
    else delete require.cache[electron];
  }
});
test.beforeEach(() => { calls.length = 0; });

for (const area of ['library', 'files']) {
  test(area + ' rejects empty, oversized and partly nonlocal drops without importing any files', async () => {
    const local = { syntheticPath: 'draft.txt' };
    for (const files of [[], Array(21).fill(local), [local, { syntheticPath: '' }]]) {
      await assert.rejects(bridge[area].drop({ files }), /Drop/u);
    }
    assert.deepEqual(calls, []);
  });
}

test('dropping the same files on a task and a folder preserves order and routes to the chosen destination', async () => {
  const files = ['first.txt', 'second.txt'].map((syntheticPath) => ({ syntheticPath }));
  const filePaths = files.map((file) => file.syntheticPath);
  assert.deepEqual(await bridge.library.drop({ files, taskId: 'task' }), { imported: true });
  await bridge.files.drop({ files, folderId: 'folder' });
  assert.deepEqual(calls, [
    ['difm:library:drop', { filePaths, taskId: 'task' }],
    ['difm:files:drop', { paths: filePaths, folderId: 'folder' }],
  ]);
});

test('closing one chat stops its updates while another window still receives only the message frames', () => {
  const first = [];
  const second = [];
  const watch = (list) => bridge.chat.agUiIpc.onEvent({ listener: (...args) => list.push(args) });
  const close = watch(first);
  const finish = watch(second);
  const emit = (sequence) => ipcRenderer.emit('difm:chat:event', { sender: 'main' }, { sequence });
  emit(1);
  close();
  emit(2);
  finish();
  emit(3);
  assert.deepEqual(first, [[{ sequence: 1 }]]);
  assert.deepEqual(second, [[{ sequence: 1 }], [{ sequence: 2 }]]);
});

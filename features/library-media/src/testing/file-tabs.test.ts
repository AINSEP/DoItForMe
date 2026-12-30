import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filesHash, filesRoute, filesViewInput, maxOpenFiles } from '@difm/contracts/files';
import { neighborTab } from '../react/files/use-file-tabs.js';

const key = (n: number) => `library:00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('closing the shown tab moves to the next open file, then to the one before it', () => {
  const [a, b, c] = [key(1), key(2), key(3)];
  assert.equal(neighborTab([a, b, c], b, [a, c]), c);
  assert.equal(neighborTab([a, b, c], c, [a, b]), b);
  assert.equal(neighborTab([a, b, c], a, [c]), c);
  assert.equal(neighborTab([a], a, []), undefined);
});

test('the Add tab has its own address and is not mistaken for the viewer', () => {
  const hash = filesHash({ add: true });
  assert.equal(hash, '#/folders?tab=add');
  assert.equal(filesRoute(hash)?.add, true);
  assert.equal(filesRoute(hash)?.viewer, false);
  assert.equal(filesRoute(filesHash({ item: key(1), viewer: true }))?.add, false);
});

test('open file tabs are limited and must be file keys', () => {
  const open = (keys: string[]) => filesViewInput.safeParse({ openFiles: keys }).success;
  assert.equal(open(Array.from({ length: maxOpenFiles }, (_, i) => key(i))), true);
  assert.equal(open(Array.from({ length: maxOpenFiles + 1 }, (_, i) => key(i))), false);
  assert.equal(open(['not a file']), false);
});

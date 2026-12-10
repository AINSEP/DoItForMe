import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FileFolder } from '@difm/contracts/files';
import { matchFolders } from '../react/files/folder-match.js';

const folder = (id: string, name: string, parentId: string | null = null) => ({ id, name, parentId, created: 0, updated: 0 }) as unknown as FileFolder;
const folders = [folder('temp', 'Temp'), folder('receipts', 'Receipts', 'temp'), folder('tax', 'Taxes 2026'), folder('rec', 'Recipes')];

test('matches by name or path and puts the closest name first', () => {
  assert.deepEqual(matchFolders(folders, 'rec').map(({ path }) => path), ['Recipes', 'Temp / Receipts']);
  assert.deepEqual(matchFolders(folders, 'temp rec').map(({ path }) => path), ['Temp / Receipts']);
  assert.deepEqual(matchFolders(folders, 'TAXES').map(({ folder }) => folder.id), ['tax']);
});

test('an empty query lists every folder by path', () => {
  assert.deepEqual(matchFolders(folders, '  ').map(({ path }) => path), ['Recipes', 'Taxes 2026', 'Temp', 'Temp / Receipts']);
});

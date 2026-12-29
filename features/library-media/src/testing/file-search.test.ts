import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filesRoute, type FileEntry, type FileFolder } from '@difm/contracts/files';
import { locateFiles, searchFolders } from '../core/file-search.js';

const id = (index: number) => '00000000-0000-4000-8000-' + String(index).padStart(12, '0');
const archive: FileFolder = { id: id(1), name: 'Archive', parentId: null, created: 0, updated: 0 };
const current: FileFolder = { id: id(2), name: 'Current', parentId: archive.id, created: 0, updated: 0 };
const folders = [archive, current];

function file(index: number, name: string, options: Partial<FileEntry> = {}): FileEntry {
  return {
    key: 'library:' + id(index), id: id(index), type: 'library', name, kind: 'Text', preview: 'text', folderId: current.id,
    href: '#/files', app: '#/files', can: { rename: true, duplicate: true, delete: true }, ...options,
  };
}

test('file lookup ranks accented names and labels ahead of text and returns working viewer links', async () => {
  const named = file(3, 'Café menu.txt');
  const tagged = file(4, 'Schedule.txt', { tags: ['Cafe menu'] });
  const byText = file(5, 'Notes.txt');
  const media = file(6, 'Snapshot.png', { kind: 'Image', preview: 'image' });
  const readIds: string[] = [];
  const result = await locateFiles({ items: [tagged, named, byText, media, { ...named, folderId: archive.id }],
    folders, query: 'cafe menu', limit: 3, read: async ({ id }) => {
      readIds.push(id);
      return 'See the\nCAFE MENU for today.';
    } });
  assert.deepEqual(result.map(({ key, match, folder }) => [key, match, folder]), [
    [named.key, 'name', 'Archive/Current'], [tagged.key, 'label', 'Archive/Current'], [byText.key, 'content', 'Archive/Current'],
  ]);
  assert.deepEqual(readIds, [byText.id]);
  assert.equal(result[2]?.excerpt, 'See the CAFE MENU for today.');
  assert.deepEqual(filesRoute(result[0]!.href), { folder: current.id, item: named.key, viewer: true, add: false });
  assert.deepEqual(filesRoute(result[0]!.files), { folder: current.id, item: named.key, viewer: false, add: false });
});

test('file lookup stops reading additional batches when the requested result limit is reached', async () => {
  const files = [file(3, 'Skipped.txt'), file(4, 'Match.txt'), file(5, 'Absent.txt')];
  const reads: string[] = [];
  const result = await locateFiles({ items: files, folders, query: 'project agenda', limit: 1, read: async ({ name }) => {
    reads.push(name);
    return name === 'Match.txt' ? 'Project agenda\nTopics' : undefined;
  } });
  assert.deepEqual(reads, ['Absent.txt', 'Match.txt']);
  assert.deepEqual(result.map(({ name, match }) => [name, match]), [['Match.txt', 'content']]);
});

test('folder search respects scope, exact labels and the loose-files option before reading content', async () => {
  const named = file(3, 'Résumé.txt', { tags: ['Étage'] });
  const content = file(4, 'Text.txt', { tags: ['Étage'] });
  const differentLabel = file(5, 'Résumé.txt', { tags: ['Etage'] });
  const other = file(6, 'Résumé.txt', { folderId: archive.id, tags: ['Étage'] });
  const loose = file(7, 'Résumé.txt', { folderId: null, tags: ['Étage'] });
  const folder: FileFolder = { ...current, name: 'Résumé scans', tags: ['Étage'] };
  const snapshot = { folders: [archive, folder], items: [named, content, differentLabel, other, loose] };
  const readIds: string[] = [];
  const read = async ({ id }: FileEntry) => { readIds.push(id); return 'A RESUMÉ'; };
  const query = { query: 'resume', label: 'E\u0301TAGE' };

  const local = await searchFolders(snapshot, { ...query, folderId: current.id }, read);
  assert.deepEqual(local, { folders: [], items: [named, content] });

  const acrossFolders = await searchFolders(snapshot, query, read);
  assert.deepEqual(acrossFolders, { folders: [folder], items: [named, content, other] });

  const withLoose = await searchFolders(snapshot, { ...query, includeLoose: true }, read);
  assert.deepEqual(withLoose, { folders: [folder], items: [named, content, other, loose] });
  assert.deepEqual(readIds, [content.id, content.id, content.id]);
});

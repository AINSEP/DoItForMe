import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewFiles } from './package-install.ts';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { latestVersion, withoutDuplicateListings } from './search-index.ts';

test('review files put plugin.json first and never inline binary or oversized files', () => {
  const files = reviewFiles(new Map([
    ['src/b.js', Buffer.from('b()')],
    ['icon.png', Buffer.from([0x89, 0x50, 0x00, 0x47])],
    ['plugin.json', Buffer.from('{"id":"x"}')],
    ['big.txt', Buffer.alloc(300 * 1024, 'a')],
  ]));
  assert.deepEqual(files, [
    { relativePath: 'plugin.json', content: '{"id":"x"}' },
    { relativePath: 'big.txt', content: null, unavailableReason: 'Too large to preview' },
    { relativePath: 'icon.png', content: null, unavailableReason: 'Binary file' },
    { relativePath: 'src/b.js', content: 'b()' },
  ]);
});

test('a plugin listed by two catalogs shows once, and the installed copy wins', () => {
  const rows = [
    { id: 'ainsep', name: 'AINSEP in Browsers', status: 'enabled' as const },
    { id: 'ainsep-browser', name: 'AINSEP  in browsers', status: 'available' as const },
    { id: 'gmail', name: 'Gmail', status: 'available' as const },
  ];
  assert.deepEqual(withoutDuplicateListings(rows).map(({ id }) => id), ['ainsep', 'gmail']);
});

test('two available copies keep the first one in sort order', () => {
  const rows = [
    { id: 'a-tool', name: 'Tool', status: 'available' as const },
    { id: 'b-tool', name: 'Tool', status: 'available' as const },
  ];
  assert.deepEqual(withoutDuplicateListings(rows).map(({ id }) => id), ['a-tool']);
});

test('an installed plugin reports the shipped version only when it differs', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'difm-latest-'));
  try {
    writeFileSync(path.join(root, 'plugin.json'), JSON.stringify({ name: 'Tool', version: '1.2.0' }));
    const source = { root };
    assert.deepEqual(latestVersion({ record: { root: '/installed/tool' }, source, version: '1.0.0' }), { latestVersion: '1.2.0' });
    assert.deepEqual(latestVersion({ record: { root: '/installed/tool' }, source, version: '1.2.0' }), {});
    assert.deepEqual(latestVersion({ source, version: '1.0.0' }), {}, 'not installed: no update to offer');
    assert.deepEqual(latestVersion({ record: { root }, source, version: '1.0.0' }), {}, 'installed in place');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { readLibraryText } from '../adapters/text.js';

const report = 'Campaign\tClicks\nSpring\t12\n';
const littleEndian = () => Buffer.from(String.fromCharCode(0xfeff) + report, 'utf16le');

async function read(bytes: Uint8Array) {
  const item = { name: 'report.csv', mime: 'text/csv', size: bytes.length };
  return readLibraryText({
    item: item as Parameters<typeof readLibraryText>[0]['item'],
    files: { read: async () => bytes } as unknown as Parameters<typeof readLibraryText>[0]['files'],
    readExcerpt: async () => { throw new Error('A text file needs no extractor.'); },
    maxChars: 1_000,
  });
}

test('reads a UTF-16 export marked with a byte-order mark', async () => {
  assert.deepEqual(await read(littleEndian()), { text: report, truncated: false });
  assert.deepEqual(await read(littleEndian().swap16()), { text: report, truncated: false });
});

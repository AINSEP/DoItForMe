import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { bindWordReader } from '@difm/notes-office/adapters';

function bindWithoutHostProcess() {
  return bindWordReader({
    worker: 'unused',
    process: { fork: () => assert.fail('Legacy Word must use the Jini worker') },
  });
}

test('reads the whole legacy Word body with its original Unicode and line breaks', async () => {
  // MIT-licensed test11.doc from morungos/node-word-extractor at 18ddff5173046131a8ff6ee5321a91a5ea0e3010.
  const bytes = await readFile(new URL('./fixtures/legacy-word/bilingual.doc', import.meta.url));
  const text = await bindWithoutHostProcess()({ bytes, format: 'doc' });
  assert.equal(text, '这是一个用来测试nodejs解析Word文档.doccccc\nThis is a test for parsing the Word file in node.\n');
});

test('rejects legacy Word when the declared FAT sector count includes the header', async () => {
  const bytes = Buffer.alloc(1_024);
  Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(bytes);
  bytes.writeUInt16LE(9, 30);
  bytes.writeUInt16LE(6, 32);
  bytes.writeUInt32LE(2, 44);
  await assert.rejects(bindWithoutHostProcess()({ bytes, format: 'doc' }), /invalid OLE header or sector count/u);
});

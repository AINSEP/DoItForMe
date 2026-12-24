import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createNodePdf, createTextPdf } from '@jini-ai/office/pdf/pdfjs-node';
import { PDFDocument } from 'pdf-lib';

async function readPages(text: string) {
  const bytes = await createTextPdf(text);
  const doc = await PDFDocument.load(bytes);
  assert.deepEqual(doc.getPage(0).getSize(), { width: 612, height: 792 });
  const pages = doc.getPageIndices().map((index) => index + 1);
  const result = await createNodePdf().extractText({ bytes, pages });
  assert.equal(result.kind, 'ok');
  return result.value.map((page) => page.text.trim());
}

it('preserves Unicode and separates paragraphs across CRLF, LF and blank lines', async () => {
  assert.deepEqual(await readPages('Café  Ελληνικά\r\n\r\nNext paragraph\nLast paragraph'), [
    'Café Ελληνικά\nNext paragraph\nLast paragraph',
  ]);
});

it('wraps whole words and splits overlong words without losing characters', async () => {
  const words = Array.from({ length: 14 }, () => 'widewords').join(' ');
  const overlongWord = 'M'.repeat(130);
  const [page] = await readPages(words + '\n' + overlongWord);
  assert.ok(page);
  const lines = page.split('\n');
  assert.ok(lines.length >= 5);
  assert.ok(lines.slice(0, -3).every((line) => /^(widewords)( widewords)*$/u.test(line)));
  assert.equal(page.replace(/\s+/gu, ''), words.replaceAll(' ', '') + overlongWord);
});

it('counts blank lines towards pagination and carries the next line onto a new page', async () => {
  const text = ['First', ...Array.from({ length: 42 }, () => ''), 'Last on page one', 'First on page two'].join('\n');
  const pages = await readPages(text);
  assert.equal(pages.length, 2);
  assert.equal(pages[0]?.replace(/\s+/gu, ' '), 'First Last on page one');
  assert.equal(pages[1], 'First on page two');
});

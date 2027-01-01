import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, degrees } from 'pdf-lib';
import { createNodePdf } from '@jini-ai/office/pdf/pdfjs-node';
import { pdfSignatureFonts } from '@jini-ai/office/pdf';

const api = createNodePdf();
const at = '2025-02-01T00:00:00Z';
const mark = { id: 'first', kind: 'signature', signer: 'Example', required: true,
  page: 1, x: 0.1, y: 0.1, width: 0.4, height: 0.2, value: { kind: 'mark', appearanceId: 'a', at } };
const input = {
  certificate: { id: 'sample-record', sourceHash: '0'.repeat(64), finalizedAt: at },
  appearances: { a: { kind: 'type', font: pdfSignatureFonts[0], name: 'Example', initials: 'EX' } },
};

async function blank() {
  const doc = await PDFDocument.create();
  doc.addPage([400, 600]).setRotation(degrees(90));
  return doc.save();
}

test('a signed copy keeps the original rotation and adds a searchable certificate only to the copy', async () => {
  const bytes = await blank();
  const original = bytes.slice();
  const fields = [mark, { ...mark, id: 'name', kind: 'name', y: 0.4, value: { kind: 'text', text: 'Example', at } },
    { ...mark, id: 'optional', kind: 'date', y: 0.7, required: false, value: undefined }];
  const result = await api.signCopy({ ...input, bytes, fields, includeCertificate: true });
  assert.equal(result.kind, 'ok', result.message);
  assert.deepEqual(bytes, original);
  const copy = await PDFDocument.load(result.value);
  assert.equal(copy.getPageCount(), 2);
  assert.equal(copy.getPage(0).getRotation().angle, 90);
  const certificate = await api.extractText({ bytes: result.value, pages: [2] });
  assert.equal(certificate.kind, 'ok', certificate.message);
  assert.match(certificate.value[0].text, /sample-record/u);
  assert.match(certificate.value[0].text, /Unfilled/u);
});

for (const [reason, fields, message] of [
  ['no signature', [], /signature or initials/u],
  ['an unfinished required field', [mark, { ...mark, id: 'other', value: undefined }], /required/u],
  ['a missing page', [{ ...mark, page: 2 }], /outside/u],
  ['a mark crossing the page edge', [{ ...mark, x: 0.9 }], /outside/u],
  ['a lost appearance', [{ ...mark, value: { ...mark.value, appearanceId: 'lost' } }], /appearance/u],
]) {
  test('signing refuses ' + reason + ' and allows a corrected retry on the same input', async () => {
    const bytes = await blank();
    const result = await api.signCopy({ ...input, bytes, fields });
    assert.equal(result.kind, 'invalid-input');
    assert.match(result.message, message);
    const retry = await api.signCopy({ ...input, bytes, fields: [mark] });
    assert.equal(retry.kind, 'ok', retry.message);
    assert.equal((await PDFDocument.load(retry.value)).getPageCount(), 1);
  });
}

test('merging a damaged second PDF returns a failure and leaves the first available for editing', async () => {
  const bytes = await blank();
  const result = await api.merge({ files: [{ bytes }, { bytes: Uint8Array.of(1, 2) }] });
  assert.equal(result.kind, 'unsupported');
  assert.equal(result.reason, 'malformed');
  const upright = await api.rotate({ bytes, pages: [1], degrees: -90 });
  assert.equal(upright.kind, 'ok');
  assert.equal((await PDFDocument.load(upright.value)).getPage(0).getRotation().angle, 0);
});

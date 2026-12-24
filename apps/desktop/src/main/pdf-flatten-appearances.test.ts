import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createNodePdf } from '@jini-ai/office/pdf/pdfjs-node';
import { PDFDocument } from 'pdf-lib';

it('flattens field widgets while preserving unrelated page annotations and pages without annotations', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  doc.addPage();
  const field = doc.getForm().createTextField('Volunteer');
  field.addToPage(page, { x: 60, y: 600, width: 200, height: 24 });
  const link = doc.context.register(doc.context.obj({
    Type: 'Annot', Subtype: 'Link', Rect: [60, 500, 240, 525],
  }));
  page.node.addAnnot(link);

  const api = createNodePdf();
  const result = await api.fillForm({ bytes: await doc.save(), values: { Volunteer: 'River' }, flatten: true });
  assert.equal(result.kind, 'ok');
  const saved = await PDFDocument.load(result.value);
  assert.deepEqual(saved.getForm().getFields(), []);
  assert.equal(saved.getPageCount(), 2);
  const annotations = saved.getPage(0).node.Annots();
  assert.ok(annotations);
  assert.equal(annotations.size(), 1);
  assert.equal(annotations.get(0).toString(), link.toString());
  assert.equal(saved.getPage(1).node.Annots()?.size() ?? 0, 0);

  const text = await api.extractText({ bytes: result.value, pages: [1] });
  assert.equal(text.kind, 'ok');
  assert.equal(text.value[0]?.text, 'River');
});

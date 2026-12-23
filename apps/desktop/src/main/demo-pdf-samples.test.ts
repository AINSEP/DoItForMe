import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createNodePdf } from '@jini-ai/office/pdf/pdfjs-node';
import { PDFCheckBox, PDFDocument, PDFTextField } from 'pdf-lib';
import { pdfSamples } from '../../scripts/demo/files.ts';

let generated: ReturnType<typeof pdfSamples> | undefined;
async function sample(name: string) {
  const files = await (generated ??= pdfSamples());
  const match = files.find((file) => file.name === name);
  assert.ok(match, name);
  return match.bytes;
}

it('puts the tenant signature labels only on the final lease page', async () => {
  const bytes = await sample('Moonpool Studio Lease.pdf');
  const result = await createNodePdf().extractText({ bytes, pages: [1, 2, 3] });
  assert.equal(result.kind, 'ok');
  assert.deepEqual(result.value.map(({ page, text }) => [page, /Tenant signature/u.test(text)]), [
    [1, false], [2, false], [3, true],
  ]);
  assert.match(result.value[2]?.text ?? '', /Date/u);
  assert.deepEqual((await PDFDocument.load(bytes)).getForm().getFields(), []);
});

it('creates the access form with a checkbox on the availability page and text fields on the review page', async () => {
  const doc = await PDFDocument.load(await sample('Moonpool Volunteer Access Form.pdf'));
  const form = doc.getForm();
  assert.deepEqual(form.getFields().map((field) => field.getName()), [
    'VolunteerName', 'Email', 'PreferredShift', 'StepFree', 'ReviewerName',
  ]);
  assert.ok(form.getField('StepFree') instanceof PDFCheckBox);
  assert.ok(form.getField('ReviewerName') instanceof PDFTextField);
  assert.deepEqual(doc.getPages().map(({ node }) => node.Annots()?.size()), [2, 2, 1]);
});

it('uses only expense text fields for the two-page claim form', async () => {
  const doc = await PDFDocument.load(await sample('Lantern Expense Claim Form.pdf'));
  const fields = doc.getForm().getFields();
  assert.deepEqual(fields.map((field) => field.getName()), ['ClaimantName', 'ClaimAmount', 'ClaimReason']);
  assert.ok(fields.every((field) => field instanceof PDFTextField));
  assert.deepEqual(doc.getPages().map(({ node }) => node.Annots()?.size()), [2, 1]);
});

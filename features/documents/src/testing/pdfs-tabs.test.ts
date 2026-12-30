import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pdfsTabFromHash, pdfsTabHash } from '@difm/contracts';

test('the PDFs page opens on the list and only ?tab=add opens the drop zone', () => {
  assert.equal(pdfsTabFromHash('#/pdfs'), 'list');
  assert.equal(pdfsTabFromHash(pdfsTabHash('list')), 'list');
  assert.equal(pdfsTabFromHash(pdfsTabHash('add')), 'add');
  assert.equal(pdfsTabFromHash('#/pdfs?tab=address'), 'list');
});

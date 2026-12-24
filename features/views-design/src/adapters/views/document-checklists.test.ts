import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanDocument, readDocument } from './embedded-documents.ts';

/** The markup the Docs editor saves for one checklist item. */
const task = (checked: boolean, text: string, nested = '') => `<li data-type="taskItem" data-checked="${checked}"><label><input type="checkbox"${
  checked ? ' checked="checked"' : ''}><span></span></label><div><p>${text}</p>${nested}</div></li>`;
const tasks = (...items: string[]) => `<ul data-type="taskList">${items.join('')}</ul>`;
const text = (html: string) => readDocument({ kind: 'Document', html: cleanDocument(html) }).text;

test('doc.read shows whether each checklist item is ticked, nested ones included', () => {
  const html = `<h1>Trip</h1>${tasks(task(true, 'Book <strong>train</strong>', tasks(task(false, 'Pick seats', tasks(task(true, 'Window'))))), task(false, 'Pack'))}<p>End</p>`;
  assert.equal(text(html), 'Trip\n\n- [x] Book train\n  - [ ] Pick seats\n    - [x] Window\n- [ ] Pack\n\nEnd');
});

test('doc.read finds a checklist under a plain item and leaves the plain item unmarked', () => {
  const html = `<ul><li><p>Errands</p>${tasks(task(true, 'Post'))}</li><li><p>Other</p></li></ul>`;
  assert.equal(text(html), 'Errands\n  - [x] Post\nOther');
  assert.equal(text(`<blockquote>${tasks(task(false, 'Quoted'))}</blockquote>`), '- [ ] Quoted');
});

test('doc.read keeps a checklist item’s plain sub-list and plain lists as they were', () => {
  assert.equal(text(tasks(task(false, 'Buy', '<ul><li><p>Milk</p></li></ul>'))), '- [ ] Buy\n  Milk');
  assert.equal(text('<ul><li><p>One</p><ul><li><p>Two</p></li></ul></li><li><p>Three</p></li></ul><ol><li><p>Four</p></li></ol>'),
    'OneTwoThree\n\nFour');
});

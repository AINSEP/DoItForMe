import assert from 'node:assert/strict';
import { it } from 'node:test';
import { embeddedPatch } from '@difm/contracts';
import { cleanDocument, fromMarkdown, patchDocument, toMarkdown } from './embedded-documents.ts';

const unused = async () => assert.fail('Unexpected port call');

it('formats size, color, highlight and spacing on one typeface span', async () => {
  const { html } = await patchDocument({ kind: 'Document', html: '<p><span style="font-family: Arial">Plan</span></p>' },
    { op: 'doc.format', size: '18pt', color: '#cf3f49', highlight: '#fff09c', spacing: '1.5' }, unused);
  assert.equal(html.match(/<span/gu)?.length, 1);
  assert.match(html, /font-family: ?Arial/u);
  assert.match(html, /font-size: ?18pt/u);
  assert.match(html, /[; "]color: ?rgb\(207, 63, 73\)/u);
  assert.match(html, /<mark style="background-color: ?rgb\(255, 240, 156\)/u);
  assert.match(html, /line-height: ?1\.5/u);
});

it('keeps Markdown task lists as task lists', () => {
  const html = fromMarkdown('- [x] Sent\n- [ ] Filed');
  assert.match(html, /<ul data-type="taskList">/u);
  assert.match(html, /<li data-type="taskItem" data-checked="true">\s*Sent/u);
  assert.match(html, /<li data-type="taskItem" data-checked="false">\s*Filed/u);
});

it('keeps the checked state from Markdown to the document and back', () => {
  const saved = cleanDocument(fromMarkdown('- [x] Sent\n- [ ] Filed'));
  const markdown = toMarkdown(saved);
  assert.match(markdown, /- \[x\] Sent/u);
  assert.match(markdown, /- \[ \] Filed/u);
  assert.equal(cleanDocument(fromMarkdown(markdown)), saved);
});

it('keeps the checked state of a task item saved by the editor', () => {
  const saved = cleanDocument('<ul data-type="taskList"><li data-checked="true" data-type="taskItem">'
    + '<label><input type="checkbox" checked="checked"><span></span></label><div><p>Sent</p></div></li></ul>');
  assert.match(toMarkdown(saved), /- \[x\] Sent/u);
});

it('refuses a color the toolbar does not offer', () => {
  assert.equal(embeddedPatch.safeParse({ op: 'doc.format', color: '#123456' }).success, false);
  assert.equal(embeddedPatch.safeParse({ op: 'doc.format', highlight: '#fff09c' }).success, true);
});

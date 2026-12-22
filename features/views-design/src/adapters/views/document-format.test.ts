import assert from 'node:assert/strict';
import { it } from 'node:test';
import { fromMarkdown, patchDocument } from './embedded-documents.ts';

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

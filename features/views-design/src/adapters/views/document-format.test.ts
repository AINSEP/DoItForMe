import assert from 'node:assert/strict';
import { it } from 'node:test';
import mammoth from 'mammoth';
import { exportDocument } from './embedded-exports.ts';
import { embeddedPatch } from '@difm/contracts';
import { cleanDocument, fromMarkdown, patchDocument, readDocument, toMarkdown } from './embedded-documents.ts';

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

const editorItem = (checked: boolean, text: string, nested = '') => `<li data-checked="${checked}" data-type="taskItem">`
  + `<label><input type="checkbox"${checked ? ' checked="checked"' : ''}><span></span></label><div><p>${text}</p>${nested}</div></li>`;
const editorList = (...items: string[]) => `<ul data-type="taskList">${items.join('')}</ul>`;
const nestedTasks = editorList(editorItem(true, 'Parent', editorList(editorItem(false, 'Child'))));
const noImage = async () => undefined;

it('round trips the editor task markup with a nested list', () => {
  const markdown = toMarkdown(nestedTasks);
  assert.equal(markdown, '- [x] Parent\n  - [ ] Child');
  assert.equal(toMarkdown(fromMarkdown(markdown)), markdown);
});

it('shows ticks in doc.read text', () => {
  assert.equal(readDocument({ kind: 'Document', html: nestedTasks }).text, '- [x] Parent\n  - [ ] Child');
});

it('writes each task state once in Markdown and DOCX exports', async () => {
  const md = await exportDocument(nestedTasks, 'Tasks', 'md', noImage);
  assert.equal(new TextDecoder().decode(md.bytes), toMarkdown(nestedTasks));
  const docx = await exportDocument(fromMarkdown('- [x] Parent\n  - [ ] Child'), 'Tasks', 'docx', noImage);
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(docx.bytes) });
  assert.equal(value.match(/[\u2610\u2612]/gu)?.length, 2);
});

it('puts a fetched image at the top, after a section, or at the end', async () => {
  const image = 'data:image/png;base64,iVBORw0KGgo=';
  const html = '<h1>Plan</h1><p>One</p><h1>Notes</h1><p>Two</p>';
  const insert = async (afterSection?: number) => (await patchDocument({ kind: 'Document', html },
    { op: 'doc.insert_image', image, afterSection }, unused)).html;
  const tag = `<img src="${image}" alt="Image"`;
  assert.ok((await insert(0)).startsWith(tag));
  assert.ok((await insert(1)).includes(`<p>One</p>${tag}`));
  assert.ok((await insert()).includes(`<p>Two</p>${tag}`));
});

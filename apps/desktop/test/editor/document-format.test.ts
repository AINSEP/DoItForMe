import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import * as React from 'react';
import { ToolInputError } from '@jini-ai/core';
import { embeddedPatch, type EmbeddedPatch } from '@difm/contracts';
import { bindEmbeddedEditors, cleanDocument, patchDocument } from '@difm/views-design/adapters';
import { openEditorDom } from '../../src/renderer/editor-test-dom.ts';

const address = { id: '11111111-1111-4111-8111-111111111111' };
const unused = () => assert.fail('Unexpected port call');
const noImport = async () => {};

function documents(db: DatabaseSync) {
  return bindEmbeddedEditors({
    db, changed: () => {}, store: { get: unused, list: unused },
    files: { read: unused, validateDocx: unused },
    requireLibraryItem: unused, findLibraryItem: unused,
    officeDocuments: { openWorkbook: unused, emptyWorksheet: unused, originalWorkbook: unused },
    notes: { get: unused, update: unused, changed: unused, text: unused, image: unused },
    bindOfficeCatalog: () => ({
      block: () => ({ key: 'item', title: 'Item', component: 'Document' }),
      ensure: unused, get: unused, find: unused, touch: () => {}, request: unused, createDocument: unused,
    }),
  });
}

/** Applies each patch as a saved edit, then reads the document through a second, fresh editor store. */
async function savedAndReopened(test: TestContext, patches: EmbeddedPatch[]) {
  const db = new DatabaseSync(':memory:');
  test.after(() => db.close());
  const editors = documents(db);
  let revision = 1;
  for (const patch of patches) {
    revision = (await editors.execute({ address, revision, ai: false, patch: embeddedPatch.parse(patch) })).revision;
  }
  const { snapshot } = await documents(db).open(address);
  assert.equal(snapshot.kind, 'Document');
  return snapshot.kind === 'Document' ? snapshot.html : '';
}

/** The inline and paragraph styles around one run of text. */
function look(root: Element, text: string) {
  let element = Array.from(root.querySelectorAll('*')).filter((node) => node.textContent === text).at(-1) ?? null;
  assert.ok(element, text);
  let style = '';
  for (; element && element !== root; element = element.parentElement) style += (element.getAttribute('style') ?? '') + ';';
  return style.replace(/ /gu, '').toLowerCase();
}

function parsed(html: string, document: Document) {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  return holder;
}

const twoSections: EmbeddedPatch = { op: 'doc.insert', markdown: '# One\n\nFirst words\n\n# Two\n\nSecond words' };
const options = [
  [{ size: '18pt' }, /font-size:18pt/u],
  [{ color: '#245678' }, /color:(?:#245678|rgb\(36,86,120\))/u],
  [{ highlight: '#b7eacd' }, /background-color:(?:#b7eacd|rgb\(183,234,205\))/u],
  [{ spacing: '1.5' }, /line-height:1\.5/u],
] as const;

it('formats size, color, highlight and line spacing on a whole document and on one section', async (test) => {
  const { document } = await openEditorDom(test);
  for (const [option, expected] of options) {
    const whole = parsed(await savedAndReopened(test, [twoSections, { op: 'doc.format', ...option }]), document);
    assert.match(look(whole, 'First words'), expected);
    assert.match(look(whole, 'Second words'), expected);
    const one = parsed(await savedAndReopened(test, [twoSections, { op: 'doc.format', section: 2, ...option }]), document);
    assert.doesNotMatch(look(one, 'First words'), expected);
    assert.match(look(one, 'Second words'), expected);
  }
});

it('keeps a font, a size and a color set one after another, saved, reopened and in the editor', async (test) => {
  const html = await savedAndReopened(test, [twoSections, { op: 'doc.format', font: 'Georgia' }, { op: 'doc.format', size: '18pt' },
    { op: 'doc.format', color: '#245678' }]);
  const { document, root } = await openEditorDom(test);
  const kept = (value: string) => {
    for (const part of [/font-family:["']?georgia/u, /font-size:18pt/u, /(?<!-)color:(?:#245678|rgb\(36,86,120\))/u]) {
      assert.match(look(parsed(value, document), 'First words'), part);
    }
  };
  kept(html);
  const { WordProcessor } = await import('@jini-ai/office/docs/tiptap');
  const handle = React.createRef<{ read(): { html: string } }>();
  await React.act(async () => root.render(React.createElement(WordProcessor, {
    html, label: 'Saved', Glyph: () => null, handle: handle as never, onChange: () => {}, onSelection: () => {},
  })));
  kept(cleanDocument(handle.current!.read().html));
});

it('removes a color and a highlight with "none"', async (test) => {
  const html = await savedAndReopened(test, [twoSections, { op: 'doc.format', color: 'red', highlight: '#ff0' },
    { op: 'doc.format', color: 'none', highlight: 'none' }]);
  assert.doesNotMatch(html, /color|<mark/u);
});

it('refuses a value documents do not allow as an input error that names it', async () => {
  const content = { kind: 'Document', html: '<p>Words</p>' } as const;
  for (const [field, value] of [['size', 'huge'], ['color', 'url(x)'], ['highlight', 'yellow']] as const) {
    await assert.rejects(patchDocument(content, { op: 'doc.format', [field]: value }, noImport),
      (error: unknown) => error instanceof ToolInputError && error.message.includes(`${field} "${value}"`));
  }
  assert.throws(() => embeddedPatch.parse({ op: 'doc.format', spacing: '3' }));
});

it('keeps one run around text with & and <, so a note saved as Markdown stays readable', async () => {
  const { html } = await patchDocument({ kind: 'Document', html: '<p>R&amp;D &lt; 5</p>' }, { op: 'doc.format', bold: true }, noImport);
  assert.equal(html, '<p><strong>R&amp;D &lt; 5</strong></p>');
});

it('keeps a library image when text beside it is replaced', async () => {
  const image = '<span data-library-image="library-image:x" aria-label="Map"></span>';
  const { html } = await patchDocument({ kind: 'Document', html: `<p>${image}old</p>` }, { op: 'doc.replace_text', find: 'old', replace: 'new' }, noImport);
  assert.equal(html, `<p>${image}new</p>`);
});

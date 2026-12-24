import assert from 'node:assert/strict';
import { it } from 'node:test';
import * as React from 'react';
import { strToU8, zipSync } from 'fflate';
import { cleanDocument, importDocx } from '@difm/views-design/adapters';
import { openEditorDom } from '../../src/renderer/editor-test-dom.ts';

const main = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006';
const xml = (body: string) => strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + body);
const run = (text: string, properties = '') => `<w:r>${properties && `<w:rPr>${properties}</w:rPr>`}<w:t>${text}</w:t></w:r>`;
const paragraph = (runs: string, style?: string) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${runs}</w:p>`;
const face = (font: string, halfPoints: number) => `<w:rFonts w:ascii="${font}" w:hAnsi="${font}"/><w:sz w:val="${halfPoints}"/>`;
const style = (id: string) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${id}"/></w:style>`;

/** A made-up file as Word writes one: two fonts, two sizes, Word's Title and Subtitle styles, and underline. */
function wordFile() {
  const body = paragraph(run('Made-up title'), 'Title') + paragraph(run('Made-up subtitle'), 'Subtitle')
    + paragraph(run('Georgia words', face('Georgia', 28)) + run('Courier words', face('Courier New', 36)) + run('Lined words', '<w:u w:val="single"/>'));
  return Buffer.from(zipSync({
    '[Content_Types].xml': xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'),
    '_rels/.rels': xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + `<Relationship Id="rId1" Type="${office}/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
    'word/_rels/document.xml.rels': xml('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + `<Relationship Id="rId1" Type="${office}/relationships/styles" Target="styles.xml"/></Relationships>`),
    'word/styles.xml': xml(`<w:styles xmlns:w="${main}">${style('Title')}${style('Subtitle')}</w:styles>`),
    'word/document.xml': xml(`<w:document xmlns:w="${main}"><w:body>${body}<w:sectPr/></w:body></w:document>`),
  }));
}

/** The text's element in the document, with the styles of everything around it up to its paragraph. */
function look(root: Element, text: string) {
  const all = Array.from(root.querySelectorAll<HTMLElement>('*')).filter((node) => node.textContent === text);
  let element: HTMLElement | null = all.at(-1) ?? null;
  assert.ok(element, text);
  const seen: { tags: string[]; style: string; paragraph?: string } = { tags: [], style: '' };
  for (; element && element !== root; element = element.parentElement) {
    seen.tags.push(element.localName);
    seen.style += element.getAttribute('style') ?? '';
    seen.paragraph ||= element.getAttribute('data-paragraph-style') ?? undefined;
  }
  return seen;
}

function assertKept(root: Element) {
  assert.match(look(root, 'Georgia words').style, /font-family: ?['"]?Georgia.*font-size: ?14pt|font-size: ?14pt.*font-family: ?['"]?Georgia/u);
  assert.match(look(root, 'Courier words').style, /font-family: ?['"]?Courier New.*font-size: ?18pt|font-size: ?18pt.*font-family: ?['"]?Courier New/u);
  assert.ok(look(root, 'Lined words').tags.includes('u'));
  for (const [text, name] of [['Made-up title', 'title'], ['Made-up subtitle', 'subtitle']] as const) {
    const kept = look(root, text);
    assert.ok(kept.paragraph === name || kept.tags.includes(name === 'title' ? 'h1' : 'h2'), `${name}: ${JSON.stringify(kept)}`);
  }
}

it('keeps fonts, sizes, Title, Subtitle and underline from a Word file, also once the editor has it', async (test) => {
  const html = await importDocx(wordFile(), async () => {});
  const { document, root } = await openEditorDom(test);
  const holder = document.createElement('div');
  holder.innerHTML = html;
  assertKept(holder);
  const { WordProcessor } = await import('@jini-ai/office/docs/tiptap');
  const handle = React.createRef<{ read(): { html: string } }>();
  await React.act(async () => root.render(React.createElement(WordProcessor, {
    html, label: 'Imported', Glyph: () => null, handle: handle as never, onChange: () => {}, onSelection: () => {},
  })));
  holder.innerHTML = cleanDocument(handle.current!.read().html);
  assertKept(holder);
});

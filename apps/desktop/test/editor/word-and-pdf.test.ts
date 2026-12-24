import assert from 'node:assert/strict';
import { it } from 'node:test';
import * as React from 'react';
import { strFromU8, unzipSync } from 'fflate';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { cleanDocument, exportDocument, importDocx } from '@difm/views-design/adapters';
import { openEditorDom } from '../../src/renderer/editor-test-dom.ts';
import { savedReport } from './saved-documents.fixture.ts';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpMIQAAAABJRU5ErkJggg==';
const load = async () => png;
const words = ['Spring plan', 'Planting', 'Runner', 'Dig', 'Buy seeds', 'Water', 'Crop', 'Kale', 'Seed list', 'Write to us', 'Commented', 'Left', 'Right', 'Contents list entry', 'Quoted', 'sow --depth 2'];

async function wordParts(html: string) {
  const bytes = Buffer.from((await exportDocument(html, 'Report', 'docx', load)).bytes);
  const zip = unzipSync(bytes);
  const part = (name: string) => zip[name] ? strFromU8(zip[name]) : '';
  const text = (name: string) => [...part(name).matchAll(/<(?:w:)?t(?: [^>]*)?>([^<]*)</gu)].map((match) => match[1]).join('');
  const main = part('word/document.xml');
  return { bytes, main, text: text('word/document.xml'), header: text('word/header1.xml'), footer: text('word/footer1.xml'),
    links: [...part('word/_rels/document.xml.rels').matchAll(/Target="([^"]*)" TargetMode="External"/gu)].map((match) => match[1]!),
    tables: main.match(/<w:tbl>/gu)?.length, images: main.match(/<w:drawing>/gu)?.length };
}

it('keeps text, links, images, tables, checklists and page setup in Word', async () => {
  const word = await wordParts(savedReport);
  for (const part of words) assert.ok(word.text.includes(part), part);
  assert.ok(word.text.includes('☒ Buy seeds') && word.text.includes('☐ Water'));
  for (const link of ['https://example.com/seeds', 'mailto:club@example.com']) assert.ok(word.links.includes(link), link);
  assert.deepEqual([word.tables, word.images], [1, 2]);
  assert.match(word.main, /<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/u);
  assert.match(word.main, /<w:pgMar w:top="1480" w:right="1480" w:bottom="1480" w:left="1480"/u);
  assert.deepEqual([word.header, word.footer], ['Made-up garden club', 'Page footer']);
});

it('keeps the text, links, page size, header and footer in PDF', async () => {
  const { bytes } = await exportDocument(savedReport, 'Report', 'pdf', load);
  const pdf = await getDocument({ data: new Uint8Array(bytes) }).promise;
  let text = '';
  const links: string[] = [];
  for (let index = 1; index <= pdf.numPages; index++) {
    const page = await pdf.getPage(index);
    text += (await page.getTextContent()).items.map((item) => 'str' in item ? item.str : '').join(' ');
    links.push(...(await page.getAnnotations()).map((note) => String(note.url)));
    assert.deepEqual(page.view.map(Math.round), [0, 0, 842, 595]);
  }
  for (const part of [...words, 'Made-up garden club', 'Page footer']) assert.ok(text.replaceAll(/\s+/gu, ' ').includes(part), part);
  for (const link of ['https://example.com/seeds', 'mailto:club@example.com']) assert.ok(links.includes(link), link);
});

it('removes unsafe links from Word and PDF', async () => {
  const unsafe = cleanDocument('<p><a href="javascript:alert(1)">One</a> <a href="file:///etc/hosts">Two</a> <a href="data:text/html,x">Three</a></p>');
  assert.doesNotMatch(unsafe, /href/u);
  const raw = '<p><a href="javascript:alert(1)">One</a> <a href="file:///etc/hosts">Two</a></p>';
  // A link that lost its address is left as an empty target, which opens nothing.
  assert.deepEqual((await wordParts(raw)).links.filter(Boolean), []);
  const { bytes } = await exportDocument(raw, 'Report', 'pdf', load);
  const pdf = await getDocument({ data: new Uint8Array(bytes) }).promise;
  assert.deepEqual((await (await pdf.getPage(1)).getAnnotations()).filter((note) => note.url), []);
});

it('loses nothing kept today when a Word file is imported, edited and exported again', async (test) => {
  const first = await wordParts(savedReport);
  const imported = await importDocx(first.bytes, async () => {});
  const { root } = await openEditorDom(test);
  const { WordProcessor } = await import('@jini-ai/office/docs/tiptap');
  const handle = React.createRef<{ read(): { html: string } }>();
  await React.act(async () => root.render(React.createElement(WordProcessor, {
    html: imported, label: 'Imported', Glyph: () => null, handle: handle as never, onChange: () => {}, onSelection: () => {},
  })));
  const again = await wordParts(cleanDocument(handle.current!.read().html));
  for (const part of words) assert.ok(again.text.includes(part), part);
  for (const link of ['https://example.com/seeds', 'mailto:club@example.com']) assert.ok(again.links.includes(link), link);
  assert.deepEqual([again.tables, again.images, again.header, again.footer], [first.tables, first.images, first.header, first.footer]);
  assert.equal(again.main.match(/<w:pg(?:Sz|Mar)[^>]*>/gu)?.join(), first.main.match(/<w:pg(?:Sz|Mar)[^>]*>/gu)?.join());
});

const region = (name: 'header' | 'footer', lines: string[]) => `<div data-page-region="${name}">${lines.map((line) => `<p>${line}</p>`).join('')}</div>`;
const headerLines = ['Orchard club', 'Members only'];
const footerLines = ['Printed for Tuesday', 'Please recycle'];
const longForm = [
  region('header', headerLines),
  '<nav data-document-contents="true" aria-label="Table of contents"><p>Contents entry one</p><p>Contents entry two</p></nav>',
  '<section data-columns="2"><p>First column words</p><p>Second column words</p></section>',
  '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Ticked task</p></li><li data-type="taskItem" data-checked="false"><p>Open task</p></li></ul>',
  region('footer', footerLines),
].join('');
const longFormWords = ['Contents entry one', 'Contents entry two', 'First column words', 'Second column words', 'Ticked task', 'Open task'];

async function pdfText(html: string) {
  const { bytes } = await exportDocument(html, 'Report', 'pdf', load);
  const pdf = await getDocument({ data: new Uint8Array(bytes) }).promise;
  let text = '';
  for (let index = 1; index <= pdf.numPages; index++) {
    text += (await (await pdf.getPage(index)).getTextContent()).items.map((item) => 'str' in item ? item.str : '').join(' ') + ' ';
  }
  return text.replaceAll(/\s+/gu, ' ');
}

const bothRegions = async (word: Awaited<ReturnType<typeof wordParts>>) => {
  for (const line of headerLines) assert.ok(word.header.includes(line) && !word.text.includes(line), `header: ${line}`);
  for (const line of footerLines) assert.ok(word.footer.includes(line) && !word.text.includes(line), `footer: ${line}`);
};

it('keeps columns, contents, two-line header and footer and ticks in Word and PDF files', async () => {
  const word = await wordParts(longForm);
  for (const part of longFormWords) assert.ok(word.text.includes(part), part);
  assert.ok(word.text.includes('☒ Ticked task') && word.text.includes('☐ Open task'), word.text);
  await bothRegions(word);
  const printed = await pdfText(longForm);
  for (const part of [...longFormWords, ...headerLines, ...footerLines]) assert.ok(printed.includes(part), part);
  assert.match(printed, /(?:☒|\[x\]) ?Ticked task/iu);
  assert.match(printed, /(?:☐|\[ \]) ?Open task/u);
});

it('keeps a two-line header and footer in their places through a Word import and the editor', async (test) => {
  const imported = await importDocx((await wordParts(longForm)).bytes, async () => {});
  const { root } = await openEditorDom(test);
  const { WordProcessor } = await import('@jini-ai/office/docs/tiptap');
  const handle = React.createRef<{ read(): { html: string } }>();
  await React.act(async () => root.render(React.createElement(WordProcessor, {
    html: imported, label: 'Imported', Glyph: () => null, handle: handle as never, onChange: () => {}, onSelection: () => {},
  })));
  await bothRegions(await wordParts(cleanDocument(handle.current!.read().html)));
});

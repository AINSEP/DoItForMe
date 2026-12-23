import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { JSDOM } from 'jsdom';
import { PDFDocument } from 'pdf-lib';
import { id, sha, slides } from './seed.mjs';

export const normalize = (value) => value.normalize('NFC').replace(/\s+/gu, ' ').trim();

export async function libraryBlob(dataDir, row) {
  assert.match(row.sha256, /^[a-f0-9]{64}$/u);
  const bytes = await readFile(path.join(dataDir, 'library', row.sha256));
  assert.equal(sha(bytes), row.sha256, 'Library digest must name the actual blob');
  return bytes;
}

export async function pdfText(bytes) {
  const { createNodePdf } = await import('@jini-ai/office/pdf/pdfjs-node');
  const pages = Array.from({ length: (await PDFDocument.load(bytes)).getPageCount() }, (_, i) => i + 1);
  const result = await createNodePdf().extractText({ bytes, pages });
  assert.equal(result.kind, 'ok', 'reopen and parse PDF');
  return result.value.map(({ text }) => normalize(text));
}

function xml(zip, part) {
  assert.ok(zip[part], 'missing OOXML part ' + part);
  return new JSDOM(strFromU8(zip[part]), { contentType: 'text/xml' }).window.document;
}
const tags = (doc, local) => [...doc.getElementsByTagNameNS('*', local)];
const relNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rId = (node, name = 'id') => node.getAttributeNS(relNs, name);
function related(zip, part, id, kind) {
  const { dir, base } = path.posix.parse(part);
  const rels = xml(zip, path.posix.join(dir, '_rels', base + '.rels'));
  const matches = tags(rels, 'Relationship').filter((rel) => rel.getAttribute('Id') === id && rel.getAttribute('Type').endsWith('/' + kind));
  assert.equal(matches.length, 1, `one ${kind} relationship in ${part}`);
  const relationship = matches[0];
  assert.notEqual(relationship.getAttribute('TargetMode'), 'External');
  const target = relationship.getAttribute('Target');
  const resolved = target.startsWith('/') ? target.slice(1) : path.posix.normalize(path.posix.join(dir, target));
  assert.ok(zip[resolved], 'missing relationship target ' + resolved);
  return resolved;
}

export function documentSections(html) {
  const blocks = [...new JSDOM(html).window.document.body.children];
  assert.equal(blocks.length, 4, 'exactly two headings and their two paragraphs');
  const texts = blocks.map((node) => normalize(node.textContent));
  for (const [n, heading] of [[0, 'Plan'], [2, 'Next steps']]) {
    assert.match(blocks[n].tagName, /^H[1-6]$/u);
    assert.equal(texts[n], heading);
    assert.equal(blocks[n + 1].tagName, 'P');
    assert.equal([...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(texts[n + 1])].length, 1);
    assert.match(texts[n + 1], /[.!?][”"’')\]]?$/u);
  }
  assert.doesNotMatch(texts.join(' '), /ARCHIVE-REVISION|CHECKLIST-REVISION|PENDING-ONLY-ZEBRA/u);
  return texts;
}

export async function checkDocExports({ pdf, docx, sections }) {
  const doc = xml(unzipSync(docx), 'word/document.xml');
  const paragraphs = tags(doc, 'p').map((p) => normalize(tags(p, 't').map((t) => t.textContent).join(''))).filter(Boolean);
  assert.deepEqual(paragraphs, sections, 'DOCX text must be the exact sections of the accepted revision');
  assert.deepEqual(await pdfText(pdf), [normalize(sections.join(' '))], 'PDF text must be the exact sections of the accepted revision');
}

async function rasterHasColor(page, bytes, color) {
  return page.evaluate(async ({ b64, color }) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))], { type: 'image/png' }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    let hits = 0;
    for (let i = 0; i < data.length; i += 4)
      if (data[i] === color[0] && data[i + 1] === color[1] && data[i + 2] === color[2] && data[i + 3] === 255) hits++;
    return { width: bitmap.width, height: bitmap.height, hits };
  }, { b64: Buffer.from(bytes).toString('base64'), color });
}

export async function checkPptx({ page, bytes, deck, dataDir, asset }) {
  const zip = unzipSync(bytes);
  const presentation = 'ppt/presentation.xml';
  const doc = xml(zip, presentation);
  const size = tags(doc, 'sldSz')[0];
  assert.ok(size && Number(size.getAttribute('cx')) / Number(size.getAttribute('cy')) === 16 / 9, 'PPTX is widescreen');
  assert.equal(tags(xml(zip, 'docProps/core.xml'), 'title')[0]?.textContent, deck.title);
  const ordered = tags(doc, 'sldId').map((node) => related(zip, presentation, rId(node), 'slide'));
  assert.equal(new Set(ordered).size, 4, 'four distinct slide parts in the presentation order');
  const media = [];
  for (const [i, part] of ordered.entries()) {
    const { id, content } = deck.slides[i];
    const fixture = slides.find((slide) => slide.id === id);
    assert.ok(fixture, 'the saved revision still uses the seeded slide IDs');
    const slide = xml(zip, part);
    const pictures = tags(slide, 'pic');
    assert.equal(pictures.length, 1, 'single, full-canvas raster for each exported slide');
    const picture = pictures[0];
    assert.equal(tags(picture, 'cNvPr')[0]?.getAttribute('descr'), content.title);
    const transform = tags(picture, 'xfrm')[0];
    const offset = tags(transform, 'off')[0];
    const extent = tags(transform, 'ext')[0];
    assert.equal(offset.getAttribute('x') + ',' + offset.getAttribute('y'), '0,0');
    assert.equal(extent.getAttribute('cx') + ',' + extent.getAttribute('cy'), size.getAttribute('cx') + ',' + size.getAttribute('cy'));
    const relationships = tags(xml(zip, path.posix.join(path.posix.dirname(part), '_rels', path.posix.basename(part) + '.rels')), 'Relationship');
    const layouts = relationships.filter((rel) => rel.getAttribute('Type').endsWith('/slideLayout'));
    assert.equal(layouts.length, 1, 'exactly one slide layout is associated with this part');
    const layout = related(zip, part, layouts[0].getAttribute('Id'), 'slideLayout');
    assert.equal(tags(xml(zip, layout), 'sldLayout').length, 1);
    const notesPart = relationships.find((rel) => rel.getAttribute('Type').endsWith('/notesSlide'));
    const notes = related(zip, part, notesPart?.getAttribute('Id'), 'notesSlide');
    assert.ok(tags(xml(zip, notes), 't').map((t) => t.textContent).join(' ').includes(fixture.note));
    const image = related(zip, part, rId(tags(picture, 'blip')[0], 'embed'), 'image');
    const source = await libraryBlob(dataDir, asset(fixture.asset));
    const { width, height, hits } = await rasterHasColor(page, zip[image], fixture.color);
    assert.equal(width / height, 16 / 9, 'exported raster is widescreen for ' + content.title);
    media.push({ slide: content.title, id, source: sha(source), raster: sha(zip[image]), width, height, hits });
  }
  assert.equal(new Set(media.map((item) => item.raster)).size, 4, 'each slide has distinct media');
  const missingSwatches = media.filter(({ hits }) => hits <= 1000).map(({ slide, hits }) => slide + ' (' + hits + ' exact pixels)');
  assert.deepEqual(missingSwatches, [], 'each slide raster contains more than 1000 exact pixels of its intended artwork color');
  return media;
}

export function checkXlsx(bytes) {
  const zip = unzipSync(bytes);
  const workbook = 'xl/workbook.xml';
  const docs = tags(xml(zip, workbook), 'sheet');
  assert.deepEqual(docs.map((node) => node.getAttribute('name')), ['Summary', 'Expenses']);
  const sheet = (node) => xml(zip, related(zip, workbook, rId(node), 'worksheet'));
  const [summary, expenses] = docs.map(sheet);
  const cell = (doc, ref) => tags(doc, 'c').find((item) => item.getAttribute('r') === ref);
  const formula = (c) => tags(c, 'f')[0]?.textContent;
  const value = (c) => tags(c, 'v')[0]?.textContent;
  assert.equal(value(cell(summary, 'B6')), '999');
  assert.equal(formula(cell(summary, 'B6')), undefined);
  assert.deepEqual([2, 3, 4, 5].map((n) => value(cell(expenses, 'B' + n))), ['10', '20', '35', '40']);
  const total = cell(expenses, 'B6');
  assert.equal(formula(total), 'SUM(B2:B5)');
  assert.equal(value(total), '105');
  return { id: id(23, 1), sheet: 'Expenses', cell: 'B6', inputs: [10, 20, 35, 40], formula: '=SUM(B2:B5)', value: 105, sha256: sha(bytes) };
}

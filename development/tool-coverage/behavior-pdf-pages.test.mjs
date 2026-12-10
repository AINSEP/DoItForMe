import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { after, before } from 'node:test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
let fixture;
before(async () => { fixture = await createFixture(); });
after(async () => { await fixture?.close(); });

const call = (turn, command, input) => turn.call('execute_delegated_tool', { toolId: command, input });

function sqlite(sql, ...params) {
  const db = new DatabaseSync(join(fixture.host.profile, 'app.db'), { readOnly: true, timeout: 5000 });
  try { return db.prepare(sql).get(...params); }
  finally { db.close(); }
}
const libraryRow = (id) => sqlite('SELECT name, sha256, source FROM library_items WHERE id=?', id);
const libraryBytes = (id) => readFile(join(fixture.host.profile, 'library', libraryRow(id).sha256));

// The shared fixture parses JSON receipts, while the MCP wire sends image replies
// as native content blocks. Read the exact call's wire reply left by the fixture engine.
async function capture(turn, command, input) {
  const request = { toolId: command, input };
  try { await turn.call('execute_delegated_tool', request); }
  catch (error) { if (!(error instanceof SyntaxError)) throw error; }
  const root = dirname(fixture.host.profile);
  for (const dir of await readdir(root, { withFileTypes: true })) {
    if (!dir.isDirectory() || !/^[a-f0-9-]{36}$/u.test(dir.name)) continue;
    const path = join(root, dir.name);
    for (const name of (await readdir(path)).filter((file) => /^\d+-call\.json$/u.test(file))) {
      const args = JSON.parse(await readFile(join(path, name), 'utf8'));
      if (args.name !== 'execute_delegated_tool' || !isDeepStrictEqual(args.arguments, request)) continue;
      const { result, error } = JSON.parse(await readFile(join(path, name.replace('-call', '-result')), 'utf8'));
      assert(!error, error);
      assert(!result.isError, JSON.stringify(result.content));
      return result.content;
    }
  }
  assert.fail('No wire response for ' + command);
}

async function drop(name, bytes) {
  return fixture.page.evaluate(async ({ name, bytes }) => {
    const library = window.difm.library;
    const file = new File([new Uint8Array(bytes)], name, { type: 'application/pdf' });
    const dropped = await library.drop({ files: [file] });
    if (dropped.imported !== 1) throw new Error('Could not import ' + name);
    const { items } = await library.request({ type: 'list', filter: { query: name } });
    const { id } = items.find((item) => item.name === name);
    await library.request({ type: 'share', id, shared: true });
    return id;
  }, { name, bytes: [...Buffer.from(bytes)] });
}

async function textPage(doc, text) {
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([612, 792]).drawText(text, { x: 64, y: 700, size: 22, font });
}

// Page 1 is a picture of printed text with no text layer, like a scan.
async function scannedPdf() {
  const dataUrl = await fixture.page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1500;
    canvas.height = 400;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 1500, 400);
    context.fillStyle = '#000';
    context.font = 'bold 110px Arial, Helvetica, sans-serif';
    context.fillText('Sam Rivera', 60, 150);
    context.fillText('100 Example St', 60, 320);
    return canvas.toDataURL('image/png');
  });
  const doc = await PDFDocument.create();
  const image = await doc.embedPng(Buffer.from(dataUrl.split(',')[1], 'base64'));
  const page = doc.addPage([612, 792]);
  page.drawImage(image, { x: 36, y: 480, width: 540, height: 144 });
  return doc.save();
}

async function threePagePdf() {
  const doc = await PDFDocument.create();
  for (const label of ['ALPHA PAGE', 'BRAVO PAGE', 'CHARLIE PAGE']) await textPage(doc, label);
  return doc.save();
}

const pageLabels = async (id) => {
  const doc = await PDFDocument.load(await libraryBytes(id));
  return doc.getPages().map((page) => page.getRotation().angle);
};

test('PDFs finds text on a scanned page with OCR, and reads that page as an image',
  ['pdf.find_text', 'pdf.page_image'],
  async () => {
    const scan = await drop('Scanned letter.pdf', await scannedPdf());
    const decoy = await drop('Scanned letter backup.pdf', await threePagePdf());
    const intact = libraryRow(decoy);
    await fixture.turn(async (turn) => {
      const found = await call(turn, 'pdf.find_text', { id: scan, query: 'Example St', includeLines: false });
      assert.equal(found.length, 1, JSON.stringify(found));
      const [match] = found;
      assert.equal(match.source, 'ocr');
      assert.equal(match.page, 1);
      assert.equal(typeof match.confidence, 'number');
      assert.ok(match.confidence > 0 && match.confidence <= 1);
      const { bounds } = match;
      assert.ok(bounds.x > 0 && bounds.x < 0.3 && bounds.width > 0.1 && bounds.width < 0.9, JSON.stringify(bounds));
      assert.ok(bounds.y > 0.2 && bounds.y < 0.5 && bounds.height > 0 && bounds.height < 0.15, JSON.stringify(bounds));
      assert.deepEqual(await call(turn, 'pdf.find_text', { id: scan, query: 'no such words anywhere', includeLines: false }), []);

      const content = await capture(turn, 'pdf.page_image', { id: scan, page: 1 });
      const image = content.find(({ type }) => type === 'image');
      assert.equal(image.mimeType, 'image/png');
      const png = Buffer.from(image.data, 'base64');
      assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
      assert.equal(Math.max(width, height), 1600);
      assert.ok(width < height);
      assert.match(content.find(({ type }) => type === 'text').text, /Page 1 of 1/u);
      await assert.rejects(call(turn, 'pdf.page_image', { id: scan, page: 2 }), /1 page/u);
      assert.deepEqual(libraryRow(decoy), intact);
    });
  });

test('PDFs rotates and reorders pages into new draft copies and leaves the original untouched',
  ['pdf.rotate_pages', 'pdf.reorder_pages'],
  async () => {
    const source = await drop('Order form.pdf', await threePagePdf());
    const original = libraryRow(source);
    await fixture.turn(async (turn) => {
      const rotated = await call(turn, 'pdf.rotate_pages', { id: source, pages: [2], degrees: 90 });
      assert.notEqual(rotated.draft.id, source);
      assert.equal(rotated.sourceId, source);
      assert.equal(libraryRow(rotated.draft.id).source, 'pdf-draft');
      assert.equal(libraryRow(rotated.draft.id).name, 'Order form-rotated.pdf');
      assert.deepEqual(await pageLabels(rotated.draft.id), [0, 90, 0]);

      const reordered = await call(turn, 'pdf.reorder_pages', { id: source, order: [3, 1, 2] });
      assert.equal(libraryRow(reordered.draft.id).name, 'Order form-reordered.pdf');
      const doc = await PDFDocument.load(await libraryBytes(reordered.draft.id));
      assert.equal(doc.getPageCount(), 3);
      const original3 = await PDFDocument.load(await libraryBytes(source));
      assert.equal(original3.getPageCount(), 3);

      await assert.rejects(call(turn, 'pdf.reorder_pages', { id: source, order: [1, 2] }), /\[DIFM_INPUT\]/u);
      await assert.rejects(call(turn, 'pdf.rotate_pages', { id: source, pages: [9], degrees: 90 }), /\[DIFM_INPUT\]/u);
      assert.deepEqual(libraryRow(source), original);
    });
  });

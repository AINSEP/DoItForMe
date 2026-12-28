import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import fontkit from '@pdf-lib/fontkit';
import qpdfModule from '@neslinesli93/qpdf-wasm';
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib';
import { P12Signer } from '@signpdf/signer-p12';
import { SignPdf } from '@signpdf/signpdf';
import forge from 'node-forge';
import { PDFDocument, PDFHexString, PDFName, PDFString, degrees } from 'pdf-lib';
import { fixtureFiles } from './files.mjs';
import { scanImage } from './image.mjs';

const resolve = createRequire(import.meta.url).resolve;
const fixtureDate = new Date('2026-01-01T00:00:00Z');
const textArea = { x: 48, y: 642, width: 300, height: 24 };
const fontFile = resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');

async function document({ title, count = 1, withText = true }) {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor('DIFM fixture generator');
  doc.setCreationDate(fixtureDate);
  doc.setModificationDate(fixtureDate);
  for (let index = 0; index < count; index++) {
    const page = doc.addPage([500, 760]);
    if (withText) page.drawText(`${title} - page ${index + 1}`, { x: 48, y: 711, size: 16 });
  }
  return doc;
}

async function formDocument({ title, count = 1, unicode = false }) {
  const doc = await document({ title, count });
  const form = doc.getForm();
  const first = doc.getPage(0);
  const name = form.createTextField('sample.name');
  name.enableRequired();
  name.addToPage(first, textArea);
  name.setText(unicode ? "Synthetic d’Ångström — Ελληνικά" : 'Synthetic value');
  const check = form.createCheckBox('sample.approved');
  check.addToPage(first, { x: 48, y: 605, width: 18, height: 18 });
  const radio = form.createRadioGroup('sample.priority');
  radio.addOptionToPage('Normal', first, { x: 48, y: 554 });
  radio.addOptionToPage('Urgent', first, { x: 110, y: 554 });
  radio.select('Normal');
  const select = form.createDropdown('sample.region');
  select.addOptions(['North', 'South']);
  select.select('North');
  select.addToPage(first, { ...textArea, y: 500 });
  if (count > 1) addSecondPageFields({ form, select, name, page: doc.getPage(1) });
  if (unicode) {
    doc.registerFontkit(fontkit);
    const font = await doc.embedFont(await readFile(fontFile), { subset: true });
    form.updateFieldAppearances(font);
  }
  return doc;
}

function addSecondPageFields({ form, select, name, page }) {
  select.acroField.setOptions([
    { value: PDFHexString.fromText('North'), display: PDFHexString.fromText('Northern region') },
    { value: PDFHexString.fromText('South'), display: PDFHexString.fromText('Southern region') },
  ]);
  name.addToPage(page, textArea);
  const notes = form.createTextField('second.notes');
  notes.addToPage(page, { ...textArea, y: 580 });
  const list = form.createOptionList('second.labels');
  list.enableMultiselect();
  list.addOptions(['Blue', 'Green', 'Red']);
  list.addToPage(page, { ...textArea, y: 455, height: 82 });
}

async function encrypt({ bytes }) {
  const qpdf = await qpdfModule({ locateFile: () => resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm') });
  qpdf.FS.writeFile('/source.pdf', bytes);
  const status = qpdf.callMain(['/source.pdf', '--encrypt', 'fixture-only', 'fixture-owner', '256', '--', '/encrypted.pdf']);
  if (status !== 0) throw new Error(`qpdf exited with status ${status}`);
  return qpdf.FS.readFile('/encrypted.pdf');
}

function fixtureSigner() {
  const keys = forge.pki.rsa.generateKeyPair({ bits: 2048 });
  const certificate = forge.pki.createCertificate();
  certificate.publicKey = keys.publicKey;
  certificate.serialNumber = '01';
  certificate.validity.notBefore = fixtureDate;
  certificate.validity.notAfter = new Date('2027-01-01T00:00:00Z');
  const name = [{ name: 'commonName', value: 'DIFM synthetic fixture' }];
  certificate.setSubject(name);
  certificate.setIssuer(name);
  certificate.sign(keys.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [certificate], '', { algorithm: '3des' });
  return new P12Signer(Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary'));
}

async function signedPdf() {
  const doc = await document({ title: 'Signed fixture' });
  pdflibAddPlaceholder({
    pdfDoc: doc, reason: 'Synthetic signature fixture', contactInfo: '', name: 'DIFM fixture', location: '',
    signingTime: fixtureDate, signatureLength: 4096, widgetRect: [48, 600, 300, 640],
  });
  const bytes = await doc.save({ useObjectStreams: false });
  return new SignPdf().sign(Buffer.from(bytes), fixtureSigner(), fixtureDate);
}

async function specialFixtures() {
  const flattened = await formDocument({ title: 'Flattened form' });
  flattened.getForm().flatten();
  const scanned = await document({ title: 'Scan', withText: false });
  const image = await scanned.embedPng(scanImage());
  scanned.getPage(0).drawImage(image, { x: 20, y: 20, width: 460, height: 700 });
  const xfa = await formDocument({ title: 'XFA-like form' });
  const xml = xfa.context.register(xfa.context.flateStream('<xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"/>'));
  xfa.catalog.getAcroForm().dict.set(PDFName.of('XFA'), xfa.context.obj([PDFString.of('template'), xml]));
  const rotated = await document({ title: 'Rotated fixture', count: 3 });
  for (const [index, angle] of [90, 180, 270].entries()) rotated.getPage(index).setRotation(degrees(angle));
  const embedded = await document({ title: 'Embedded fonts' });
  embedded.registerFontkit(fontkit);
  const font = await embedded.embedFont(await readFile(fontFile), { subset: true });
  embedded.getPage(0).drawText('Ångström — Ελληνικά — Кириллица', { font, x: 48, y: 650, size: 15 });
  return { flattened, scanned, xfa, rotated, embedded };
}

const simple = await formDocument({ title: 'Fillable AcroForm' });
const base = await simple.save();
const docs = {
  'multi-page': await formDocument({ title: 'Multi-page AcroForm', count: 3 }),
  unicode: await formDocument({ title: 'Unicode AcroForm', unicode: true }),
  huge: await document({ title: 'Huge fixture', count: 500 }),
  ...await specialFixtures(),
};
const fixtures = {
  simple: base,
  encrypted: await encrypt({ bytes: base }),
  signed: await signedPdf(),
  malformed: base.subarray(0, base.length - 110),
};
for (const [name, doc] of Object.entries(docs)) fixtures[name] = await doc.save({ updateFieldAppearances: name !== 'xfa' });
for (const [name, bytes] of Object.entries(fixtures)) await writeFile(fixtureFiles[name], bytes);

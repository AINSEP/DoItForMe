import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import htmlToDocx from 'html-to-docx';
import htmlToPdfmake from 'html-to-pdfmake';
import PdfPrinter from 'pdfmake';
import type { Content, TFontDictionary } from 'pdfmake/interfaces.js';
import type { EmbeddedSources } from './embedded.ts';
import { resolveDocumentImages } from './embedded-documents.ts';

const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const require = createRequire(import.meta.url);

function printer() {
  const assets = require('pdfmake/build/vfs_fonts.js') as Record<string, string>;
  const font = (name: string) => Buffer.from(assets[`Roboto-${name}.ttf`]!, 'base64');
  const sans = { normal: font('Regular'), bold: font('Medium'), italics: font('Italic'), bolditalics: font('MediumItalic') };
  const serif = { normal: 'Times-Roman', bold: 'Times-Bold', italics: 'Times-Italic', bolditalics: 'Times-BoldItalic' };
  const mono = { normal: 'Courier', bold: 'Courier-Bold', italics: 'Courier-Oblique', bolditalics: 'Courier-BoldOblique' };
  const fonts: TFontDictionary = { Roboto: sans, Arial: sans, Verdana: sans, Georgia: serif, 'Times New Roman': serif, 'Courier New': mono, Courier: mono };
  return new PdfPrinter(fonts);
}

function pdfSource(html: string) {
  const dom = new JSDOM('<!doctype html>');
  const { document } = dom.window;
  document.body.innerHTML = html;
  for (const element of Array.from(document.querySelectorAll<HTMLElement>('[style]'))) {
    const font = element.style.fontFamily.replace(/['"]/gu, '');
    if (font && !['Arial', 'Verdana', 'Georgia', 'Times New Roman', 'Courier New', 'Roboto'].includes(font)) {
      element.style.fontFamily = 'Roboto';
    }
  }
  for (const image of Array.from(document.images)) {
    if (!/^data:image\/(?:png|jpe?g);/iu.test(image.src)) {
      image.replaceWith(image.alt);
      continue;
    }
    image.setAttribute('data-pdfmake', '{"fit":[480,500]}');
    image.removeAttribute('width');
    image.removeAttribute('height');
  }
  return htmlToPdfmake(document.body.innerHTML, { window: { DOMParser: dom.window.DOMParser } }) as Content;
}

async function pdfBytes(html: string, title: string) {
  const pdf = printer().createPdfKitDocument({ content: pdfSource(html), info: { title }, pageSize: 'A4', pageMargins: 48 });
  const chunks: Uint8Array[] = [];
  return new Promise<Uint8Array>((resolve, reject) => {
    pdf.on('data', (chunk: Uint8Array) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
    pdf.end();
  });
}

export async function exportDocument(html: string, title: string, format: 'docx' | 'pdf', { notes, library, files }: EmbeddedSources) {
  const resolved = await resolveDocumentImages(html, async (id) => {
    const item = library.get({ id });
    if (item?.kind === 'image' && item.size <= 2 * 1024 * 1024) {
      return `data:${item.mime};base64,${Buffer.from(await files.read({ ...item, limit: item.size })).toString('base64')}`;
    }
    try { return notes.documents.image({ id }); }
    catch { return undefined; }
  });
  if (format === 'pdf') return { mime: 'application/pdf', bytes: await pdfBytes(resolved, title) };
  const bytes = await htmlToDocx(resolved || '<p></p>', null, { title });
  return { mime: docxMime, bytes: new Uint8Array(bytes instanceof Blob ? await bytes.arrayBuffer() : bytes) };
}

import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import htmlToDocx from 'html-to-docx';
import htmlToPdfmake from 'html-to-pdfmake';
import PdfPrinter from 'pdfmake';
import type { Content, TFontDictionary } from 'pdfmake/interfaces.js';
import { resolveDocumentImages, toMarkdown } from './embedded-documents.ts';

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

function pageRegion(document: Document, region: 'header' | 'footer') {
  const node = document.querySelector(`[data-page-region=${region}]`);
  const result = { html: node?.innerHTML ?? '', text: node?.textContent ?? '' };
  node?.remove();
  return result;
}

function paperSettings(document: Document) {
  const metadata = document.querySelector<HTMLElement>('[data-page-size]');
  const { pageSize, orientation: pageOrientation, pageMargin } = metadata?.dataset ?? {};
  const size = pageSize === 'a4' ? 'A4' : pageSize === 'legal' ? 'LEGAL' : 'LETTER';
  const orientation = pageOrientation === 'landscape' ? 'landscape' : 'portrait';
  const margin = pageMargin === 'narrow' ? 28 : pageMargin === 'wide' ? 74 : 51;
  const header = pageRegion(document, 'header');
  const footer = pageRegion(document, 'footer');
  metadata?.remove();
  return { size, orientation, margin, regions: { header: header.html, footer: footer.html },
    text: { header: header.text, footer: footer.text } } as const;
}

// DOCX and PDF output has no checkbox control, so a task item keeps its state as text.
// The bundled PDF font (Roboto) has no ballot box glyphs, so PDF uses brackets.
function taskMarkers(document: Document, format: 'docx' | 'pdf') {
  const [done, open] = format === 'docx' ? ['\u2612 ', '\u2610 '] : ['[x] ', '[ ] '];
  for (const item of Array.from(document.querySelectorAll('li[data-type="taskItem"]'))) {
    (item.querySelector('p') ?? item).prepend(item.getAttribute('data-checked') === 'true' ? done : open);
  }
}

function exportStructure(document: Document, format: 'docx' | 'pdf') {
  taskMarkers(document, format);
  for (const element of Array.from(document.querySelectorAll<HTMLElement>('[data-paragraph-style]'))) {
    element.style.fontSize = element.dataset['paragraphStyle'] === 'title' ? '24pt' : '16pt';
    if (element.dataset['paragraphStyle'] === 'title') element.style.fontWeight = 'bold';
  }
  for (const element of Array.from(document.querySelectorAll<HTMLElement>('[data-page-break]'))) {
    if (format === 'pdf') {
      element.setAttribute('data-pdfmake', '{"pageBreak":"after"}');
      element.textContent = '\u00a0';
    } else element.setAttribute('class', 'page-break');
  }
}

function pdfSource(html: string) {
  const dom = new JSDOM('<!doctype html>');
  const { document } = dom.window;
  document.body.innerHTML = html;
  const setup = paperSettings(document);
  exportStructure(document, 'pdf');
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
  return { setup, content: htmlToPdfmake(document.body.innerHTML, { window: { DOMParser: dom.window.DOMParser } }) as Content };
}

async function pdfBytes(html: string, title: string) {
  const { content, setup } = pdfSource(html);
  const margin = setup.margin;
  const region = (text: string): Content => ({ text, fontSize: 8, margin: [margin, 10, margin, 0] });
  const pdf = printer().createPdfKitDocument({ content, info: { title }, pageSize: setup.size, pageOrientation: setup.orientation,
    pageMargins: margin, header: region(setup.text.header), footer: region(setup.text.footer) });
  const chunks: Uint8Array[] = [];
  return new Promise<Uint8Array>((resolve, reject) => {
    pdf.on('data', (chunk: Uint8Array) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
    pdf.end();
  });
}

export async function exportDocument(html: string, title: string, format: 'docx' | 'pdf' | 'md' | 'html', loadImage: (id: string) => Promise<string | undefined>) {
  if (format === 'md') return { mime: 'text/markdown;charset=utf-8', bytes: new TextEncoder().encode(toMarkdown(html)) };
  const resolved = await resolveDocumentImages(html, loadImage);
  if (format === 'html') {
    // Keep the original entity bytes in downloaded HTML titles.
    const safeTitle = title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const stylesheet = '[data-page-break]{break-after:page}[data-columns="2"]{columns:2}[data-columns="3"]{columns:3}[data-paragraph-style="title"]{font-size:2em;font-weight:bold}[data-paragraph-style="subtitle"]{font-size:1.35em}';
    return { mime: 'text/html;charset=utf-8', bytes: new TextEncoder().encode('<!doctype html><meta charset="utf-8"><title>' + safeTitle + '</title><style>' + stylesheet + '</style>' + resolved) };
  }
  if (format === 'pdf') return { mime: 'application/pdf', bytes: await pdfBytes(resolved, title) };
  const document = new JSDOM('<!doctype html>').window.document;
  document.body.innerHTML = resolved;
  const { size, orientation, margin, regions } = paperSettings(document);
  exportStructure(document, 'docx');
  const pageSize = { A4: { width: 11906, height: 16838 }, LETTER: { width: 12240, height: 15840 }, LEGAL: { width: 12240, height: 20160 } }[size];
  const twips = margin * 20;
  const options = { title, orientation, pageSize, header: Boolean(regions.header), footer: Boolean(regions.footer),
    margins: { top: twips, right: twips, bottom: twips, left: twips } };
  const bytes = await htmlToDocx(document.body.innerHTML || '<p></p>', regions.header || null, options, regions.footer || null);
  return { mime: docxMime, bytes: new Uint8Array(bytes instanceof Blob ? await bytes.arrayBuffer() : bytes) };
}

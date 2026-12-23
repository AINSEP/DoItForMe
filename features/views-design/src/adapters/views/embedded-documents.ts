import { createRequire } from 'node:module';
import { ToolInputError } from '@jini-ai/core';
import { marked } from 'marked';
import mammoth from 'mammoth';
import sanitizeHtml from 'sanitize-html';
import Turndown from 'turndown';
import type { DocumentContent, EditorSelection, EmbeddedPatch } from '@difm/contracts';

const require = createRequire(import.meta.url);

// jsdom and its CSS parser load on the first document operation, not at startup. require keeps callers synchronous.
export function createDom() {
  const { JSDOM } = require('jsdom') as typeof import('jsdom');
  return new JSDOM('<!doctype html>');
}

const raster = /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/iu;
const libraryImage = /^library-image:[a-f0-9-]{36}$/u;
const legalStyle = {
  'font-family': [/^[\p{L}\d ,'"-]{1,100}$/u],
  'font-size': [/^\d{1,2}(?:\.\d+)?(?:px|pt)$/u],
  'text-align': [/^(?:left|right|center|justify)$/u],
  color: [/^#[0-9a-f]{3,8}$/iu, /^rgba?\([0-9 .,]+\)$/u, /^[a-z]{3,20}$/iu],
  'background-color': [/^#[0-9a-f]{3,8}$/iu, /^rgba?\([0-9 .,]+\)$/u],
  'line-height': [/^(1|1\.15|1\.5|2)$/u],
  'margin-inline-start': [/^(24|48|72|96|120|144|168|192)px$/u],
};

export function cleanDocument(html: string) {
  if (html.length > 4_000_000) throw new Error('The document exceeds the supported size.');
  return sanitizeHtml(html, {
    allowedTags: ['p', 'div', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'em', 'i', 's', 'strike', 'del', 'u',
      'code', 'pre', 'blockquote', 'sub', 'sup', 'mark', 'section', 'nav', 'ul', 'ol', 'li', 'br', 'hr', 'a', 'img', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td'],
    allowedAttributes: { '*': ['style'], a: ['href'],
      p: ['data-paragraph-style'], span: ['data-library-image', 'aria-label', 'data-document-comment', 'title'],
      div: ['data-page-break', 'data-page-size', 'data-page-margin', 'data-orientation', 'data-page-region', 'hidden', 'aria-label'],
      section: ['data-columns'], nav: ['data-document-contents'], sup: ['data-footnote', 'title'],
      ol: ['start'], ul: ['data-type'], li: ['data-type', 'data-checked'], img: ['src', 'alt', 'width', 'height'],
      td: ['colspan', 'rowspan', 'colwidth'], th: ['colspan', 'rowspan', 'colwidth'] },
    allowedStyles: { '*': legalStyle },
    allowedSchemes: ['https', 'http', 'mailto'],
    allowedSchemesByTag: { img: ['data'] },
    allowProtocolRelative: false,
    exclusiveFilter: ({ tag, attribs }) => tag === 'img' && !raster.test(attribs['src'] ?? ''),
  });
}

export function fromMarkdown(markdown: string) {
  return cleanDocument(marked.parse(markdown, { async: false, gfm: true }));
}

export function toMarkdown(html: string) {
  const converter = new Turndown({ headingStyle: 'atx', bulletListMarker: '-' });
  converter.keep(['table', 'u', 'span', 's', 'sub', 'sup', 'mark', 'section']);
  converter.remove((node) => node.nodeName === 'DIV' && node.hasAttribute('data-page-size'));
  return converter.turndown(html);
}

type WordNode = { type: string; children?: WordNode[]; font?: string; fontSize?: number; styleName?: string };
type RunStyle = { font?: string; size?: string };

function styleRuns(root: WordNode, styleMap: string[], styles: Map<string, RunStyle>) {
  const indexes = new Map([...styles.keys()].map((key, index) => [key, index + 3]));
  const walk = (node: WordNode) => {
    node.children?.forEach(walk);
    if (node.type !== 'run' || (!node.font && !node.fontSize)) return;
    const key = JSON.stringify([node.font, node.fontSize]);
    const id = `difm-import-run-${styleMap.length}`;
    if (!styles.has(key)) {
      indexes.set(key, styleMap.length);
      styles.set(key, { font: node.font, size: node.fontSize ? `${node.fontSize}pt` : undefined });
      styleMap.push(`r[style-name='${id}'] => span.${id}`);
    }
    node.styleName = `difm-import-run-${indexes.get(key)}`;
  };
  walk(root);
  return root;
}

export async function importDocx(bytes: Buffer, validateDocx: (input: { bytes: Buffer }) => Promise<void>) {
  await validateDocx({ bytes });
  const styles = new Map<string, RunStyle>();
  const styleMap = ['u => u', "p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh"];
  const { value } = await mammoth.convertToHtml({ buffer: bytes }, {
    externalFileAccess: false, includeEmbeddedStyleMap: false, styleMap, transformDocument: (root: WordNode) => styleRuns(root, styleMap, styles),
  });
  const root = htmlRoot(value);
  [...styles.values()].forEach(({ font, size }, index) => {
    for (const element of root.querySelectorAll<HTMLElement>(`.difm-import-run-${index + 3}`)) {
      if (font) element.style.fontFamily = font;
      if (size) element.style.fontSize = size;
    }
  });
  return cleanDocument(root.innerHTML);
}

type DocumentPatch = Extract<EmbeddedPatch, { op: `doc.${string}` }>;
const headingSelector = 'h1,h2,h3,h4,h5,h6';

function htmlRoot(html: string) {
  const dom = createDom();
  dom.window.document.body.innerHTML = html;
  return dom.window.document.body;
}

function sectionBlocks(root: HTMLElement, index: number) {
  const children = Array.from(root.children);
  const headings = children.filter((block) => block.matches(headingSelector));
  const heading = headings[index - 1];
  if (!heading) throw new ToolInputError({ message: headings.length
    ? `There is no section ${index}. doc.read lists ${headings.length} numbered heading sections.`
    : 'This document has no headings, so it has no numbered sections. doc.read shows its text.' });
  const level = Number(heading.tagName[1]);
  const from = children.indexOf(heading);
  const end = children.findIndex((block, i) => i > from && block.matches(headingSelector) && Number(block.tagName[1]) <= level);
  return children.slice(from, end === -1 ? undefined : end);
}

export function readDocument({ html }: DocumentContent, selection?: EditorSelection) {
  const root = htmlRoot(html);
  const text = Array.from(root.children).map((block) => block.textContent).join('\n\n') || root.textContent || '';
  const sections = Array.from(root.children).filter((block) => block.matches(headingSelector))
    .map((block, i) => ({ section: i + 1, heading: block.textContent?.slice(0, 220), level: Number(block.tagName[1]) }));
  return { text: text.slice(0, 40_000), truncated: text.length > 40_000, sections: sections.slice(0, 500), selection: selection?.text };
}

function fragment(root: HTMLElement, markdown: string) {
  const template = root.ownerDocument.createElement('template');
  template.innerHTML = fromMarkdown(markdown);
  return template.content;
}

function place(root: HTMLElement, content: Node, afterSection: number | undefined) {
  if (afterSection === undefined) root.append(content);
  else if (afterSection === 0) root.prepend(content);
  else sectionBlocks(root, afterSection).at(-1)?.after(content);
}

function insertImage(root: HTMLElement, patch: Extract<DocumentPatch, { op: 'doc.insert_image' }>) {
  const image = root.ownerDocument.createElement('img');
  image.setAttribute('src', patch.image);
  image.setAttribute('alt', 'Image');
  place(root, image, patch.afterSection);
}

function insert(root: HTMLElement, patch: Extract<DocumentPatch, { op: 'doc.insert' | 'doc.replace_section' }>) {
  const content = fragment(root, patch.markdown);
  if (!content.childNodes.length) throw new ToolInputError({ message: 'Supply document text.' });
  if (patch.op === 'doc.insert') return place(root, content, patch.afterSection);
  const [heading, ...blocks] = sectionBlocks(root, patch.section);
  if (content.firstElementChild?.matches(headingSelector)) heading!.replaceWith(content);
  else heading!.after(content);
  for (const block of blocks) block.remove();
}

function locateText(block: Element, expected: string) {
  const content = block.textContent ?? '';
  const start = content.indexOf(expected);
  if (start < 0) return [];
  const end = start + expected.length;
  if (content.includes(expected, start + 1)) throw new ToolInputError({ message: 'The selection matches more than one location.' });
  return textRange(block, start, end);
}

function textRange(block: Element, start: number, end: number) {
  const walker = block.ownerDocument.createTreeWalker(block, 4);
  const range = block.ownerDocument.createRange();
  let length = 0;
  let started = false;
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    const next = length + (text.textContent?.length ?? 0);
    if (!started && start < next) { range.setStart(text, start - length); started = true; }
    if (started && end <= next) { range.setEnd(text, end - length); return [range]; }
    length = next;
  }
  return [];
}

function rewrite(root: HTMLElement, expected: string, markdown: string, selection?: EditorSelection) {
  if (selection?.text !== expected) throw new ToolInputError({ message: selection?.text
    ? 'expected must be the exact selection text from doc.read.'
    : 'No text is selected in the editor. doc.rewrite_selection only rewrites the user’s own selection; ask the user to select the text first.' });
  const matches = Array.from(root.querySelectorAll('p,h1,h2,h3,h4,h5,h6,pre')).flatMap((block) => locateText(block, expected));
  if (matches.length !== 1) throw new ToolInputError({ message: 'Select text that occurs once in a single paragraph or heading.' });
  const content = fragment(root, markdown);
  const elements = Array.from(content.children);
  if (elements.length !== 1 || !elements[0]?.matches('p')) throw new ToolInputError({ message: 'Use a single Markdown paragraph for the selection.' });
  const range = matches[0]!;
  range.deleteContents();
  const inline = root.ownerDocument.createDocumentFragment();
  inline.append(...elements[0]!.childNodes);
  range.insertNode(inline);
}

// Literal find and replace inside each text block, like the editor's own Find; a match may span bold or italic runs.
const textBlocks = 'p,h1,h2,h3,h4,h5,h6,pre,li,td,th';

function blockMatches(block: Element, find: string) {
  const content = block.textContent ?? '';
  const starts: number[] = [];
  for (let at = content.indexOf(find); at >= 0; at = content.indexOf(find, at + find.length)) starts.push(at);
  return starts;
}

function chooseMatches<T>(found: T[], occurrence: 'all' | number) {
  if (!found.length) throw new ToolInputError({ message: 'The text was not found. Copy it exactly from doc.read, including spaces.' });
  if (occurrence === 'all') return found;
  const match = found[occurrence - 1];
  if (!match) throw new ToolInputError({ message: `The text occurs ${found.length} time(s); choose an occurrence from 1 to ${found.length}, or "all".` });
  return [match];
}

function dropEmptyMarks(block: Element) {
  for (const mark of block.querySelectorAll('strong,b,em,i,u,s,span,code')) {
    if (!mark.textContent && !mark.querySelector('img,br')) mark.remove();
  }
}

function replaceText(root: HTMLElement, { find, replace, occurrence = 'all' }: Extract<DocumentPatch, { op: 'doc.replace_text' }>) {
  const blocks = Array.from(root.querySelectorAll(textBlocks)).filter((block) => !block.querySelector(textBlocks));
  const found = blocks.flatMap((block) => blockMatches(block, find).map((start) => ({ block, start })));
  // Replace from the end so earlier offsets in the same block stay valid.
  for (const { block, start } of chooseMatches(found, occurrence).reverse()) {
    const [range] = textRange(block, start, start + find.length);
    range?.deleteContents();
    if (range && replace) range.insertNode(root.ownerDocument.createTextNode(replace));
    // A match that spans a bold or italic run leaves that run empty.
    dropEmptyMarks(block);
  }
}

function markText(root: HTMLElement, block: Element, tag: string, enabled: boolean | undefined, style?: string) {
  const equivalent = ({ strong: 'strong,b', em: 'em,i', span: 'span[style*="font-family"]' } as Record<string, string>)[tag] ?? tag;
  if (enabled === false) {
    for (const mark of block.querySelectorAll(equivalent)) mark.replaceWith(...mark.childNodes);
  } else if (enabled) {
    for (const node of unmarkedText(block, equivalent)) {
      const mark = root.ownerDocument.createElement(tag);
      if (style) mark.setAttribute('style', style);
      node.replaceWith(mark);
      mark.append(node);
    }
  }
}

function unmarkedText(block: Element, selector: string) {
  const walker = block.ownerDocument.createTreeWalker(block, 4);
  const text: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.trim() && !node.parentElement?.closest(selector)) text.push(node as Text);
  }
  return text;
}

function alignBlock(block: Element, align: string) {
  const paragraph = 'p,h1,h2,h3,h4,h5,h6';
  const children = Array.from(block.querySelectorAll<HTMLElement>(paragraph));
  if (block.matches(paragraph)) children.unshift(block as HTMLElement);
  for (const child of children) child.style.textAlign = align;
}

function format(root: HTMLElement, patch: Extract<DocumentPatch, { op: 'doc.format' }>) {
  const blocks = patch.section ? sectionBlocks(root, patch.section) : Array.from(root.children);
  for (const block of blocks) {
    markText(root, block, 'strong', patch.bold);
    markText(root, block, 'em', patch.italic);
    markText(root, block, 'u', patch.underline);
    if (patch.font) {
      for (const span of block.querySelectorAll<HTMLElement>('span[style]')) span.style.removeProperty('font-family');
      markText(root, block, 'span', true, `font-family: ${patch.font}`);
    }
    if (patch.align) alignBlock(block, patch.align);
  }
}

export async function patchDocument(content: DocumentContent, patch: DocumentPatch, validateDocx: (input: { bytes: Buffer }) => Promise<void>, selection?: EditorSelection): Promise<DocumentContent> {
  if (patch.op === 'doc.edit') return { ...content, html: cleanDocument(patch.html) };
  if (patch.op === 'doc.import') return { ...content, html: await importDocx(Buffer.from(patch.bytes, 'base64'), validateDocx) };
  const root = htmlRoot(content.html);
  switch (patch.op) {
    case 'doc.insert':
    case 'doc.replace_section': insert(root, patch); break;
    case 'doc.insert_image': insertImage(root, patch); break;
    case 'doc.rewrite_selection': rewrite(root, patch.expected, patch.markdown, selection); break;
    case 'doc.replace_text': replaceText(root, patch); break;
    case 'doc.format': format(root, patch); break;
  }
  return { ...content, html: cleanDocument(root.innerHTML) };
}

export async function resolveDocumentImages(html: string, load: (id: string) => Promise<string | undefined>) {
  const root = htmlRoot(html);
  for (const node of root.querySelectorAll('span[data-library-image]')) {
    const reference = node.getAttribute('data-library-image') ?? '';
    const alt = node.getAttribute('aria-label') ?? '';
    const src = libraryImage.test(reference) && await load(reference.slice('library-image:'.length));
    if (!src || !raster.test(src)) { node.replaceWith(alt); continue; }
    const image = root.ownerDocument.createElement('img');
    image.src = src;
    image.alt = alt;
    node.replaceWith(image);
  }
  return root.innerHTML;
}

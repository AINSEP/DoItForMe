import { createRequire } from 'node:module';
import { ToolInputError } from '@jini-ai/core';
import { readDocxHtml, readWordText } from '@jini-ai/file-processor/read/docx';
import { docxExporter } from '@jini-ai/file-processor/write/docx';
import { cleanDocument as cleanHtml, fromMarkdown as markdownHtml, toMarkdown } from '@jini-ai/office/docs';
import { bindDocx } from '@jini-ai/office/docs/docx';
import type { DocumentContent, EditorSelection, EmbeddedPatch } from '@difm/contracts';

export { toMarkdown };
export const word: ReturnType<typeof bindDocx> = bindDocx({ readDocxHtml, readWordText, docxExporter });
export const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const require = createRequire(import.meta.url);

// jsdom and its CSS parser load on the first document operation, not at startup. require keeps callers synchronous.
export function createDom() {
  const { JSDOM } = require('jsdom') as typeof import('jsdom');
  return new JSDOM('<!doctype html>');
}

export function cleanDocument(html: string) {
  if (html.length > 4_000_000) throw new Error('The document exceeds the supported size.');
  return cleanHtml(html);
}

export function fromMarkdown(markdown: string) {
  return cleanDocument(markdownHtml(markdown));
}

export async function importDocx(bytes: Buffer, validateDocx: (input: { bytes: Buffer }) => Promise<void>) {
  await validateDocx({ bytes });
  const imported = await word.importWord({ name: 'Import.docx', mimeType: docxMime, bytes });
  return cleanDocument(inlineRegions('html' in imported ? imported.html : ''));
}

/** Jini's import writes header and footer lines as paragraphs, which its editor would move into the body. */
function inlineRegions(html: string) {
  const root = htmlRoot(html);
  for (const region of root.querySelectorAll('[data-page-region]')) {
    const lines = Array.from(region.querySelectorAll('p'), (line) => line.innerHTML);
    if (lines.length) region.innerHTML = lines.join(' ');
  }
  return root.innerHTML;
}

type DocumentPatch = Extract<EmbeddedPatch, { op: `doc.${string}` }>;
const headingSelector = 'h1,h2,h3,h4,h5,h6';

export function htmlRoot(html: string) {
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

const taskItem = 'li[data-checked]';
const listTags = 'ul,ol';

/** A block's text. A tick lives only in an attribute, so subtrees holding checklist items are written line by line. */
function blockText(block: Element): string {
  if (!block.matches(taskItem) && !block.querySelector(taskItem)) return block.textContent ?? '';
  if (block.matches('li')) return itemText(block);
  return Array.from(block.children, blockText).filter(Boolean).join('\n');
}

/** The item's own words, then its lists indented under it. Only checklist items get a box. */
function itemText(item: Element) {
  const own = item.cloneNode(true) as Element;
  for (const list of own.querySelectorAll(listTags)) list.remove();
  const tick = item.matches(taskItem) ? `- [${item.getAttribute('data-checked') === 'true' ? 'x' : ' '}] ` : '';
  const nested = Array.from(item.querySelectorAll(listTags))
    .filter((list) => list.parentElement?.closest('li') === item)
    .map((list) => blockText(list).replace(/^/gmu, '  '));
  return [tick + (own.textContent ?? ''), ...nested].join('\n');
}

export function readDocument({ html }: DocumentContent, selection?: EditorSelection) {
  const root = htmlRoot(html);
  const text = Array.from(root.children, blockText).join('\n\n') || root.textContent || '';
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

function markText(root: HTMLElement, block: Element, tag: string, enabled: boolean | undefined) {
  const equivalent = ({ strong: 'strong,b', em: 'em,i' } as Record<string, string>)[tag] ?? tag;
  if (enabled === false) {
    for (const mark of block.querySelectorAll(equivalent)) mark.replaceWith(...mark.childNodes);
  } else if (enabled) {
    for (const node of unmarkedText(block, equivalent)) {
      const mark = root.ownerDocument.createElement(tag);
      node.replaceWith(mark);
      mark.append(node);
    }
  }
}

function unmarkedText(block: Element, selector?: string) {
  const walker = block.ownerDocument.createTreeWalker(block, 4);
  const text: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.trim() && !(selector && node.parentElement?.closest(selector))) text.push(node as Text);
  }
  return text;
}

// One span carries every typeface style: the editor's typeface mark cannot nest, so an inner span drops the outer styles.
function setFont(block: Element, font: string) {
  for (const node of unmarkedText(block)) {
    let span = node.parentElement?.closest<HTMLElement>('span[style]');
    if (!span) {
      span = block.ownerDocument.createElement('span');
      node.replaceWith(span);
      span.append(node);
    }
    span.style.setProperty('font-family', font);
  }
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
    if (patch.font) setFont(block, patch.font);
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

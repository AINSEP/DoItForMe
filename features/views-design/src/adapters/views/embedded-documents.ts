import { createRequire } from 'node:module';
import { ToolInputError } from '@jini-ai/core';
import { readDocxHtml, readWordText } from '@jini-ai/file-processor/read/docx';
import { docxExporter } from '@jini-ai/file-processor/write/docx';
import { cleanDocument as cleanHtml, fromMarkdown as markdownHtml, OfficeError, patchDocument as patchWithJini, toMarkdown } from '@jini-ai/office/docs';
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

type TextPatch = Exclude<DocumentPatch, { op: 'doc.edit' | 'doc.import' | 'doc.insert_image' }>;

// Jini also refuses these, but its wording does not tell the assistant what to do next.
function requireSelection(expected: string, selection?: EditorSelection) {
  if (selection?.text !== expected) throw new ToolInputError({ message: selection?.text
    ? 'expected must be the exact selection text from doc.read.'
    : 'No text is selected in the editor. doc.rewrite_selection only rewrites the user’s own selection; ask the user to select the text first.' });
}

// Jini's patcher carries the next four rules now; they stay here because callers and tests rely on them.

// Literal find and replace inside each text block, like the editor's own Find; a match may span bold or italic runs.

// Replace from the end so earlier offsets in the same block stay valid.

// A match that spans a bold or italic run leaves that run empty.

// One span carries every typeface style: the editor's typeface mark cannot nest, so an inner span drops the outer styles.

/** Jini writes its refusals for the person asking, and names the value it refused. */
function asInputError(error: unknown) {
  return error instanceof OfficeError ? new ToolInputError({ message: error.message }) : error;
}

/** Jini's refusals are about the request (a missing section, a style documents do not allow), so they are input errors. */
function applyTextPatch(content: DocumentContent, patch: TextPatch, selection?: EditorSelection) {
  if (patch.op === 'doc.rewrite_selection') requireSelection(patch.expected, selection);
  try { return patchWithJini(content, patch, selection).html; }
  catch (error) { throw asInputError(error); }
}

const inlineRun = 'strong,b,em,i,u,s,mark,span:not([data-library-image],[data-document-comment])';

function sameRun(run: Element, next: ChildNode | null): next is Element {
  return next?.nodeType === 1 && run.matches(inlineRun) && run.cloneNode(false).isEqualNode(next.cloneNode(false));
}

// Jini's HTML reader splits text at &, < and >, so formatting wraps each piece on its own. Join them again,
// or a note saved as Markdown gets "**R****&****D**".
function joinRuns(element: Element) {
  for (let child = element.firstElementChild; child; child = child.nextElementSibling) {
    while (sameRun(child, child.nextSibling)) {
      const next = child.nextSibling as Element;
      child.append(...next.childNodes);
      next.remove();
    }
    joinRuns(child);
  }
  return element;
}

export async function patchDocument(content: DocumentContent, patch: DocumentPatch, validateDocx: (input: { bytes: Buffer }) => Promise<void>, selection?: EditorSelection): Promise<DocumentContent> {
  if (patch.op === 'doc.edit') return { ...content, html: cleanDocument(patch.html) };
  if (patch.op === 'doc.import') return { ...content, html: await importDocx(Buffer.from(patch.bytes, 'base64'), validateDocx) };
  if (patch.op === 'doc.insert_image') {
    const root = htmlRoot(content.html);
    insertImage(root, patch);
    return { ...content, html: cleanDocument(root.innerHTML) };
  }
  const html = applyTextPatch(content, patch, selection);
  return { ...content, html: cleanDocument(patch.op === 'doc.format' ? joinRuns(htmlRoot(html)).innerHTML : html) };
}

import type Turndown from 'turndown';
import type { EmbeddedPatch } from '@difm/contracts';

type FormatPatch = Extract<EmbeddedPatch, { op: 'doc.format' }>;

export function textNodes(block: Element) {
  const walker = block.ownerDocument.createTreeWalker(block, 4);
  const text: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.trim()) text.push(node as Text);
  }
  return text;
}

function wrap(node: Text, tag: 'span' | 'mark') {
  const element = node.ownerDocument.createElement(tag);
  node.replaceWith(element);
  element.append(node);
  return element;
}

// One span carries every typeface style: the editor's mark cannot nest, so an inner span would drop the outer styles.
function setTypeface(block: Element, property: string, value: string) {
  if (value === 'none') {
    for (const span of block.querySelectorAll<HTMLElement>('span[style]')) span.style.removeProperty(property);
    return;
  }
  for (const node of textNodes(block)) {
    const span = node.parentElement?.closest<HTMLElement>('span[style]') ?? wrap(node, 'span');
    span.style.setProperty(property, value);
  }
}

function highlight(block: Element, color: string) {
  for (const mark of block.querySelectorAll('mark')) mark.replaceWith(...mark.childNodes);
  if (color === 'none') return;
  for (const node of textNodes(block)) wrap(node, 'mark').style.backgroundColor = color;
}

function setParagraphs(block: Element, property: string, value: string) {
  const selector = 'p,h1,h2,h3,h4,h5,h6';
  const paragraphs = Array.from(block.querySelectorAll<HTMLElement>(selector));
  if (block.matches(selector)) paragraphs.unshift(block as HTMLElement);
  for (const paragraph of paragraphs) paragraph.style.setProperty(property, value);
}

export function styleBlock(block: Element, patch: FormatPatch) {
  if (patch.font) setTypeface(block, 'font-family', patch.font);
  if (patch.size) setTypeface(block, 'font-size', patch.size);
  if (patch.color) setTypeface(block, 'color', patch.color);
  if (patch.highlight) highlight(block, patch.highlight);
  if (patch.align) setParagraphs(block, 'text-align', patch.align);
  if (patch.spacing) setParagraphs(block, 'line-height', patch.spacing);
}

const checkbox = (item: Element) => item.querySelector(':scope > input[type=checkbox], :scope > p:first-child > input[type=checkbox]');

// Markdown "- [ ]" items arrive as checkbox inputs, which sanitizing drops. Turn their list into the editor's task list first.
export function taskLists(html: string, parse: (html: string) => HTMLElement) {
  // Plain Markdown has no checkbox, so it never loads the DOM library.
  if (!/type=["']?checkbox/iu.test(html)) return html;
  const body = parse(html);
  for (const list of body.querySelectorAll('ul')) {
    const items = Array.from(list.children);
    if (!items.some(checkbox)) continue;
    list.setAttribute('data-type', 'taskList');
    for (const item of items) {
      const input = checkbox(item);
      item.setAttribute('data-type', 'taskItem');
      item.setAttribute('data-checked', String(input?.hasAttribute('checked') ?? false));
      input?.remove();
    }
  }
  return body.innerHTML;
}

// Turndown has no task-list rule, so a saved checkbox state would be lost in Markdown.
export function keepTaskItems(converter: Turndown) {
  converter.addRule('taskItem', {
    filter: (node) => node.nodeName === 'LI' && node.getAttribute('data-type') === 'taskItem',
    replacement: (content, node) => {
      const mark = (node as Element).getAttribute('data-checked') === 'true' ? 'x' : ' ';
      // A nested list stays tight under its item; a blank line would make the whole list loose.
      const text = content.trim().replace(/\n\s*\n(?=\s*[-*] )/gu, '\n');
      return `- [${mark}] ${text.replace(/\n/gu, '\n  ')}\n`;
    },
  });
}

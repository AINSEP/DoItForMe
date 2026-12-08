import { defaultTreeAdapter, parseFragment, type DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['childNode'];
type Element = DefaultTreeAdapterMap['element'];

const voidTags = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const renamed = new Map([
  ['class', 'className'], ['for', 'htmlFor'], ['tabindex', 'tabIndex'], ['readonly', 'readOnly'], ['maxlength', 'maxLength'],
  ['colspan', 'colSpan'], ['rowspan', 'rowSpan'], ['srcset', 'srcSet'], ['crossorigin', 'crossOrigin'], ['autocomplete', 'autoComplete'],
  ['autofocus', 'autoFocus'], ['contenteditable', 'contentEditable'], ['xlink:href', 'xlinkHref'], ['xmlns:xlink', 'xmlnsXlink'],
  ['xml:space', 'xmlSpace'], ['enterkeyhint', 'enterKeyHint'], ['inputmode', 'inputMode'], ['spellcheck', 'spellCheck'],
  ['checked', 'defaultChecked'],
]);
const formValues = new Set(['input', 'textarea', 'select']);
const booleans = new Set(['disabled', 'hidden', 'required', 'multiple', 'defaultChecked', 'readOnly', 'autoFocus', 'selected', 'open']);
const camel = (name: string) => name.replace(/[-:]([a-z])/gu, (_match, letter: string) => letter.toUpperCase());

function attributeName(name: string) {
  if (name.startsWith('data-') || name.startsWith('aria-')) return name;
  return renamed.get(name) ?? (name.includes('-') || name.includes(':') ? camel(name) : name);
}

function styleObject(css: string) {
  const entries = css.split(';').map((rule) => rule.split(/:(.*)/su)).filter(([key, value]) => key?.trim() && value?.trim())
    .map(([key, value]) => {
      const property = key!.trim();
      return `${JSON.stringify(property.startsWith('--') ? property : camel(property.toLowerCase()))}: ${JSON.stringify(value!.trim())}`;
    });
  return `{{ ${entries.join(', ')} }}`;
}

function attribute({ name, value }: { name: string; value: string }, tag: string) {
  if (name === 'style') return `style=${styleObject(value)}`;
  const jsxName = name === 'value' && formValues.has(tag) ? 'defaultValue' : attributeName(name);
  if (booleans.has(jsxName) && (value === '' || value === name)) return jsxName;
  return /["\\\n{}]/u.test(value) ? `${jsxName}={${JSON.stringify(value)}}` : `${jsxName}="${value}"`;
}

function text(value: string) {
  const trimmed = value.replace(/\s+/gu, ' ');
  if (!trimmed.trim()) return '';
  return /[<>{}&]/u.test(trimmed) ? `{${JSON.stringify(trimmed)}}` : trimmed;
}

function element(node: Element, depth: number): string {
  const pad = '  '.repeat(depth);
  const attributes = node.attrs.map((item) => attribute(item, node.tagName));
  if (node.tagName === 'style') {
    const css = node.childNodes.filter(defaultTreeAdapter.isTextNode).map(({ value }) => value).join('');
    return `${pad}<style dangerouslySetInnerHTML={{ __html: ${JSON.stringify(css)} }} />`;
  }
  const open = `${pad}<${node.tagName}${attributes.length ? ' ' + attributes.join(' ') : ''}`;
  const content = node.tagName === 'template' ? [] : node.childNodes;
  const children = content.map((child) => render(child, depth + 1)).filter(Boolean);
  if (voidTags.has(node.tagName) || !children.length) return `${open} />`;
  return `${open}>\n${children.join('\n')}\n${pad}</${node.tagName}>`;
}

function render(node: Node, depth: number): string {
  if (defaultTreeAdapter.isTextNode(node)) {
    const value = text(node.value);
    return value && '  '.repeat(depth) + value;
  }
  if (defaultTreeAdapter.isElementNode(node)) return element(node, depth);
  return '';
}

export function componentName(title: string, used: Set<string>) {
  const base = title.replace(/[^A-Za-z0-9 ]+/gu, ' ').split(/\s+/u).filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1)).join('') || 'Screen';
  let name = /^[A-Za-z]/u.test(base) ? base : 'Screen' + base;
  if (!name.endsWith('Screen')) name += 'Screen';
  for (let index = 2; used.has(name); index++) name = name.replace(/\d*$/u, String(index));
  used.add(name);
  return name;
}

/** Converts a static screen fragment into a React function component that uses the exported Tailwind stylesheet. */
export function screenComponent(name: string, html: string) {
  const nodes = parseFragment(html).childNodes.map((node) => render(node, 2)).filter(Boolean);
  return `export default function ${name}() {\n  return (\n    <>\n${nodes.join('\n')}\n    </>\n  );\n}\n`;
}

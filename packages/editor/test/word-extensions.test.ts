import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultPage, pageMargins, pageSizes, ParagraphOptions, PageProperties } from '../src/word-extensions.js';

type Attribute = { parseHTML?: (element: HTMLElement) => unknown; renderHTML?: (props: Record<string, unknown>) => unknown };

function element({ style = {}, attributes = {} }: { style?: Record<string, string>; attributes?: Record<string, string> }) {
  return { style, getAttribute: (name: string) => attributes[name] ?? null } as unknown as HTMLElement;
}

test('page setup constants default to US Letter', () => {
  assert.deepEqual([...pageSizes], ['letter', 'a4', 'legal']);
  assert.deepEqual([...pageMargins], ['normal', 'narrow', 'wide']);
  assert.deepEqual(defaultPage, { size: 'letter', margin: 'normal', orientation: 'portrait' });
});

test('paragraph options clamp indent and whitelist alignment, spacing and style', () => {
  const attributes = ParagraphOptions.config.addGlobalAttributes?.()[0]?.attributes as Record<string, Attribute>;
  assert.equal(attributes['align']?.parseHTML?.(element({ style: { textAlign: 'center' } })), 'center');
  assert.equal(attributes['align']?.parseHTML?.(element({ style: { textAlign: 'middle' } })), null);
  assert.deepEqual(attributes['align']?.renderHTML?.({ align: 'right' }), { style: 'text-align: right' });
  assert.deepEqual(attributes['align']?.renderHTML?.({ align: null }), {});
  assert.equal(attributes['indent']?.parseHTML?.(element({ style: { marginInlineStart: '500px' } })), 8);
  assert.equal(attributes['indent']?.parseHTML?.(element({})), 0);
  assert.deepEqual(attributes['indent']?.renderHTML?.({ indent: 2 }), { style: 'margin-inline-start: 48px' });
  assert.equal(attributes['spacing']?.parseHTML?.(element({ style: { lineHeight: '1.5' } })), '1.5');
  assert.equal(attributes['paragraphStyle']?.parseHTML?.(element({ attributes: { 'data-paragraph-style': 'title' } })), 'title');
});

test('page properties fall back to letter, normal and portrait', () => {
  const attributes = PageProperties.config.addAttributes?.() as Record<string, Attribute>;
  assert.equal(attributes['size']?.parseHTML?.(element({ attributes: { 'data-page-size': 'a4' } })), 'a4');
  assert.equal(attributes['size']?.parseHTML?.(element({ attributes: { 'data-page-size': 'tabloid' } })), 'letter');
  assert.equal(attributes['margin']?.parseHTML?.(element({ attributes: { 'data-page-margin': 'wide' } })), 'wide');
  assert.equal(attributes['orientation']?.parseHTML?.(element({ attributes: { 'data-orientation': 'landscape' } })), 'landscape');
  assert.deepEqual(attributes['orientation']?.renderHTML?.({ orientation: 'portrait' }), { 'data-orientation': 'portrait' });
});

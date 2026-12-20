import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import parser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import { defaultPage, pageMargins, pageSizes, ParagraphOptions, PageProperties } from '../src/word-extensions.js';

type Attribute = { parseHTML?: (element: HTMLElement) => unknown; renderHTML?: (props: Record<string, unknown>) => unknown };

function attributeHook<Hook extends keyof Attribute>(
  attributes: Record<string, Attribute> | undefined,
  name: string,
  kind: Hook,
) {
  const hook = attributes?.[name]?.[kind];
  assert.ok(typeof hook === 'function', `Expected a ${kind} hook for the ${name} attribute`);
  return hook;
}

function element({ style = {}, attributes = {} }: { style?: Record<string, string>; attributes?: Record<string, string> }) {
  return { style, getAttribute: (name: string) => attributes[name] ?? null } as unknown as HTMLElement;
}

test('word extension tests stay within classic complexity 10', () => {
  const source = readFileSync(new URL(import.meta.url), 'utf8');
  const diagnostics = new Linter().verify(source, {
    languageOptions: { parser },
    rules: { complexity: ['error', { max: 10, variant: 'classic' }] },
  });
  assert.deepEqual(diagnostics.map(({ message }) => message), []);
});

test('page setup constants default to US Letter', () => {
  assert.deepEqual([...pageSizes], ['letter', 'a4', 'legal']);
  assert.deepEqual([...pageMargins], ['normal', 'narrow', 'wide']);
  assert.deepEqual(defaultPage, { size: 'letter', margin: 'normal', orientation: 'portrait' });
});

test('paragraph options parse and clamp indent and whitelist alignment, spacing and style', () => {
  const attributes = ParagraphOptions.config.addGlobalAttributes?.()[0]?.attributes;
  assert.equal(attributeHook(attributes, 'align', 'parseHTML')(element({ style: { textAlign: 'center' } })), 'center');
  assert.equal(attributeHook(attributes, 'align', 'parseHTML')(element({ style: { textAlign: 'middle' } })), null);
  assert.equal(attributeHook(attributes, 'indent', 'parseHTML')(element({ style: { marginInlineStart: '500px' } })), 8);
  assert.equal(attributeHook(attributes, 'indent', 'parseHTML')(element({})), 0);
  assert.equal(attributeHook(attributes, 'spacing', 'parseHTML')(element({ style: { lineHeight: '1.5' } })), '1.5');
  assert.equal(attributeHook(attributes, 'paragraphStyle', 'parseHTML')(element({ attributes: { 'data-paragraph-style': 'title' } })), 'title');
});

test('paragraph options render alignment and indent', () => {
  const attributes = ParagraphOptions.config.addGlobalAttributes?.()[0]?.attributes;
  assert.deepEqual(attributeHook(attributes, 'align', 'renderHTML')({ align: 'right' }), { style: 'text-align: right' });
  assert.deepEqual(attributeHook(attributes, 'align', 'renderHTML')({ align: null }), {});
  assert.deepEqual(attributeHook(attributes, 'indent', 'renderHTML')({ indent: 2 }), { style: 'margin-inline-start: 48px' });
});

test('page properties fall back to letter, normal and portrait', () => {
  const attributes = PageProperties.config.addAttributes?.();
  assert.equal(attributeHook(attributes, 'size', 'parseHTML')(element({ attributes: { 'data-page-size': 'a4' } })), 'a4');
  assert.equal(attributeHook(attributes, 'size', 'parseHTML')(element({ attributes: { 'data-page-size': 'tabloid' } })), 'letter');
  assert.equal(attributeHook(attributes, 'margin', 'parseHTML')(element({ attributes: { 'data-page-margin': 'wide' } })), 'wide');
  assert.equal(attributeHook(attributes, 'orientation', 'parseHTML')(element({ attributes: { 'data-orientation': 'landscape' } })), 'landscape');
  assert.equal(attributeHook(attributes, 'orientation', 'parseHTML')(element({ attributes: { 'data-orientation': 'sideways' } })), 'portrait');
});

test('page properties render orientation', () => {
  const attributes = PageProperties.config.addAttributes?.();
  assert.deepEqual(attributeHook(attributes, 'orientation', 'renderHTML')({ orientation: 'portrait' }), { 'data-orientation': 'portrait' });
});

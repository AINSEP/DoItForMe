import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import * as React from 'react';
import { JSDOM } from 'jsdom';
import { blankSlide, maxSlideHtml } from '@difm/contracts';
import { applySlideHtmlInput, formatSlideHtml } from '../core/slide-html-display.js';
import type { DocumentsUi } from '../react/ports.js';
import { SlideInspector } from '../react/slides/SlideInspector.js';

const source = '<div><section><p><em>first</em> <strong>second</strong></p></section><pre>  a\r\n    b</pre><textarea>  c\n  d</textarea></div>';

test('keeps inline spacing and raw text while indenting structural HTML', () => {
  const shown = formatSlideHtml(source);
  assert.match(shown, /\n +<section>/u);
  assert.ok(shown.includes('<em>first</em> <strong>second</strong>'));
  assert.ok(shown.includes('<pre>  a\r\n    b</pre>'));
  assert.ok(shown.includes('<textarea>  c\n  d</textarea>'));
  const normalized = shown.replace(/\r\n/gu, '\n');
  assert.equal(applySlideHtmlInput({ source, shown: normalized, typed: normalized.replace('  d', '    d') }), source.replace('  d', '    d'));
  const full = '<div><div>' + 'x'.repeat(maxSlideHtml - 22) + '</div></div>';
  assert.equal(formatSlideHtml(full), full);
});

test('opening, formatting, and closing the inspector creates no draft edit', async (context) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  Object.assign(globalThis, { React, window, document: window.document, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  context.after(async () => { await act(async () => root.unmount()); window.close(); });
  const ui = {
    useT: () => (message: string) => message,
    IconButton: ({ label, onClick }: { label: string; onClick?: () => void }) =>
      <button type="button" aria-label={label} onClick={onClick} />,
  } as unknown as DocumentsUi;
  const edits: unknown[] = [];
  const content = { ...blankSlide('html', 'Garden', ''), layout: 'html' as const, html: source, section: '', footnote: '', chrome: true };
  await act(async () => root.render(<SlideInspector ui={ui} content={content} bridge={{}} update={(slide) => edits.push(slide)} disabled={false} />));
  assert.match(host.querySelector<HTMLTextAreaElement>('.difm-slide-code')!.value, /\n +<section>/u);
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Format source display"]')!.click());
  await act(async () => root.render(null));
  assert.deepEqual(edits, []);
});

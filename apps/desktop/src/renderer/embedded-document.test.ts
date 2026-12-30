import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import * as React from 'react';
import { openEditorDom } from './editor-test-dom.ts';

const png = 'data:image/png;base64,iVBORw0KGgo=';
type Live = { apply(operation: { type: 'read' } | { type: 'update'; revision: number; html: string }): { revision: number; html: string } | undefined };

/** The app's Document component with made-up ports. Every translated text is marked with `~`. */
async function openScreen(test: TestContext) {
  const { window, document, root } = await openEditorDom(test);
  const { loadEmbeddedEditor } = await import('@difm/views-design/react');
  const { default: EmbeddedEditor } = await loadEmbeddedEditor();
  const live: Live[] = [];
  const fetches = test.mock.fn(async () => assert.fail('The page must never fetch a typed address'));
  test.mock.method(globalThis, 'fetch', fetches);
  Object.assign(window, { fetch: fetches });
  const read = test.mock.fn(async (_url: string) => ({ image: png }));
  const ui = {
    t: (key: string) => `~${key}`, readImageUrl: read, useImageSource: () => undefined,
    open: async () => ({ kind: 'Document', title: 'Report', revision: 1, pending: 0, canUndo: false, html: '<p>Made-up text</p>' }),
    onChanged: () => () => {}, onNotesChanged: () => undefined, selection: async () => ({}), reportSelection: () => {},
    patch: async () => undefined,
    registerLiveDocument: (_address: unknown, handlers: Live) => { live.push(handlers); return () => {}; },
    focusDocument: () => {}, selectObject: () => {}, clearObject: () => {}, pageEntity: () => ({}),
    Glyph: () => null, EditorGlyph: () => null, FileTools: () => null, FileDropHint: () => null,
    IconButton: ({ label }: { label: string }) => React.createElement('button', { type: 'button', 'aria-label': label }),
    useFileDrop: () => ({ visible: false, label: '', over: false, busy: false, error: '', status: '' }),
  };
  const render = async (key: string) => React.act(async () => root.render(React.createElement(EmbeddedEditor, {
    key, id: 'item', title: 'Report', readOnly: false, ui: ui as never,
  })));
  await render('first');
  await React.act(async () => { await new Promise((done) => setTimeout(done, 50)); });
  const press = (label: string) => React.act(async () => {
    const found = [...document.querySelectorAll('button')].find((item) => item.getAttribute('aria-label') === label || item.textContent === label);
    assert.ok(found, label);
    found.click();
  });
  return { window, document, render, press, live, read, fetches };
}

it('reads a typed image address through the app reader only, even with no Library images', async (test) => {
  const { window, document, press, read, fetches } = await openScreen(test);
  await press('~Image');
  const input = document.querySelector<HTMLInputElement>('input[type=url]')!;
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, 'https://example.invalid/map.png');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await press('~Fetch and insert image');
  await React.act(async () => { await new Promise((done) => setTimeout(done, 20)); });
  assert.deepEqual(read.mock.calls.map((call) => call.arguments[0]), ['https://example.invalid/map.png']);
  assert.equal(fetches.mock.callCount(), 0);
  assert.equal(document.querySelector('.jini-office-docs-editor-image img')?.getAttribute('src'), png);
});

it('keeps an upload to 2 MB and says why a larger one was refused', async (test) => {
  const { window, document } = await openScreen(test);
  const choose = async (size: number) => {
    const input = document.querySelector<HTMLInputElement>('input[type=file][accept^="image/"]')!;
    // Jini checks the file's first bytes, so the upload has to be a real PNG.
    const file = new window.File([Buffer.from(png.split(',')[1]!, 'base64')], 'map.png', { type: 'image/png' });
    Object.defineProperty(file, 'size', { value: size });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    await React.act(async () => { input.dispatchEvent(new window.Event('change', { bubbles: true })); });
    await React.act(async () => { await new Promise((done) => setTimeout(done, 20)); });
  };
  await choose(2_000_001);
  assert.equal(document.querySelector('[role=alert]')?.textContent, '~Choose a PNG, JPEG, GIF, or WebP image up to 2 MB.');
  assert.equal(document.querySelector('.jini-office-docs-editor-image'), null);
  await choose(2_000_000);
  // Compare text, not elements: printing a whole DOM node on failure runs the test out of memory.
  assert.equal(document.querySelector('[role=alert]')?.textContent, undefined);
  assert.ok(document.querySelector('.jini-office-docs-editor-image img'));
});

it('sends the editor labels through the app translation', async (test) => {
  const { document } = await openScreen(test);
  for (const label of ['~Undo', '~Redo', '~Bold', '~Link', '~Image', '~Table', '~Page view', '~Find and replace', '~Page setup']) {
    assert.ok(document.querySelector(`[aria-label="${label}"]`), label);
  }
});

it('never gives a reopened document a revision the assistant already holds', async (test) => {
  const { render, live } = await openScreen(test);
  const first = live.at(-1)!.apply({ type: 'read' })!;
  await render('second');
  await React.act(async () => { await new Promise((done) => setTimeout(done, 50)); });
  const reopened = live.at(-1)!;
  const second = reopened.apply({ type: 'read' })!;
  assert.notEqual(second.revision, first.revision);
  await React.act(async () => { assert.equal(reopened.apply({ type: 'update', revision: first.revision, html: '<p>Stale</p>' }), undefined); });
  await React.act(async () => { assert.match(reopened.apply({ type: 'update', revision: second.revision, html: '<p>Fresh</p>' })!.html, /Fresh/u); });
});

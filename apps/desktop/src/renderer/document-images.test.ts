import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import type { EditorImageSource } from '@difm/editor';

type EditorElement = HTMLElement & {
  editor?: { on(event: 'destroy', listener: () => void): void };
};

const testDocument = '<p>Test document</p>';
const png = 'data:image/png;base64,iVBORw0KGgo=';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const button = (document: Document, label: string) => {
  const match = [...document.querySelectorAll('button')].find((item) =>
    item.getAttribute('aria-label') === label || item.textContent === label);
  assert.ok(match, label);
  return match;
};

async function openDocument(test: TestContext, resolve?: EditorImageSource['resolve'], onChange = (_html: string) => {}) {
  const { window } = new JSDOM('<main></main>', { url: 'https://difm.test/', pretendToBeVisual: true });
  const { document } = window;
  // ProseMirror measures the selection when a queued focus command scrolls to it.
  Object.assign(window.Range.prototype, {
    getClientRects: () => [],
    getBoundingClientRect: () => new window.DOMRect(),
  });
  const globals = {
    window, document, HTMLElement: window.HTMLElement, Element: window.Element, Node: window.Node,
    DOMParser: window.DOMParser, MutationObserver: window.MutationObserver, FileReader: window.FileReader, Blob: window.Blob,
    getComputedStyle: window.getComputedStyle, ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const { WordProcessor } = await import('@difm/editor');
  const root = createRoot(document.body);
  test.after(async () => {
    // Tiptap exposes the editor on its DOM element for tests and destroys it after unmount.
    const editor = document.querySelector<EditorElement>('.tiptap')?.editor;
    const destroyed = editor && new Promise<void>((done) => editor.on('destroy', done));
    try {
      await React.act(() => root.unmount());
      await React.act(async () => {
        await destroyed;
        // A focus command can have already queued a frame before the editor was destroyed.
        await new Promise<void>((done) => window.requestAnimationFrame(() => done()));
      });
    } finally {
      window.close();
      for (const key of Object.keys(globals)) {
        if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
        else Reflect.deleteProperty(globalThis, key);
      }
    }
  });
  const render = (html: string, readOnly = false) => React.act(async () => root.render(React.createElement(WordProcessor, {
    html, readOnly, label: 'Document', Glyph: () => null, onChange, onSelection: () => {},
    imageSource: resolve ? { images: [], resolve } : undefined,
  })));
  return { document, window, render };
}

function imageLabel(document: Document) {
  return document.querySelector('.difm-editor-image')?.textContent;
}

it('renders an embedded raster image without calling the library resolver', async (test) => {
  const resolve = test.mock.fn(async () => undefined);
  const { document, render } = await openDocument(test, resolve);
  await render(`<img src="${png}" alt="Map">`);
  const image = document.querySelector('.difm-editor-image img');
  assert.equal(image?.getAttribute('src'), png);
  assert.equal(image?.getAttribute('alt'), 'Map');
  assert.equal(image?.getAttribute('draggable'), 'false');
  assert.equal(resolve.mock.callCount(), 0);
});

it('shows loading, displays the current library image, and ignores a superseded resolution', async (test) => {
  const first = deferred<string | undefined>();
  const second = deferred<string | undefined>();
  const resolve: EditorImageSource['resolve'] = ({ id }) => id === 'first' ? first.promise : second.promise;
  const { document, render } = await openDocument(test, resolve);
  await render('<span data-library-image="library-image:first" aria-label="First map"></span>');
  assert.equal(imageLabel(document), 'Loading {label}…');
  await render('<span data-library-image="library-image:second" aria-label="Second map"></span>');
  assert.equal(imageLabel(document), 'Loading {label}…');
  await React.act(async () => second.resolve(png));
  await React.act(async () => first.resolve('data:image/gif;base64,R0lGODlh'));
  const image = document.querySelector('.difm-editor-image img');
  assert.equal(image?.getAttribute('alt'), 'Second map');
  assert.equal(image?.getAttribute('src'), png);
});

it('renders the unavailable placeholder for an invalid reference or a rejected library lookup', async (test) => {
  const resolve = test.mock.fn(async () => { throw new Error('Asset missing'); });
  const { document, render } = await openDocument(test, resolve);
  await render('<span data-library-image="garbage"></span>');
  assert.equal(imageLabel(document), '{label} is unavailable in the Library.');
  assert.equal(resolve.mock.callCount(), 0);
  await render('<span data-library-image="library-image:missing" aria-label="Map"></span>');
  assert.equal(imageLabel(document), '{label} is unavailable in the Library.');
  assert.equal(resolve.mock.callCount(), 1);
});

type DocumentFixture = Awaited<ReturnType<typeof openDocument>>;

async function submitImage({ document, window, render }: DocumentFixture, url: string) {
  await render(testDocument);
  await React.act(async () => button(document, 'Image').click());
  const input = document.querySelector<HTMLInputElement>('input[type=url]');
  assert.ok(input);
  await React.act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    assert.ok(setValue);
    setValue.call(input, url);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await React.act(async () => button(document, 'Fetch and insert image').click());
}

for (const url of ['http://example.invalid/map.png', 'https://example@example.invalid/map.png', 'https://:fixture@example.invalid/map.png']) {
  it(`rejects a non-public HTTPS image URL (${url}) before fetching`, async (test) => {
    const fetch = test.mock.method(globalThis, 'fetch', async () => { throw new Error('Must not fetch'); });
    const fixture = await openDocument(test);
    const { document } = fixture;
    await submitImage(fixture, url);
    assert.equal(document.querySelector('[role=status]')?.textContent, 'Choose a public HTTPS image URL.');
    assert.equal(fetch.mock.callCount(), 0);
  });
}

const badResponses = [
  { reason: 'HTTP error', make: () => new Response('broken', { status: 404, headers: { 'content-type': 'image/png' } }) },
  { reason: 'unsupported image type', make: () => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } }) },
  { reason: 'oversized Content-Length', make: () => new Response('png', { headers: { 'content-type': 'image/png', 'content-length': '2000001' } }) },
  { reason: 'absent response body', make: () => new Response(null, { headers: { 'content-type': 'image/png' } }) },
];

for (const { reason, make } of badResponses) {
  it(`shows a helpful message for an image response with ${reason}`, async (test) => {
    test.mock.method(globalThis, 'fetch', async () => make());
    const fixture = await openDocument(test);
    const { document } = fixture;
    await submitImage(fixture, 'https://example.invalid/map.png');
    assert.equal(document.querySelector('[role=status]')?.textContent, 'Choose a PNG, JPEG, GIF, or WebP image up to 2 MB.');
    assert.equal(document.querySelector('.difm-editor-image'), null);
  });
}

it('cancels an image stream once its actual size exceeds the limit', async (test) => {
  const cancel = test.mock.fn();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(2_000_001)); },
    cancel,
  });
  test.mock.method(globalThis, 'fetch', async () => new Response(stream, { headers: { 'content-type': 'image/png' } }));
  const fixture = await openDocument(test);
  const { document } = fixture;
  await submitImage(fixture, 'https://example.invalid/map.png');
  assert.equal(document.querySelector('[role=status]')?.textContent, 'The image is larger than 2 MB.');
  assert.equal(cancel.mock.callCount(), 1);
});

it('fetches without credentials and inserts the streamed raster as a data image', { timeout: 3000 }, async (test) => {
  const changed = deferred<string>();
  const url = 'https://example.invalid/map.png';
  const fetch = test.mock.method(globalThis, 'fetch', async (_url: URL, _options: RequestInit) =>
    new Response(Uint8Array.from([137, 80, 78, 71]), { headers: { 'content-type': 'image/png; charset=binary' } }));
  const fixture = await openDocument(test, undefined, changed.resolve);
  const { document } = fixture;
  await submitImage(fixture, url);
  await React.act(async () => {
    const html = await changed.promise;
    assert.match(html, /src="data:image\/png;base64,iVBORw=="/u);
  });
  const [request, options] = fetch.mock.calls[0]?.arguments ?? [];
  assert.equal(String(request), url);
  assert.equal(options?.credentials, 'omit');
  assert.equal(options?.referrerPolicy, 'no-referrer');
  assert.equal(document.querySelector('[role=status]')?.textContent, 'Image inserted.');
  assert.equal(document.querySelector('.difm-editor-image img')?.getAttribute('src'), 'data:image/png;base64,iVBORw==');
});

async function uploadImage({ document, window, render }: DocumentFixture) {
  await render(testDocument);
  const input = document.querySelector<HTMLInputElement>('input[type=file]');
  assert.ok(input);
  const image = new window.File(['png'], 'map.png', { type: 'image/png' });
  Object.defineProperty(input, 'files', { value: [image] });
  await React.act(() => { input.dispatchEvent(new window.Event('change', { bubbles: true })); });
}

for (const source of ['URL', 'local file']) {
  it(`ignores a ${source} image read after the insert controls unmount`, { timeout: 3000 }, async (test) => {
    const changed = test.mock.fn();
    const fixture = await openDocument(test, undefined, changed);
    const { document, window, render } = fixture;
    const reading = deferred<FileReader>();
    test.mock.method(window.FileReader.prototype, 'readAsDataURL', function (this: FileReader) {
      reading.resolve(this);
    });
    if (source === 'URL') {
      test.mock.method(globalThis, 'fetch', async () => new Response('png', { headers: { 'content-type': 'image/png' } }));
      await submitImage(fixture, 'https://example.invalid/map.png');
    } else {
      await uploadImage(fixture);
    }
    const reader = await reading.promise;
    await render(testDocument, true);
    assert.equal(document.querySelector('input[type=file], input[type=url]'), null);
    Object.defineProperty(reader, 'result', { value: png });
    await React.act(() => { reader.dispatchEvent(new window.ProgressEvent('load')); });
    assert.equal(changed.mock.callCount(), 0);
    assert.equal(document.querySelector('.difm-editor-image'), null);
  });
}

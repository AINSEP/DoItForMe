import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import type { EditorImageSource } from '@difm/editor';
import type { ImageUrlResult } from '@difm/contracts';

type EditorElement = HTMLElement & {
  editor?: { on(event: 'destroy', listener: () => void): void; commands: { insertContent(html: string): boolean } };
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

async function openDocument(test: TestContext, resolve?: EditorImageSource['resolve'], onChange = (_html: string) => {},
  read: (url: string) => Promise<ImageUrlResult> = async () => ({ problem: 'unreachable' })) {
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
  const render = (html: string, readOnly = false, key = 'document') => React.act(async () => root.render(React.createElement(WordProcessor, {
    key, html, readOnly, label: 'Document', Glyph: () => null, onChange, onSelection: () => {},
    imageSource: resolve ? { images: [], resolve } : undefined,
    imageLink: { read },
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

for (const [problem, message] of [
  ['https', 'Use an https image address.'],
  ['private', 'That address is not a public one.'],
  ['size', 'The image is larger than 2 MB.'],
  ['type', 'That address is not a PNG, JPEG, GIF or WebP image.'],
  ['unreachable', "Couldn't reach that address."],
] as const) {
  it(`explains a refused image address (${problem}) and inserts nothing`, async (test) => {
    const fixture = await openDocument(test, undefined, undefined, async () => ({ problem }));
    const { document } = fixture;
    await submitImage(fixture, 'https://example.invalid/map.png');
    assert.equal(document.querySelector('[role=status]')?.textContent, message);
    assert.equal(document.querySelector('.difm-editor-image'), null);
  });
}

it('says the address could not be reached when the read fails', async (test) => {
  const fixture = await openDocument(test, undefined, undefined, async () => { throw new Error('Failed to fetch'); });
  await submitImage(fixture, 'https://example.invalid/map.png');
  assert.equal(fixture.document.querySelector('[role=status]')?.textContent, "Couldn't reach that address.");
});

it('reads through the injected reader and inserts the data image', { timeout: 3000 }, async (test) => {
  const changed = deferred<string>();
  const url = 'https://example.invalid/map.png';
  const read = test.mock.fn(async (_url: string): Promise<ImageUrlResult> => ({ image: png }));
  const fixture = await openDocument(test, undefined, changed.resolve, read);
  const { document } = fixture;
  await submitImage(fixture, url);
  await React.act(async () => { assert.match(await changed.promise, /src="data:image\/png;base64,iVBORw0KGgo="/u); });
  assert.deepEqual(read.mock.calls.map((call) => call.arguments[0]), [url]);
  assert.equal(document.querySelector('[role=status]')?.textContent, 'Image inserted.');
  assert.equal(document.querySelector('.difm-editor-image img')?.getAttribute('src'), png);
});

it('ignores a URL image read after the insert controls unmount', { timeout: 3000 }, async (test) => {
  const changed = test.mock.fn();
  const reading = deferred<ImageUrlResult>();
  const fixture = await openDocument(test, undefined, changed, () => reading.promise);
  const { document, render } = fixture;
  await submitImage(fixture, 'https://example.invalid/map.png');
  await render(testDocument, true);
  assert.equal(document.querySelector('input[type=file], input[type=url]'), null);
  await React.act(async () => reading.resolve({ image: png }));
  assert.equal(changed.mock.callCount(), 0);
  assert.equal(document.querySelector('.difm-editor-image'), null);
});

async function uploadImage({ document, window, render }: DocumentFixture) {
  await render(testDocument);
  const input = document.querySelector<HTMLInputElement>('input[type=file]');
  assert.ok(input);
  const image = new window.File(['png'], 'map.png', { type: 'image/png' });
  Object.defineProperty(input, 'files', { value: [image] });
  await React.act(() => { input.dispatchEvent(new window.Event('change', { bubbles: true })); });
}

it('ignores a local file image read after the insert controls unmount', { timeout: 3000 }, async (test) => {
  const changed = test.mock.fn();
  const fixture = await openDocument(test, undefined, changed);
  const { document, window, render } = fixture;
  const reading = deferred<FileReader>();
  test.mock.method(window.FileReader.prototype, 'readAsDataURL', function (this: FileReader) {
    reading.resolve(this);
  });
  await uploadImage(fixture);
  const reader = await reading.promise;
  await render(testDocument, true);
  assert.equal(document.querySelector('input[type=file], input[type=url]'), null);
  Object.defineProperty(reader, 'result', { value: png });
  await React.act(() => { reader.dispatchEvent(new window.ProgressEvent('load')); });
  assert.equal(changed.mock.callCount(), 0);
  assert.equal(document.querySelector('.difm-editor-image'), null);
});

it('reopens saved document HTML with the same font, size and text colour', async (test) => {
  const changed = deferred<string>();
  const { document, render } = await openDocument(test, undefined, changed.resolve);
  await render('<p>Test document</p>');
  const editor = document.querySelector<EditorElement>('.tiptap')?.editor;
  assert.ok(editor);
  await React.act(async () => {
    assert.equal(editor.commands.insertContent('<span style="font-family: Georgia; font-size: 18pt; color: #245678">Styled text</span>'), true);
  });
  const saved = await changed.promise;
  await render(saved, false, 'reopened');
  const reopened = document.querySelector<EditorElement>('.tiptap')?.editor;
  assert.ok(reopened);
  assert.notEqual(reopened, editor);
  const span = [...document.querySelectorAll<HTMLElement>('.tiptap span')].find(({ textContent }) => textContent === 'Styled text');
  assert.deepEqual([span?.style.fontFamily, span?.style.fontSize, span?.style.color], ['Georgia', '18pt', 'rgb(36, 86, 120)']);
});

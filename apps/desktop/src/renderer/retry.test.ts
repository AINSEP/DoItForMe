import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import * as React from 'react';
import { useSearch } from '@difm/chat/react';
import { CustomPage, EmbeddedSource, loadEmbeddedEditor, usePluginMount, useSavedViews, useView } from '@difm/views-design/react';
import { useTaskQuery } from './shared/task-query.ts';
import { openEditorDom } from './editor-test-dom.ts';

const settle = () => React.act(async () => { await new Promise((done) => setTimeout(done, 250)); });

async function screen(test: TestContext) {
  const dom = await openEditorDom(test);
  const render = async (element: React.ReactElement) => { await React.act(async () => dom.root.render(element)); await settle(); };
  const retryButton = (label = 'Retry') => [...dom.document.querySelectorAll('button')].find((button) => button.textContent === label);
  const retry = async (label = 'Retry') => {
    const button = retryButton(label);
    assert.ok(button, 'a Retry button after a failed load');
    await React.act(async () => { button.click(); });
    await settle();
  };
  return { ...dom, render, retry, retryButton };
}

/** A load that fails once, then answers. */
function once<T>(value: T) {
  let calls = 0;
  const load = async () => { if (++calls === 1) throw new Error('offline'); return value; };
  return { load, calls: () => calls };
}

/** Renders one hook and shows its state as text, with its retry as a button. */
function Probe({ use }: { use: () => { text: string; retry?: (() => void) | undefined; failed: boolean } }) {
  const { text, retry, failed } = use();
  return React.createElement(React.Fragment, null, React.createElement('p', null, text),
    failed && React.createElement('button', { type: 'button', onClick: retry }, 'Retry'));
}
const probe = (use: React.ComponentProps<typeof Probe>['use']) => React.createElement(Probe, { use });

it('runs a failed chat history search again, once', async (test) => {
  const { document, render, retry, retryButton } = await screen(test);
  const search = once([{ messageId: 'm' }]);
  await render(probe(() => {
    const result = useSearch({ search: search.load as never, open: true, term: 'kale' });
    return { text: String(result?.hits.length ?? 'searching'), retry: result?.retry, failed: Boolean(result?.failed) };
  }));
  await retry();
  assert.deepEqual([search.calls(), document.querySelector('p')?.textContent, retryButton()], [2, '1', undefined]);
});

const bridge = (request: () => Promise<unknown>) => ({ request, onChanged: () => () => {} }) as never;

it('reads the saved views again after a failed load', async (test) => {
  const { document, render, retry, retryButton } = await screen(test);
  const list = once([{ id: 'a' }]);
  const views = bridge(list.load);
  await render(probe(() => {
    const saved = useSavedViews(views);
    return { text: String(saved.views.length), retry: saved.retry, failed: Boolean(saved.error) };
  }));
  await retry();
  assert.deepEqual([list.calls(), document.querySelector('p')?.textContent, retryButton()], [2, '1', undefined]);
});

it('opens a view again after a failed load', async (test) => {
  const { document, render, retry } = await screen(test);
  const get = once({ id: 'a', revision: 1 });
  const views = bridge(get.load);
  const events = { onRevision: () => () => {} };
  await render(probe(() => {
    const { view, error, retry } = useView(views, 'a', false, events);
    return { text: view?.id ?? 'none', retry, failed: Boolean(error) };
  }));
  await retry();
  assert.deepEqual([get.calls(), document.querySelector('p')?.textContent], [2, 'a']);
});

it('opens a plugin page again after a failed load', async (test) => {
  const { document, render, retry } = await screen(test);
  const open = once({ token: 'mounted' });
  const ports = { mount: open.load as never, release: async () => {}, reportRelease: () => {} };
  await render(probe(() => {
    const { mount, error, retry } = usePluginMount(ports, 'plugin/a/b', 'digest');
    return { text: mount?.token ?? 'none', retry, failed: Boolean(error) };
  }));
  await retry();
  assert.deepEqual([open.calls(), document.querySelector('p')?.textContent], [2, 'mounted']);
});

it('reads a failed task query again', async (test) => {
  const { document, render, retry, retryButton } = await screen(test);
  const list = once(['task']);
  const read = () => list.load();
  await render(probe(() => {
    const { data, error, retry } = useTaskQuery({ bridge: undefined, read });
    return { text: data?.[0] ?? 'none', retry, failed: Boolean(error) };
  }));
  await retry();
  assert.deepEqual([list.calls(), document.querySelector('p')?.textContent, retryButton()], [2, 'task', undefined]);
});

const plain = (key: string) => key;

it('loads the source list again and keeps what was typed', async (test) => {
  const { window, document, render, retry } = await screen(test);
  let fail = true;
  const list = async () => { if (fail) throw new Error('offline'); return [{ id: '1', title: 'Budget' }] as never; };
  await render(React.createElement(EmbeddedSource, { kind: 'Spreadsheet', initial: 'OFFICE:typed', t: plain, list }));
  const reference = document.querySelector<HTMLInputElement>('input[name=reference]')!;
  fail = false;
  await retry();
  assert.equal(reference.value, 'OFFICE:typed');
  assert.ok([...document.querySelectorAll('option')].some((option) => option.textContent === 'Budget'));
  assert.equal(window.document.querySelector('[role=status]'), null);
});

const customUi = (route: string, over: object) => ({
  t: plain, route: new URLSearchParams(route), PageHeading: () => null, EmptyState: () => null, ...over,
}) as never;

it('loads the template catalog and a template review again after a failed load', async (test) => {
  const { document, render, retry } = await screen(test);
  const search = once([]);
  const views = bridge(search.load);
  await render(React.createElement(CustomPage, { bridge: views, pages: [], error: '', ui: customUi('catalog=1', {}) }));
  await retry();
  assert.equal(search.calls(), 2);
  assert.match(document.body.textContent ?? '', /No matching templates/u);
  const review = once({ token: 't', blockers: [], components: [], preview: {}, entry: { title: 'Habits', collections: [] } });
  await render(React.createElement(CustomPage, { key: 'review', bridge: views, pages: [], error: '',
    ui: customUi('template=a%2Fb', { review: review.load, ViewCanvas: () => null }) }));
  await retry();
  assert.match(document.body.textContent ?? '', /Habits/u);
});

it('offers Retry on the saved pages of Custom when the list did not load', async (test) => {
  const { render, retry } = await screen(test);
  let retried = 0;
  await render(React.createElement(CustomPage, { bridge: bridge(async () => []), pages: [], error: 'Could not load saved views.',
    retry: () => { retried++; }, ui: customUi('', {}) }));
  await retry();
  assert.equal(retried, 1);
});

it('opens the editor again after a failed load, and offers no retry for a failed action', async (test) => {
  const { render, retry, retryButton, document } = await screen(test);
  const { default: EmbeddedEditor } = await loadEmbeddedEditor();
  const open = once({ kind: 'Document', title: 'Report', revision: 1, pending: 1, canUndo: true, html: '<p>Made-up text</p>' });
  const ui = {
    t: plain, open: open.load, onChanged: () => () => {}, onNotesChanged: () => undefined, useImageSource: () => undefined,
    patch: async () => { throw new Error('refused'); }, selection: async () => ({}), reportSelection: () => {},
    registerLiveDocument: () => () => {}, focusDocument: () => {}, selectObject: () => {}, clearObject: () => {}, pageEntity: () => ({}),
    Glyph: () => null, EditorGlyph: () => null, FileTools: () => null, FileDropHint: () => null,
    IconButton: ({ label, onClick }: { label: string; onClick?: () => void }) => React.createElement('button', { type: 'button', onClick }, label),
    useFileDrop: () => ({ visible: false, label: '', over: false, busy: false, error: '', status: '' }),
  };
  await render(React.createElement(EmbeddedEditor, { id: 'item', title: 'Report', readOnly: false, ui: ui as never }));
  await retry();
  assert.equal(open.calls(), 2);
  assert.match(document.body.textContent ?? '', /Made-up text/u);
  await retry('Undo suggestion');
  assert.ok(document.querySelector('[role=alert]'));
  assert.equal(retryButton(), undefined);
});

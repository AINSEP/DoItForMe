import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { pdfsHash, type PdfBridge } from '@difm/contracts';
import { loadPdfsPage, type DocumentsUi } from '@difm/documents/react';

test('the PDFs Viewer back arrow requests workspace history with the default Folders fallback', async (t) => {
  const dom = new JSDOM('<main></main>');
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const root = createRoot(dom.window.document.querySelector('main')!);
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });

  const { default: PdfsPage } = await loadPdfsPage();
  const invoke = t.mock.fn((..._args: unknown[]) => new Promise<never>(() => {}));
  const translate = (message: string) => message;
  const ui: Partial<DocumentsUi> = {
    useT: () => translate,
    usePageHash: () => pdfsHash('80000000-0000-4000-8000-000000000000'),
    IconButton: ({ label, onClick }) => createElement('button', { onClick, 'aria-label': label }),
    invoke,
    readPdfView: async () => new Promise(() => {}),
    bindPdfViewer: () => ({ open: async () => { throw new Error('The PDF has not loaded'); } }),
  };
  const pdf: Partial<PdfBridge> = {
    read: () => new Promise<never>(() => {}),
    onViewChanged: () => () => {},
  };
  await act(async () => root.render(createElement(PdfsPage, {
    ui: ui as DocumentsUi,
    pdf: pdf as PdfBridge,
    library: {} as Parameters<typeof PdfsPage>[0]['library'],
    usePdfListHook: () => ({ entries: [], error: '', retry: () => {} }),
    usePageActionHook: () => ({ status: '', error: '', busy: false, run: async () => {} }),
    useImportsHook: () => ({ importing: false, pick: () => undefined, drop: () => {} }),
  })));
  const back = dom.window.document.querySelector<HTMLButtonElement>('.difm-pdfs-open-head button[aria-label="Go back"]');
  assert.ok(back);
  await act(async () => back.click());
  assert.deepEqual(invoke.mock.calls.map(({ arguments: args }) => args), [['files.back', { fromViewer: true }]]);
});

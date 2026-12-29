import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement, type ComponentProps, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import type { PdfBridge } from '@difm/contracts';
import { loadPdfFile, type DocumentsUi } from '@difm/documents/react';

const id = '80000000-0000-4000-8000-000000000001';
const field = { name: 'name', label: 'Name', type: 'text', value: '', options: [], readOnly: false, required: false, widgets: [] };

test('form entries survive closing the PDF, until they are saved as a copy', async (t) => {
  const dom = new JSDOM('<main></main>');
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  let root: Root | undefined;
  t.after(async () => {
    await act(async () => root?.unmount());
    dom.window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });

  // React reads the DOM globals once, as it loads, so it loads after them.
  const { createRoot } = await import('react-dom/client');
  const { default: PdfFile } = await loadPdfFile();
  const translate = (message: string) => message;
  const never = () => new Promise<never>(() => {});
  const invoke = t.mock.fn(async (command: string) => command === 'pdf.fill'
    ? { kind: 'ok', value: { drafts: [{ id: 'copy' }] } } : never());
  const ui = {
    useT: () => translate, useFormats: () => ({ t: translate, number: String }), diagnostic: (message: string) => message,
    invoke, bindPdfViewer: () => ({ open: never }), selectAssistantObject: () => {}, clearAssistantObject: () => {},
    RecordBacklinks: () => null, IconButton: () => null, readPdfView: never,
    ViewerSheet: ({ content, children }: { content: ReactNode; children: ReactNode }) => createElement('div', null, content, children),
  } as unknown as DocumentsUi;
  // A fillable, unsigned form, with no page widgets so its inputs sit in the field list.
  const file = { bytes: new Uint8Array(), electronicSigned: false,
    inspection: { kind: 'ok', value: { fields: [field], pageSizes: [], xfa: true, acroFormFallback: true, signed: false, encrypted: false } } };
  const bridge = { onViewChanged: () => () => {}, onChanged: () => () => {}, signingState: never } as unknown as PdfBridge;
  const view = { state: { panel: 'fields', panelOpen: true, sheetHeight: 300, page: 1, zoom: 100, findOpen: false, focusedFormField: null },
    error: '', change: () => {}, observePage: () => {}, rotate: () => {}, move: () => {}, start: () => {} };
  const props = { ui, id, bridge, signRoute: false, usePdfFileHook: () => ({ file, error: '' }), usePdfViewHook: () => view };
  const open = async () => {
    await act(async () => root?.unmount());
    root = createRoot(dom.window.document.querySelector('main')!);
    await act(async () => root!.render(createElement(PdfFile, props as unknown as ComponentProps<typeof PdfFile>)));
    return dom.window.document.querySelector<HTMLInputElement>('input[aria-label="Name"]')!;
  };
  const type = async (input: HTMLInputElement, value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });

  await type(await open(), 'Ada Lovelace');
  assert.equal((await open()).value, 'Ada Lovelace');

  const save = [...dom.window.document.querySelectorAll('button')].find((button) => button.textContent === 'Save edited copy')!;
  await act(async () => save.click());
  assert.equal((await open()).value, '');
});

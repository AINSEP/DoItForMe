import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import * as React from 'react';
import { JSDOM } from 'jsdom';
import { formatPdfSigningDate, type PdfSigningField } from '@jini-ai/office/pdf';
import type { DocumentsUi } from '../react/ports.js';
import { ApplySigningField } from '../react/pdf/SigningFieldDialogs.js';

test('a picked signing date is shown in local form and submitted as an ISO day', async (context) => {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  Object.assign(globalThis, { React, window, document: window.document, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true });
  window.HTMLDialogElement.prototype.showModal = () => {};
  const { createRoot } = await import('react-dom/client');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  context.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  const applied: unknown[] = [];
  const ui = {
    useT: () => (message: string) => message,
    IconButton: () => null,
    DatePicker: ({ onSelect }: { onSelect: (day: string) => void }) =>
      <button type="button" data-pick onClick={() => onSelect('2026-05-12')} />,
  } as unknown as DocumentsUi;
  const field = { id: 'field', kind: 'date', signer: '', required: true, page: 1 } as unknown as PdfSigningField;
  await act(async () => root.render(<ApplySigningField ui={ui} field={field} busy={false} error=""
    close={() => {}} adopt={() => {}} apply={(change) => { applied.push(change); }} />));

  await act(async () => host.querySelector<HTMLButtonElement>('[data-pick]')!.click());
  assert.equal(host.querySelector<HTMLInputElement>('input')!.value, formatPdfSigningDate('2026-05-12'));
  await act(async () => host.querySelector<HTMLButtonElement>('button.is-primary')!.click());

  assert.deepEqual(applied, [{ action: 'apply', fieldId: 'field', text: '2026-05-12' }]);
});

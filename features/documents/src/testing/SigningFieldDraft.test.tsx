import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, useState, type ComponentProps } from 'react';
import * as React from 'react';
import { JSDOM } from 'jsdom';
import type { PdfBridge } from '@difm/contracts';
import type { PdfSigningField } from '@jini-ai/office/pdf';
import type { DocumentsUi } from '../react/ports.js';
import { PdfSigningWorkspace } from '../react/pdf/PdfSigningWorkspace.js';

const field = (id: string, signer: string): PdfSigningField => ({
  id, kind: 'text', page: 1, x: 0.25, y: 0.25, width: 0.25, height: 0.125, required: true, signer,
});

test('unsaved field settings survive opening another field, and Cancel discards them', async (context) => {
  const { window } = new JSDOM('<main></main>');
  Object.assign(globalThis, { React, window, document: window.document, HTMLElement: window.HTMLElement,
    Element: window.Element, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: () => 0, cancelAnimationFrame: () => {} });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  context.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  const t = (message: string) => message;
  const ui = {
    useT: () => t, useFormats: () => ({ t, number: String }), pageEntity: () => ({}), invoke: async () => ({}), Glyph: () => null,
    IconButton: ({ label, onClick, disabled }: { label: string; onClick?: () => void; disabled?: boolean }) =>
      <button type="button" aria-label={label} disabled={disabled} onClick={onClick} />,
  } as unknown as DocumentsUi;
  const draft = { revision: 1, fields: [field('first', 'Sam Rivera'), field('second', 'Ana Ortiz')], appearances: {} };
  const bridge = { signing: { state: async () => ({ draft, saved: null }) }, onChanged: () => () => {} } as unknown as PdfBridge;
  const Harness = () => {
    const [state, setState] = useState({ page: 1, guided: false, focusedFieldId: null, panel: 'fields', panelOpen: true });
    const view = { state, change: (patch: object) => setState((old) => ({ ...old, ...patch })) };
    const props = { ui, bridge, id: 'fixture-pdf', values: {}, view, form: null,
      children: (_navigation: unknown, tools: { content: React.ReactNode }) => tools.content,
    } as unknown as ComponentProps<typeof PdfSigningWorkspace>;
    return <PdfSigningWorkspace {...props} />;
  };
  await act(async () => root.render(<Harness />));
  const settings = (index: number) => act(async () => host.querySelectorAll<HTMLButtonElement>('[aria-label="Field settings"]')[index]!.click());
  const signer = () => host.querySelector<HTMLInputElement>('.difm-sign-form input')!;
  const type = (value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(signer(), value);
    signer().dispatchEvent(new window.Event('input', { bubbles: true }));
  });

  await settings(0);
  await type('Sam R. Rivera');
  await settings(1);
  assert.equal(signer().value, 'Ana Ortiz');
  await settings(0);
  assert.equal(signer().value, 'Sam R. Rivera');

  await act(async () => [...host.querySelectorAll('button')].find((button) => button.textContent === 'Cancel')!.click());
  await settings(0);
  assert.equal(signer().value, 'Sam Rivera');
});

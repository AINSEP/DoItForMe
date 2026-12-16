import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import type { PdfBridge, PdfSigningDraft, PdfViewState } from '@difm/contracts';
import { initialPdfView } from '@difm/contracts';
import type { ReactNode } from 'react';
import type { DocumentsUi } from '../react/ports.js';
import { PdfSigningWorkspace } from '../react/pdf/PdfSigningWorkspace.js';
import type { PdfView } from '../react/pdf/view-state.js';

const id = '00000000-0000-4000-8000-000000000014';
const draft: PdfSigningDraft = { revision: 1, fields: [], appearances: {} };
const t = (message: string) => message;

type SheetProps = {
  open: boolean; summary?: ReactNode; content?: ReactNode; children: ReactNode;
  tabs: readonly { id: string; label: string }[]; active: string;
  onClose(): void; onOpen(): void; onSelect(id: string): void;
};

function sheet({ open, summary, content, children, tabs, active, onClose, onOpen, onSelect }: SheetProps) {
  return <div className="difm-viewer-sheet" data-open={open}>
    <button type="button" aria-label={open ? 'Collapse viewer sheet' : 'Expand viewer sheet'} aria-expanded={open}
      onClick={open ? onClose : onOpen} />
    <div className="difm-viewer-sheet-summary">{summary}</div>
    <div role="tablist">{tabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={tab.id === active}
      onClick={() => onSelect(tab.id)}>{tab.label}</button>)}</div>
    {open && <div role="tabpanel">{content}</div>}
    {children}
  </div>;
}

const ui = {
  useT: () => t,
  useFormats: () => ({ t, number: String, locale: 'en', date: String, list: (values: readonly string[]) => values.join(', ') }),
  IconButton: ({ label, icon: _icon, ...props }: { label: string; icon: string } & Record<string, unknown>) =>
    <button type="button" aria-label={label} {...(props as object)} />,
  Glyph: () => null,
  ViewerSheet: sheet,
  pageEntity: () => ({}),
  invoke: async () => undefined,
} as unknown as DocumentsUi;

const bridge = {
  signing: { state: async () => ({ draft, saved: null }) },
  onChanged: () => () => {},
} as unknown as PdfBridge;

function harness() {
  const dom = new JSDOM('');
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  let container = dom.window.document.createElement('main');
  let root: ReturnType<typeof createRoot> | undefined;
  const persisted: Partial<PdfViewState> = {};
  const Harness = () => {
    const [state, setState] = useState<PdfViewState>(() => ({ ...initialPdfView, ...persisted }));
    const view: PdfView = {
      state, error: '',
      change: (changes) => { Object.assign(persisted, changes); setState((current) => ({ ...current, ...changes })); },
      observePage: () => {}, rotate: () => {}, move: () => {}, start: () => {},
    };
    return <PdfSigningWorkspace ui={ui} bridge={bridge} id={id} values={{}} view={view} form={undefined}>
      {(navigation, tools) => <ui.ViewerSheet open={state.panelOpen} height={state.sheetHeight} active={state.panel}
        variant="rail" tabs={[{ id: 'fields', label: 'Fields' }, { id: 'signers', label: 'Signers' }, { id: 'sign', label: 'Sign' }]}
        onClose={() => view.change({ panelOpen: false })} onOpen={() => view.change({ panelOpen: true })}
        onResize={() => {}} onSelect={(panel) => view.change({ panel: panel as PdfViewState['panel'] })}
        summary={tools.summary} content={tools.content}>
        <div className="difm-pdf-toolbar">{navigation.signingTools}</div>
      </ui.ViewerSheet>}
    </PdfSigningWorkspace>;
  };
  const click = (element: HTMLElement) => act(async () => element.click());
  const mount = async () => {
    container = dom.window.document.createElement('main');
    dom.window.document.body.append(container);
    root = createRoot(container);
    const current = root;
    await act(async () => current.render(<Harness />));
  };
  const unmount = async () => {
    if (!root) return;
    const current = root;
    root = undefined;
    await act(async () => current.unmount());
    container.remove();
  };
  const query = <Element extends globalThis.Element>(selector: string) => container.querySelector<Element>(selector);
  return { dom, globals, mount, unmount, persisted, click, query };
}

test('the signing panel collapse toggle closes, opens and keeps the persisted state', async () => {
  const { dom, globals, mount, unmount, persisted, click, query } = harness();
  try {
    await mount();
    const sheetElement = () => query<HTMLElement>('.difm-viewer-sheet')!;
    const sign = () => query<HTMLButtonElement>('button[aria-label="Show signing tools"], button[aria-label="Hide signing tools"]')!;
    assert.equal(sheetElement().dataset.open, 'false');
    assert.equal(sign().getAttribute('aria-expanded'), 'false');
    await click(sign());
    assert.equal(persisted.panelOpen, true, 'opening the panel is written to the persisted view');
    assert.equal(sheetElement().dataset.open, 'true');
    assert.equal(sign().getAttribute('aria-expanded'), 'true');
    await unmount();
    await mount();
    assert.equal(sheetElement().dataset.open, 'true', 'a remount restores the persisted open state');
    await click(sign());
    assert.equal(persisted.panelOpen, false);
    assert.equal(sheetElement().dataset.open, 'false');
    await unmount();
    await mount();
    assert.equal(sheetElement().dataset.open, 'false', 'a remount restores the persisted closed state');
  } finally {
    await unmount();
    dom.window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  }
});

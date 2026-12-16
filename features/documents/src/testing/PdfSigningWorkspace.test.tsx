import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import type { PdfBridge, PdfSigningDraft, PdfViewState } from '@difm/contracts';
import type { PdfViewerPort } from '@difm/pdf';
import type { ReactNode } from 'react';
import type { DocumentsUi } from '../react/ports.js';
import { PdfSigningWorkspace } from '../react/pdf/PdfSigningWorkspace.js';
import { PdfViewer } from '../react/pdf/PdfViewer.js';
import { usePdfView } from '../react/pdf/view-state.js';
import { createViews } from '../tools/pdf/view-commands.js';

const id = '00000000-0000-4000-8000-000000000014';
const draft: PdfSigningDraft = { revision: 1, fields: [], appearances: {} };
const bytes = new Uint8Array();
const t = (message: string) => message;

type SheetProps = {
  open: boolean; variant?: 'sheet' | 'rail'; summary?: ReactNode; content?: ReactNode; children: ReactNode;
  tabs: readonly { id: string; label: string }[]; active: string;
  onClose(): void; onOpen(): void; onSelect(id: string): void;
};

function sheet({ open, variant = 'sheet', summary, content, children, tabs, active, onClose, onOpen, onSelect }: SheetProps) {
  return <div className="difm-viewer-sheet" data-open={open} data-variant={variant}>
    <button type="button" aria-label={open ? 'Collapse viewer sheet' : 'Expand viewer sheet'} aria-expanded={open}
      onClick={open ? onClose : onOpen} />
    <div className="difm-viewer-sheet-summary">{summary}</div>
    <div role="tablist">{tabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={tab.id === active}
      onClick={() => onSelect(tab.id)}>{tab.label}</button>)}</div>
    {open && <div role="tabpanel">{content}</div>}
    {children}
  </div>;
}

const viewer: PdfViewerPort<HTMLCanvasElement> = { open: async () => ({ kind: 'ok', value: {
  pageCount: 1, text: async () => ({ kind: 'error', message: 'No page text' }),
  render: async () => ({ kind: 'ok', value: undefined }), close: async () => {},
} }) };

function testUi(views: ReturnType<typeof createViews>) {
  return {
    useT: () => t,
    useFormats: () => ({ t, number: String, locale: 'en', date: String, list: (values: readonly string[]) => values.join(', ') }),
    IconButton: ({ label, icon: _icon, ...props }: { label: string; icon: string } & Record<string, unknown>) =>
      <button type="button" aria-label={label} {...(props as object)} />,
    Glyph: () => null,
    ViewerSheet: sheet,
    pageEntity: () => ({}),
    pageTab: () => ({}),
    diagnostic: (message: string) => message,
    readPdfView: async (fileId: string) => views.read(fileId),
    invoke: async (command: string, input: Record<string, unknown>) => command === 'pdf.set_view'
      ? views.update(String(input.id), input as Partial<PdfViewState>) : undefined,
  } as unknown as DocumentsUi;
}

function testBridge(listeners: Set<() => void>) {
  return {
    signing: { state: async () => ({ draft, saved: null }) },
    onChanged: () => () => {},
    onViewChanged: ({ listener }: { listener: () => void }) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  } as unknown as PdfBridge;
}

function harness() {
  const dom = new JSDOM('', { pretendToBeVisual: true });
  const globals = {
    window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true,
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  };
  Object.assign(globalThis, globals);
  // The real view store behind pdf.set_view, so panel and zoom state persist like the app's.
  const listeners = new Set<() => void>();
  const views = createViews(() => { for (const listener of listeners) listener(); });
  const ui = testUi(views);
  const bridge = testBridge(listeners);
  let container = dom.window.document.createElement('main');
  let root: ReturnType<typeof createRoot> | undefined;
  const Harness = () => {
    const view = usePdfView(ui, bridge, id, false);
    return <PdfSigningWorkspace ui={ui} bridge={bridge} id={id} values={{}} view={view} form={undefined}>
      {(navigation, tools) => <ui.ViewerSheet open={view.state.panelOpen} height={view.state.sheetHeight} active={view.state.panel}
        variant="rail" tabs={[{ id: 'fields', label: 'Fields' }, { id: 'signers', label: 'Signers' }, { id: 'sign', label: 'Sign' }]}
        onClose={() => view.change({ panelOpen: false })} onOpen={() => view.change({ panelOpen: true })}
        onResize={(height) => view.change({ sheetHeight: height, panelOpen: true })}
        onSelect={(panel) => view.change({ panel: panel as PdfViewState['panel'] })}
        summary={tools.summary} content={tools.content}>
        <PdfViewer ui={ui} id={id} bytes={bytes} viewer={viewer} bridge={bridge} searchable view={view} navigation={navigation} />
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
  return { dom, globals, views, mount, unmount, click, query };
}

function pdfRule(selector: string) {
  const dom = new JSDOM(`<style>${readFileSync(new URL('../react/pdf/pdf.css', import.meta.url), 'utf8')}</style>`);
  try {
    const sheet = dom.window.document.styleSheets[0]!;
    for (const entry of Array.from(sheet.cssRules)) {
      if (entry instanceof dom.window.CSSStyleRule && entry.selectorText.replaceAll('"', "'") === selector) return entry.style;
    }
    return assert.fail(`Missing rule ${selector}`);
  } finally { dom.window.close(); }
}

test('the signing panel toggle persists through the real view store across a remount', async () => {
  const { dom, globals, views, mount, unmount, click, query } = harness();
  try {
    await mount();
    const sheetElement = () => query<HTMLElement>('.difm-viewer-sheet')!;
    const sign = () => query<HTMLButtonElement>('button[aria-label="Show signing tools"], button[aria-label="Hide signing tools"]')!;
    assert.equal(sheetElement().dataset.open, 'false');
    assert.equal(sheetElement().dataset.variant, 'rail');
    assert.equal(sign().getAttribute('aria-expanded'), 'false');
    await click(sign());
    assert.equal(views.read(id).panelOpen, true, 'opening the panel is written to the view store');
    assert.equal(views.read(id).panel, 'sign');
    assert.equal(sheetElement().dataset.open, 'true');
    assert.equal(sign().getAttribute('aria-expanded'), 'true');
    await unmount();
    await mount();
    assert.equal(sheetElement().dataset.open, 'true', 'a remount restores the stored open state');
    await click(sign());
    assert.equal(views.read(id).panelOpen, false);
    assert.equal(sheetElement().dataset.open, 'false');
    await unmount();
    await mount();
    assert.equal(sheetElement().dataset.open, 'false', 'a remount restores the stored closed state');
  } finally {
    await unmount();
    dom.window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  }
});

test('zoom persists and scales a page that stays scrollable once it outgrows the stage', async () => {
  const { dom, globals, views, mount, unmount, click, query } = harness();
  try {
    await mount();
    const stage = () => query<HTMLElement>('.difm-pdf-stage')!;
    assert.equal(stage().style.getPropertyValue('--pdf-scale'), '1');
    assert.ok(stage().querySelector('.difm-pdf-paper'), 'the page renders inside the scrollable stage');
    await click(query<HTMLButtonElement>('button[aria-label="Zoom in"]')!);
    assert.equal(views.read(id).zoom, 125, 'zoom is written to the view store');
    assert.equal(stage().style.getPropertyValue('--pdf-scale'), '1.25');
    await click(query<HTMLButtonElement>('button[aria-label="Zoom in"]')!);
    assert.equal(views.read(id).zoom, 150);
    assert.equal(stage().style.getPropertyValue('--pdf-scale'), '1.5');
    await click(query<HTMLButtonElement>('button[aria-label="Fit to width"]')!);
    assert.equal(views.read(id).zoom, 100);
    assert.equal(stage().style.getPropertyValue('--pdf-scale'), '1');
    const container = pdfRule('.difm-pdf-stage');
    assert.equal(container.getPropertyValue('display'), 'flex');
    assert.equal(container.getPropertyValue('flex-direction'), 'column');
    assert.equal(container.getPropertyValue('overflow'), 'auto');
    const paper = pdfRule('.difm-pdf-paper');
    assert.equal(paper.getPropertyValue('inline-size'), 'calc(var(--pdf-scale) * 100%)');
    assert.equal(paper.getPropertyValue('flex-shrink'), '0');
    assert.equal(paper.getPropertyValue('flex-basis'), 'auto');
    assert.equal(paper.getPropertyValue('margin-inline'), 'auto',
      'auto margins centre a fitting page and collapse on overflow, so the zoomed inline end stays reachable');
  } finally {
    await unmount();
    dom.window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  }
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { ViewerSheet } from '../react/files/ViewerSheet.js';

const tabs = ['Fields', 'Signers', 'Sign', 'Details', 'Labels', 'Actions'].map((label) => ({ id: label.toLowerCase(), label }));

function viewerSheetHarness() {
  const dom = new JSDOM('<main></main>');
  const container = dom.window.document.querySelector('main')!;
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const root = createRoot(container);
  const Harness = () => {
    const [open, setOpen] = useState(false);
    const [height, setHeight] = useState(40);
    const [active, setActive] = useState('fields');
    return <>
      <button type="button" id="header-toggle" onClick={() => setOpen(!open)}>Toggle</button>
      <ViewerSheet open={open} height={height} active={active} tabs={tabs} onClose={() => setOpen(false)} onOpen={() => setOpen(true)}
        onResize={(value) => { setHeight(value); setOpen(true); }} onSelect={setActive}
        summary={<p>Next field · 3 of 7 done · Finish</p>} content={<p>{active} content</p>}>
        <div id="zoom">Zoom toolbar</div>
      </ViewerSheet>
    </>;
  };
  const click = (element: HTMLElement) => act(async () => element.click());
  return { dom, container, globals, root, Harness, click };
}

test('the one sheet expands from the header or handle, changes tabs, resizes and collapses on Escape', async () => {
  const { dom, container, globals, root, Harness, click } = viewerSheetHarness();
  try {
    await act(async () => root.render(<Harness />));
    const sheet = container.querySelector<HTMLElement>('.difm-viewer-sheet')!;
    const header = container.querySelector<HTMLButtonElement>('#header-toggle')!;
    const handle = sheet.querySelector<HTMLButtonElement>('.difm-viewer-sheet-handle')!;
    assert.equal(sheet.dataset.open, 'false');
    assert.match(sheet.textContent ?? '', /Next field · 3 of 7 done · Finish/u);
    assert.equal(container.querySelector('#zoom')?.nextElementSibling, sheet);
    await click(header);
    assert.equal(container.querySelectorAll('.difm-viewer-sheet').length, 1);
    assert.equal(sheet.dataset.open, 'true');
    assert.equal(sheet.querySelectorAll('[role=tab]').length, 6);
    assert.equal(sheet.querySelectorAll('[role=tabpanel]').length, 1);
    await click([...sheet.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((tab) => tab.textContent === 'Actions')!);
    assert.match(sheet.querySelector('[role=tabpanel]')?.textContent ?? '', /actions content/u);
    const key = (key: string) => act(async () => { handle.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true })); });
    await key('ArrowUp');
    assert.equal(sheet.style.getPropertyValue('--viewer-sheet-size'), '45%');
    await key('Escape');
    assert.equal(sheet.dataset.open, 'false');
    await click(handle);
    assert.equal(sheet.dataset.open, 'true');
    assert.equal(sheet.style.getPropertyValue('--viewer-sheet-size'), '45%');
    assert.match(sheet.querySelector('[role=tabpanel]')?.textContent ?? '', /actions content/u);
    await key('Escape');
    assert.equal(dom.window.document.activeElement, handle);
    await dragSheet({ dom, sheet, handle });
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  }
});

test('the rail variant collapses from its handle and restores the persisted state', async () => {
  const dom = new JSDOM('');
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const persisted = { open: true };
  const Harness = () => {
    const [open, setOpen] = useState(persisted.open);
    const change = (next: boolean) => { persisted.open = next; setOpen(next); };
    return <ViewerSheet variant="rail" open={open} height={40} active="fields" tabs={tabs}
      onClose={() => change(false)} onOpen={() => change(true)} onResize={() => {}} onSelect={() => {}}
      summary={<p>summary</p>} content={<p>fields content</p>}><div id="zoom">Zoom toolbar</div></ViewerSheet>;
  };
  let container = dom.window.document.createElement('main');
  let root: ReturnType<typeof createRoot> | undefined;
  const mount = async () => {
    container = dom.window.document.createElement('main');
    dom.window.document.body.append(container);
    root = createRoot(container);
    const current = root;
    await act(async () => current.render(<Harness />));
  };
  const click = (element: HTMLElement) => act(async () => element.click());
  const query = <Element extends globalThis.Element>(selector: string) => container.querySelector<Element>(selector);
  try {
    await mount();
    const sheet = () => query<HTMLElement>('.difm-viewer-sheet')!;
    const handle = () => sheet().querySelector<HTMLButtonElement>('.difm-viewer-sheet-handle')!;
    assert.equal(sheet().dataset.open, 'true');
    assert.equal(sheet().dataset.variant, 'rail');
    assert.match(sheet().textContent ?? '', /fields content/u);
    assert.ok(query('#zoom'), 'the viewer stays rendered under the rail');
    await click(handle());
    assert.equal(persisted.open, false);
    assert.equal(sheet().dataset.open, 'false');
    assert.equal(sheet().querySelector('.difm-viewer-sheet-body')?.hasAttribute('hidden'), true);
    const first = root;
    if (first) await act(async () => first.unmount());
    await mount();
    assert.equal(sheet().dataset.open, 'false', 'a remount restores the persisted collapsed state');
    await click(handle());
    assert.equal(persisted.open, true);
    assert.match(sheet().textContent ?? '', /fields content/u);
  } finally {
    const last = root;
    if (last) await act(async () => last.unmount());
    dom.window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  }
});

test('the rail reserves its footprint so it never covers the viewer or its scrollbar', () => {
  const dom = new JSDOM(`<style>${readFileSync(new URL('../react/files/viewer-sheet.css', import.meta.url), 'utf8')}</style>`);
  try {
    const sheet = dom.window.document.styleSheets[0]!;
    const rule = (selector: string) => {
      for (const entry of Array.from(sheet.cssRules)) {
        if (entry instanceof dom.window.CSSStyleRule && entry.selectorText.replaceAll('"', "'") === selector) return entry.style;
      }
      return assert.fail(`Missing rule ${selector}`);
    };
    const layout = rule(".difm-viewer-sheet-layout[data-variant='rail']");
    assert.equal(layout.getPropertyValue('padding-inline-end'), 'var(--viewer-rail-inset)');
    assert.equal(layout.getPropertyValue('--viewer-rail-inset'), 'var(--viewer-sheet-bar)',
      'the collapsed strip is reserved too, so even a closed rail never covers the document');
    assert.equal(rule(".difm-viewer-sheet-layout[data-variant='rail'][data-open='true']").getPropertyValue('--viewer-rail-inset'),
      'var(--viewer-rail-width)', 'the open panel reserves its full width');
    assert.equal(rule(".difm-viewer-sheet[data-variant='rail'][data-open='false']").getPropertyValue('inline-size'),
      'var(--viewer-sheet-bar)', 'the collapsed rail is exactly the reserved strip');
  } finally { dom.window.close(); }
});

async function dragSheet({ dom, sheet, handle }: { dom: JSDOM; sheet: HTMLElement; handle: HTMLButtonElement }) {
  Object.defineProperty(sheet.parentElement, 'clientHeight', { value: 500 });
  Object.defineProperty(sheet, 'offsetHeight', { value: 60 });
  handle.setPointerCapture = () => {};
  const pointer = (type: string, clientY: number) => act(async () => {
    handle.dispatchEvent(new dom.window.MouseEvent(type, { bubbles: true, clientY }));
  });
  await pointer('pointerdown', 470);
  await pointer('pointermove', 300);
  assert.equal(sheet.dataset.open, 'true');
  await pointer('pointerup', 300);
  assert.equal(sheet.style.getPropertyValue('--viewer-sheet-size'), '46%');
  assert.equal(sheet.dataset.open, 'true');
}

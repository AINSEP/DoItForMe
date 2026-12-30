import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { ViewerSheet } from '../react/files/ViewerSheet.js';

const tabs = ['Fields', 'Signers', 'Sign', 'Details', 'Labels', 'Actions'].map((label) => ({ id: label.toLowerCase(), label }));

function viewerSheetHarness({ overlay }: { overlay: boolean }) {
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
      <ViewerSheet overlay={overlay} open={open} height={height} active={active} tabs={tabs} onClose={() => setOpen(false)} onOpen={() => setOpen(true)}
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
  const { dom, container, globals, root, Harness, click } = viewerSheetHarness({ overlay: true });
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
    assert.equal(sheet.parentElement?.style.getPropertyValue('--viewer-sheet-size'), '45%');
    await key('Escape');
    assert.equal(sheet.dataset.open, 'false');
    await click(handle);
    assert.equal(sheet.dataset.open, 'true');
    assert.equal(sheet.parentElement?.style.getPropertyValue('--viewer-sheet-size'), '45%');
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

test('a sheet without an overlay bar takes no room until opened and gives focus back when closed', async () => {
  const { dom, container, globals, root, Harness, click } = viewerSheetHarness({ overlay: false });
  try {
    await act(async () => root.render(<Harness />));
    const header = container.querySelector<HTMLButtonElement>('#header-toggle')!;
    assert.equal(container.querySelector('.difm-viewer-sheet'), null);
    assert.ok(container.querySelector('#zoom'));
    header.focus();
    await click(header);
    const handle = container.querySelector<HTMLButtonElement>('.difm-viewer-sheet-handle')!;
    assert.equal(container.querySelectorAll('.difm-viewer-sheet-bar [role=tab]').length, 6);
    handle.focus();
    await act(async () => { handle.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    assert.equal(container.querySelector('.difm-viewer-sheet'), null);
    assert.equal(dom.window.document.activeElement, header);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  }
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
  assert.equal(sheet.parentElement?.style.getPropertyValue('--viewer-sheet-size'), '46%');
  assert.equal(sheet.dataset.open, 'true');
}

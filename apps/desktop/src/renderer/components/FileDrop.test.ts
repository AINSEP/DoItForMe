import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { BRIDGE_GLOBAL } from '../../contracts/bridge.ts';
import type { LibraryBridge } from '../../contracts/library.ts';
import { useOfficeDrop } from '../composition/office-drop.ts';
import { FileDropHint, useFileDrop } from './FileDrop.tsx';

function mountDrop(t: TestContext, disabled = false, useDrop: typeof useFileDrop = useFileDrop) {
  const { window } = new JSDOM('<main></main>');
  const globals = { window, document: window.document, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const container = window.document.querySelector('main');
  ok(container);
  const root = createRoot(container);
  t.after(() => {
    act(() => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    window.close();
  });

  const received: File[][] = [];
  let childDrops = 0;
  function Target({ useDrop }: { useDrop: typeof useFileDrop }) {
    const { handlers, over } = useDrop((files) => received.push(files), disabled);
    return createElement('section', handlers,
      createElement('div', { onDrop: () => { childDrops += 1; } }),
      createElement(FileDropHint, { label: 'Drop DOCX files', over, busy: disabled }));
  }
  act(() => root.render(createElement(Target, { useDrop })));
  const child = container.querySelector('div');
  const hint = container.querySelector('[role=status]');
  ok(child && hint);

  type DragOptions = { types?: string[]; files?: File[]; relatedTarget?: Element | null; target?: Element };
  function drag(type: string, { types = ['Files'], files = [], relatedTarget = null, target }: DragOptions = {}) {
    const dropTarget = target ?? child;
    ok(dropTarget);
    const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, relatedTarget });
    const dataTransfer = { types, files, dropEffect: 'move' };
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
    act(() => { dropTarget.dispatchEvent(event); });
    return { effect: dataTransfer.dropEffect, prevented: event.defaultPrevented };
  }

  return { received, childDrops: () => childDrops, child, hint, drag, window };
}

test('captures a native multi-file batch synchronously and preserves file identity and order', (t) => {
  const { window, drag, received, childDrops, hint } = mountDrop(t);
  const files = [new window.File(['one'], 'one.docx'), new window.File(['two'], 'two.pdf')];
  deepStrictEqual(drag('dragover'), { effect: 'copy', prevented: true });
  equal(hint.textContent, 'Release to import files');
  equal(drag('drop', { files }).prevented, true);
  equal(received.length, 1);
  equal(received[0]?.length, 2);
  equal(received[0]?.[0], files[0]);
  equal(received[0]?.[1], files[1]);
  equal(childDrops(), 0);
  equal(hint.textContent, 'Drop DOCX files');
});

test('lets an internal drag reach the editor and ignores empty native batches', (t) => {
  const { drag, received, childDrops, hint } = mountDrop(t);
  equal(drag('dragover', { types: ['text/plain'] }).prevented, false);
  equal(drag('drop', { types: ['text/plain'] }).prevented, false);
  equal(drag('drop').prevented, true);
  equal(childDrops(), 1);
  deepStrictEqual(received, []);
  equal(hint.textContent, 'Drop DOCX files');
});

test('blocks native drops while busy without arming the overlay', (t) => {
  const { window, drag, received, childDrops, hint } = mountDrop(t, true);
  deepStrictEqual(drag('dragover'), { effect: 'none', prevented: true });
  equal(drag('drop', { files: [new window.File([], 'one.docx')] }).prevented, true);
  equal(childDrops(), 0);
  deepStrictEqual(received, []);
  equal(hint.hasAttribute('data-over'), false);
  equal(hint.textContent, 'Importing files…');
});

test('keeps the overlay across nested drag targets and clears it on exit', (t) => {
  const { child, hint, drag } = mountDrop(t);
  const target = child.parentElement;
  ok(target);
  drag('dragenter', { target });
  drag('dragover', { target });
  drag('dragenter');
  drag('dragleave', { target, relatedTarget: child });
  equal(hint.textContent, 'Release to import files');
  drag('dragleave');
  equal(hint.textContent, 'Drop DOCX files');
});

test('clears the overlay when a native drag ends outside the drop target', (t) => {
  const { window, drag, hint } = mountDrop(t);
  drag('dragover');
  equal(hint.textContent, 'Release to import files');
  drag('drop', { target: window.document.body });
  equal(hint.textContent, 'Drop DOCX files');
});


function officeLibrary(batches: File[][], ids?: string[]): LibraryBridge {
  return {
    drop: async ({ files }) => {
      batches.push(files);
      return { imported: files.length, failed: [], ids };
    },
    request: async () => { throw new Error('Unexpected library request'); },
    onChanged: () => () => {},
  };
}

test('passes only workbook formats to the office import with original file sizes', async (t) => {
  const batches: File[][] = [];
  const library = officeLibrary(batches);
  const { window, drag } = mountDrop(t, false, function useWorkbookDrop() {
    return useOfficeDrop({ kind: 'Spreadsheet', library });
  });
  const workbook = new window.File([], 'budget.XLSX');
  const csv = new window.File(['total'], 'budget.csv');
  const document = new window.File([], 'report.docx');
  // A synthetic size exercises the hand-off without allocating the payload.
  Object.defineProperty(workbook, 'size', { value: 512 * 1024 * 1024 + 1 });
  await act(async () => { drag('drop', { files: [workbook, document, csv] }); });
  equal(batches.length, 1);
  equal(batches[0]?.length, 2);
  equal(batches[0]?.[0], workbook);
  equal(batches[0]?.[0]?.size, 512 * 1024 * 1024 + 1);
  equal(batches[0]?.[1], csv);
});

test('filters document formats and appends using the existing target and Library IDs', async (t) => {
  const batches: File[][] = [];
  const library = officeLibrary(batches, ['pdf-id', 'image-id']);
  const target = { id: 'doc-id', node: 'node-id', revision: 4 };
  const { window, drag } = mountDrop(t, false, function useDocumentDrop() {
    return useOfficeDrop({ kind: 'Document', library, target });
  });
  const commands: unknown[] = [];
  Reflect.set(window, BRIDGE_GLOBAL, { commands: { invoke: async (call: unknown) => { commands.push(call); } } });
  const pdf = new window.File([], 'report.pdf');
  const image = new window.File([], 'paste', { type: 'image/png' });
  const csv = new window.File([], 'budget.csv');
  await act(async () => { drag('drop', { files: [pdf, csv, image] }); });
  deepStrictEqual(batches.map((batch) => batch.map((file) => file.name)), [['report.pdf', 'paste']]);
  deepStrictEqual(commands, [{ id: 'doc.import_files', input: { mode: 'append', target, sources: ['LIB:pdf-id', 'LIB:image-id'] } }]);
});

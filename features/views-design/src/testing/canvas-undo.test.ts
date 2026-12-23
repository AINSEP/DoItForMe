import { deepStrictEqual, equal, ok } from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { CanvasMove } from '@difm/contracts';
import { CanvasBoard } from '../react/playground/Canvas.tsx';
import type { CanvasCommands, PlaygroundUi } from '../react/playground/ports.ts';

const card = { id: 'card', spec: { chart: { style: 'bar' as const, title: 'Dock visits', rows: [{ name: 'Mon', value: 3 }] } }, x: 0, y: 0, w: 12, h: 10 };

type Button = { label: string; icon: string; onClick?: () => void };
const ui = {
  t: (key: string) => key,
  Glyph: () => null,
  NumericChart: () => null,
  EmptyState: () => null,
  IconButton: ({ label, onClick }: Button) => createElement('button', { type: 'button', 'aria-label': label, onClick }),
  useSavedCharts: () => ({ notice: false, refresh: () => {} }),
} as unknown as PlaygroundUi;

async function mount(t: TestContext, answer: 'undone' | 'changed' = 'undone') {
  const { window } = new JSDOM('<main></main><input>');
  const globals = { window, document: window.document, Node: window.Node, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const container = window.document.querySelector('main')!;
  const calls: string[] = [];
  const moves: CanvasMove[] = [];
  const canvas = {
    list: async () => ({ columns: 24, cards: [card] }),
    move: async (input: CanvasMove) => { moves.push(input); return input; },
    undo: async () => { calls.push('undo'); return { status: answer }; },
    redo: async () => { calls.push('redo'); return { status: answer }; },
    onChanged: () => () => {},
  } as unknown as CanvasCommands;
  const root = createRoot(container);
  t.after(() => {
    act(() => root.unmount());
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
    window.close();
  });
  await act(async () => { root.render(createElement(CanvasBoard, { ui, canvas })); });
  const board = container.querySelector('.difm-canvas-board')!;
  Object.defineProperty(board, 'clientWidth', { value: 960 });
  const grip = container.querySelector('.difm-canvas-grip')!;
  Object.assign(grip, { setPointerCapture: () => {} });
  const pointer = (type: string, clientX: number, clientY: number) => act(() => {
    grip.dispatchEvent(new window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY }));
  });
  const press = async (key: string, options: { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean }, target?: Element) => {
    await act(async () => {
      (target ?? window.document.body).dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }));
    });
  };
  const click = async (label: string) => {
    await act(async () => { container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click(); });
  };
  return { window, container, calls, moves, pointer, press, click };
}

test('one drag saves one move, however many times the pointer moves', async (t) => {
  const { pointer, moves } = await mount(t);
  pointer('pointerdown', 0, 0);
  for (const step of [20, 40, 80, 120]) pointer('pointermove', step, step);
  pointer('pointerup', 120, 120);
  deepStrictEqual(moves, [{ id: 'card', x: 3, y: 3, w: 12, h: 10 }]);
});

test('the buttons and shortcuts undo and redo, and typing fields keep their own undo', async (t) => {
  const { window, calls, press, click } = await mount(t);
  await click('Undo');
  await click('Redo');
  await press('z', { metaKey: true });
  await press('Z', { metaKey: true, shiftKey: true });
  await press('z', { ctrlKey: true });
  await press('y', { ctrlKey: true });
  await press('z', {});
  await press('z', { metaKey: true }, window.document.querySelector('input')!);
  deepStrictEqual(calls, ['undo', 'redo', 'undo', 'redo', 'undo', 'redo']);
});

test('a refused undo says why', async (t) => {
  const { container, click } = await mount(t, 'changed');
  await click('Undo');
  const status = container.querySelector('[role=status]');
  ok(status);
  equal(status.textContent?.includes('Not undone. This chart changed since then.'), true);
});

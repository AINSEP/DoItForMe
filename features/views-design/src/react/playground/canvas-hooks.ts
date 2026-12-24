import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import type { CanvasCard, SavedChart } from '@difm/contracts';
import type { CanvasCommands } from './ports.ts';
import { dragPlace, keyPlace, rowHeight, samePlace, type Place } from '../../core/canvas-grid.ts';

export type Board = { columns: number; cards: CanvasCard[] };

/** Loads the board and reloads it whenever charts change, including changes the assistant makes. */
export function useCanvasCards(canvas: CanvasCommands) {
  const [board, setBoard] = useState<Board>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    let sequence = 0;
    const load = () => {
      const started = ++sequence;
      void canvas.list().then((value) => {
        if (current && started === sequence) { setBoard(value); setFailed(false); }
      }).catch((error: unknown) => { if (current && error !== undefined) setFailed(true); });
    };
    load();
    const stop = canvas.onChanged({ listener: load });
    return () => { current = false; stop(); };
  }, [canvas, attempt]);
  const retry = () => { setFailed(false); setAttempt((value) => value + 1); };
  const place = (id: string, next: Place) => setBoard((value) => value &&
    { ...value, cards: value.cards.map((card) => card.id === id ? { ...card, ...next } : card) });
  return { board, failed, place, retry };
}

type Mode = 'move' | 'resize';

/** Pointer drag and keyboard moves for one card. The drop snaps to whole cells before it is saved. */
export function useCardDrag({ place, columns, board, commit }: {
  place: Place; columns: number; board: RefObject<HTMLElement | null>; commit: (next: Place) => void;
}) {
  const [draft, setDraft] = useState<Place>();
  const start = useRef<{ x: number; y: number; mode: Mode }>(undefined);
  const cell = () => ({ width: (board.current?.clientWidth ?? 960) / columns, height: rowHeight });
  const stop = () => { start.current = undefined; setDraft(undefined); };
  const down = (mode: Mode) => (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, y: event.clientY, mode };
    setDraft(place);
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const from = start.current;
    if (from) setDraft(dragPlace(place, { dx: event.clientX - from.x, dy: event.clientY - from.y }, from.mode, cell(), columns));
  };
  const up = () => {
    if (draft && !samePlace(draft, place)) commit(draft);
    stop();
  };
  const key = (event: KeyboardEvent<HTMLElement>) => {
    const next = keyPlace(place, event.key, event.shiftKey, columns);
    if (!next) return;
    event.preventDefault();
    if (!samePlace(next, place)) commit(next);
  };
  const handlers = (mode: Mode) => ({ onPointerDown: down(mode), onPointerMove: move, onPointerUp: up, onPointerCancel: stop });
  return { shown: draft ?? place, dragging: Boolean(draft), handlers, key };
}

export type Toast = { message: string; undo?: () => Promise<unknown> };

/** One short status message at a time, with an optional Undo. It hides itself after a few seconds. */
export function useToast() {
  const [toast, setToast] = useState<Toast>();
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(undefined), 7000);
    return () => window.clearTimeout(timer);
  }, [toast]);
  return { toast, show: setToast, hide: () => setToast(undefined) };
}

/** Saved-chart search through the same command the assistant uses. An empty query shows every chart. */
export function useChartSearch(canvas: CanvasCommands, query: string, charts?: SavedChart[]) {
  const [found, setFound] = useState<SavedChart[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const text = query.trim();
  useEffect(() => {
    if (!text) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void canvas.search({ query: text, limit: 100 }).then((rows) => {
        if (current) { setFound(rows); setFailed(false); }
      }).catch((error: unknown) => { if (current && error !== undefined) setFailed(true); });
    }, 160);
    return () => { current = false; window.clearTimeout(timer); };
  }, [canvas, text, charts, attempt]);
  const retry = () => { setFailed(false); setFound(undefined); setAttempt((count) => count + 1); };
  return { charts: text ? found : charts, failed: Boolean(text) && failed, retry };
}

export type HistoryDirection = 'undo' | 'redo';

/** Cmd or Ctrl with Z undoes; with Shift as well, or Ctrl+Y, redoes. */
function historyKey({ metaKey, ctrlKey, altKey, shiftKey, key }: globalThis.KeyboardEvent): HistoryDirection | undefined {
  if (altKey || !(metaKey || ctrlKey)) return undefined;
  if (key.toLowerCase() === 'z') return shiftKey ? 'redo' : 'undo';
  return ctrlKey && !shiftKey && key.toLowerCase() === 'y' ? 'redo' : undefined;
}

/** Typing fields, dialogs and the developer canvas keep their own undo. */
const ownUndo = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), dialog, [role="dialog"], details';

export function useHistoryKeys(run: (direction: HistoryDirection) => void) {
  useEffect(() => {
    const down = (event: globalThis.KeyboardEvent) => {
      const direction = historyKey(event);
      if (!direction || event.defaultPrevented || (event.target as Partial<Element> | null)?.closest?.(ownUndo)) return;
      event.preventDefault();
      run(direction);
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [run]);
}

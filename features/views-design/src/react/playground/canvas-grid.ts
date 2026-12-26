import { clampGridRect, freeGridRect, moveGridRect, type GridRect } from '@jini-ai/canvas/views';

/** Snap-to-grid math for the Playground canvas. Positions are whole grid cells, never pixels. */
export type Place = GridRect;
export type Cell = { width: number; height: number };

export const rowHeight = 40;
const limits = (columns: number) => ({ columns, minW: Math.min(4, columns), maxW: 24, minH: 3, maxH: 16, maxY: 500 });

export function clampPlace(rect: Place, columns: number): Place {
  return clampGridRect({ rect, limits: limits(columns) });
}

/** Pointer travel in pixels becomes whole cells, so a drop always snaps to the grid. */
export function dragPlace(rect: Place, { dx, dy }: { dx: number; dy: number }, mode: 'move' | 'resize', cell: Cell, columns: number) {
  return moveGridRect({ rect, dx, dy, mode, limits: limits(columns) }, { cell });
}

const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Arrow keys move a card one cell; Shift+arrow resizes it. Other keys return undefined. */
export function keyPlace(place: Place, key: string, resize: boolean, columns: number) {
  const step = steps[key];
  if (!step) return undefined;
  const [dx, dy] = step;
  return moveGridRect({ rect: place, dx, dy, mode: resize ? 'resize' : 'move', limits: limits(columns) });
}

export function boardRows(cards: Place[]) {
  return Math.max(12, ...cards.map(({ y, h }) => y + h + 4));
}

/** A drop that lands on another card slides down to the first free row in the same columns. */
export function freePlace(rect: Place, others: Place[]): Place {
  const maxY = others.reduce((bottom, card) => Math.max(bottom, card.y + card.h), rect.y);
  const bounds = { columns: rect.x + rect.w, minW: 1, maxW: rect.w, minH: 1, maxH: rect.h, maxY };
  return freeGridRect({ rect, others, limits: bounds }) ?? rect;
}

export const samePlace = (a: Place, b: Place) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

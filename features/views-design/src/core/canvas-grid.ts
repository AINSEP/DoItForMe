/** Snap-to-grid math for the Playground canvas. Positions are whole grid cells, never pixels. */
export type Place = { x: number; y: number; w: number; h: number };
export type Cell = { width: number; height: number };

export const rowHeight = 40;
const limits = { w: [4, 24], h: [3, 16], y: [0, 500] } as const;
const clamp = (value: number, [low, high]: readonly [number, number]) => Math.min(high, Math.max(low, value));

export function clampPlace(place: Place, columns: number): Place {
  const w = clamp(place.w, [limits.w[0], Math.min(limits.w[1], columns)]);
  return { w, h: clamp(place.h, limits.h), x: clamp(place.x, [0, columns - w]), y: clamp(place.y, limits.y) };
}

/** Pointer travel in pixels becomes whole cells, so a drop always snaps to the grid. */
export function dragPlace(start: Place, delta: { dx: number; dy: number }, mode: 'move' | 'resize', cell: Cell, columns: number) {
  const cols = Math.round(delta.dx / cell.width);
  const rows = Math.round(delta.dy / cell.height);
  const next = mode === 'move' ? { ...start, x: start.x + cols, y: start.y + rows } : { ...start, w: start.w + cols, h: start.h + rows };
  return clampPlace(next, columns);
}

const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Arrow keys move a card one cell; Shift+arrow resizes it. Other keys return undefined. */
export function keyPlace(place: Place, key: string, resize: boolean, columns: number) {
  const step = steps[key];
  if (!step) return undefined;
  const [dx, dy] = step;
  const next = resize ? { ...place, w: place.w + dx, h: place.h + dy } : { ...place, x: place.x + dx, y: place.y + dy };
  return clampPlace(next, columns);
}

export function boardRows(cards: Place[]) {
  return Math.max(12, ...cards.map(({ y, h }) => y + h + 4));
}

const overlaps = (a: Place, b: Place) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** A drop that lands on another card slides down to the first free row in the same columns. */
export function freePlace(next: Place, others: Place[]): Place {
  let y = next.y;
  for (let blocker = others.find((other) => overlaps({ ...next, y }, other)); blocker;
    blocker = others.find((other) => overlaps({ ...next, y }, other))) y = blocker.y + blocker.h;
  return { ...next, y };
}

export const samePlace = (a: Place, b: Place) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

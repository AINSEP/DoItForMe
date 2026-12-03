import { frameSizes, type DesignScreen } from '../../../contracts/design.ts';
import { edgePoints, patch, screenIdOf, type Element } from './scene.ts';

type Rect = { x: number; y: number; width: number; height: number };
type Shift = { from: number; by: number };
type Binding = { elementId: string } | null | undefined;

const bottom = (rect: Rect) => rect.y + rect.height;

/** Screens whose board height no longer matches their measured page height (keeping the owner's width). */
function resized(elements: readonly Element[], screens: ReadonlyMap<string, DesignScreen>) {
  const heights = new Map<string, number>();
  for (const element of elements) {
    const screen = screens.get(screenIdOf(element) ?? '');
    if (!screen || element.isDeleted) continue;
    const expected = element.width * screen.contentHeight / frameSizes[screen.frame].width;
    if (Math.abs(expected - element.height) > 1) heights.set(element.id, expected);
  }
  return heights;
}

/** A row that grows pushes everything under it down by the growth of its lowest screen, keeping the gap below the row. */
function rowShifts(elements: readonly Element[], heights: ReadonlyMap<string, number>): Shift[] {
  const rows = new Map<number, Element[]>();
  for (const element of elements) {
    if (!screenIdOf(element) || element.isDeleted) continue;
    const key = Math.round(element.y);
    rows.set(key, [...(rows.get(key) ?? []), element]);
  }
  return [...rows.values()].flatMap((row) => {
    if (!row.some(({ id }) => heights.has(id))) return [];
    const before = Math.max(...row.map(bottom));
    const after = Math.max(...row.map((element) => element.y + (heights.get(element.id) ?? element.height)));
    return after > before + 1 ? [{ from: before, by: after - before }] : [];
  });
}

const offsetAt = (y: number, shifts: readonly Shift[]) => shifts.reduce((sum, { from, by }) => y >= from - 1 ? sum + by : sum, 0);

function arrowEnds(arrow: Element, rects: ReadonlyMap<string, Element>) {
  const points = arrow['points'] as [number, number][];
  const [dx, dy] = points.at(-1) ?? [0, 0];
  const at = (binding: Binding, x: number, y: number): Rect | undefined =>
    binding ? rects.get(binding.elementId) : { x, y, width: 0, height: 0 };
  return { from: at(arrow['startBinding'] as Binding, arrow.x, arrow.y), to: at(arrow['endBinding'] as Binding, arrow.x + dx, arrow.y + dy) };
}

/** Redraws arrows bound to screens that moved or grew, edge to edge, and centers their labels again. */
function rebindArrows(elements: readonly Element[], moved: ReadonlySet<string>) {
  const rects = new Map(elements.filter(({ isDeleted }) => !isDeleted).map((element) => [element.id, element]));
  const labels = new Map<string, { x: number; y: number }>();
  const touches = (binding: Binding) => Boolean(binding && moved.has(binding.elementId));
  const next = elements.map((element) => {
    if (element.type !== 'arrow' || element.isDeleted || !(touches(element['startBinding'] as Binding) || touches(element['endBinding'] as Binding))) return element;
    const { from, to } = arrowEnds(element, rects);
    if (!from || !to) return element;
    const { start, end } = edgePoints(from, to);
    labels.set(element.id, { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 });
    return patch(element, { x: start.x, y: start.y, points: [[0, 0], [end.x - start.x, end.y - start.y]],
      width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) });
  });
  return next.map((element) => {
    const center = labels.get(String(element['containerId'] ?? ''));
    return center ? patch(element, { x: center.x - element.width / 2, y: center.y - element.height / 2 }) : element;
  });
}

/**
 * Screens grow to their full page height once it is measured. Everything under a grown row moves down by the growth,
 * and arrows bound to the screens are redrawn.
 */
export function fitScreenHeights(elements: Element[], screens: ReadonlyMap<string, DesignScreen>) {
  const heights = resized(elements, screens);
  if (!heights.size) return { elements, changed: false };
  const shifts = rowShifts(elements, heights);
  const moved = new Set(heights.keys());
  const next = elements.map((element) => {
    const height = heights.get(element.id);
    const dy = element.isDeleted ? 0 : offsetAt(element.y, shifts);
    if (height === undefined && !dy) return element;
    moved.add(element.id);
    return patch(element, { ...(height === undefined ? {} : { height }), ...(dy ? { y: element.y + dy } : {}) });
  });
  return { elements: rebindArrows(next, moved), changed: true };
}

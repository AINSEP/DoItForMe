import { randomUUID } from 'node:crypto';
import { frameSizes, type DesignBoard, type DesignScreen, type DeviceFrame, type SketchItem, type SketchSpec } from '../../contracts/design.ts';

// Wide enough for an arrow label between two screens: Excalidraw wraps arrow labels at about 176 px.
const gap = 240;
const rowGap = 260;

type Rect = { x: number; y: number; width: number; height: number };
type Placed = Pick<DesignBoard, 'screens' | 'marks'>;

/** Notes grow with their text; this is a generous estimate of a note's board footprint. */
const noteRect = (text: string, x: number, y: number): Rect => ({ x, y, width: 280, height: 60 + Math.ceil(text.length / 26) * 24 });

/** Everything a new screen must not cover: screens (with their titles) and the notes, boxes, text and images on the board. */
function occupied({ screens, marks }: Placed): Rect[] {
  const frames = screens.map(({ x, y, width, height }) => ({ x, y: y - 40, width, height: height + 40 }));
  const drawn = marks.flatMap((mark): Rect[] => {
    switch (mark.type) {
      case 'note': return [noteRect(mark.text, mark.x, mark.y)];
      case 'text': return [{ x: mark.x, y: mark.y, width: mark.text.length * 14, height: 48 }];
      case 'box': case 'image': return [{ x: mark.x, y: mark.y, width: mark.width, height: mark.height }];
      case 'arrow': return [];
    }
  });
  return [...frames, ...drawn];
}

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Moves a screen off anything it would cover: along its row (right), or below the board for a new row or a chosen spot. */
function clearOf(board: Placed, place: { x: number; y: number }, size: { width: number; height: number }, along: boolean) {
  const taken = occupied(board);
  let rect = { ...place, ...size };
  for (let step = 0; step < 50; step += 1) {
    const hit = taken.find((other) => overlaps(rect, other));
    if (!hit) break;
    rect = along ? { ...rect, x: hit.x + hit.width + gap } : { ...rect, y: hit.y + hit.height + rowGap };
  }
  return { x: rect.x, y: rect.y };
}

function rowPlace(screens: readonly DesignScreen[], frame: DeviceFrame, after?: DesignScreen) {
  if (after) return { place: { x: after.x + after.width + gap, y: after.y }, along: true };
  if (!screens.length) return { place: { x: 0, y: 0 }, along: true };
  const last = screens.at(-1)!;
  const left = Math.min(...screens.map(({ x }) => x));
  if (last.frame !== frame) return { place: { x: left, y: Math.max(...screens.map(({ y, height }) => y + height)) + rowGap }, along: false };
  const row = screens.filter(({ y }) => Math.abs(y - last.y) < 1);
  return { place: { x: Math.max(...row.map(({ x, width }) => x + width)) + gap, y: last.y }, along: true };
}

/**
 * New screens continue the current row; a different device starts a new row under the board. A position the
 * assistant picks is kept unless the screen would cover another screen or a note, then it moves below them.
 */
export function placeScreen(board: Placed, frame: DeviceFrame, { after, position }: { after?: DesignScreen | undefined; position?: { x: number; y: number } | undefined } = {}) {
  const size = frameSizes[frame];
  if (position) return clearOf(board, position, size, false);
  const { place, along } = rowPlace(board.screens, frame, after);
  return clearOf(board, place, size, along);
}

/** A free spot for an image or other item: under the screens at the left edge, then along that row. */
export function placeItem(board: Placed, size: { width: number; height: number }) {
  const { screens } = board;
  const start = screens.length
    ? { x: Math.min(...screens.map(({ x }) => x)), y: Math.max(...screens.map(({ y, height }) => y + height)) + 200 } : { x: 0, y: 0 };
  return clearOf(board, start, size, true);
}

export const frameSize = (frame: DeviceFrame) => frameSizes[frame];

function screenOf(screens: readonly DesignScreen[], id: string) {
  const screen = screens.find((item) => item.id === id);
  if (!screen) throw new Error(`Screen ${id} is not on this board. Read it again with design.board.open.`);
  return screen;
}

type Note = Extract<SketchItem, { type: 'note' }>;

function notePosition(item: Note, screens: readonly DesignScreen[], index: number) {
  if (item.position) return item.position;
  if (!item.near) return { x: 0, y: -260 - index * 20 };
  const screen = screenOf(screens, item.near);
  const offset = index * 24;
  switch (item.side ?? 'right') {
    case 'left': return { x: screen.x - 300, y: screen.y + 80 + offset };
    case 'top': return { x: screen.x, y: screen.y - 220 - offset };
    case 'bottom': return { x: screen.x, y: screen.y + screen.height + 60 + offset };
    default: return { x: screen.x + screen.width + 40, y: screen.y + 80 + offset };
  }
}

function endpoint(value: { screenId: string } | { x: number; y: number }, screens: readonly DesignScreen[]) {
  if ('screenId' in value) screenOf(screens, value.screenId);
  return value;
}

export function resolveSketch(items: readonly SketchItem[], screens: readonly DesignScreen[]): SketchSpec[] {
  return items.map((item, index): SketchSpec => {
    const id = randomUUID();
    switch (item.type) {
      case 'arrow': return { id, type: 'arrow', from: endpoint(item.from, screens), to: endpoint(item.to, screens), label: item.label, color: item.color };
      case 'note': return { id, type: 'note', text: item.text, ...notePosition(item, screens, index), color: item.color };
      case 'box': return { id, type: 'box', ...item.position, width: item.width, height: item.height, label: item.label, color: item.color };
      case 'text': return { id, type: 'text', text: item.text, ...item.position, size: item.size };
    }
  });
}

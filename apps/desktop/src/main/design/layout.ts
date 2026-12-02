import { randomUUID } from 'node:crypto';
import { frameSizes, type DesignScreen, type DeviceFrame, type SketchItem, type SketchSpec } from '../../contracts/design.ts';

const gap = 160;
const rowGap = 260;

/** New screens continue the current row; a different device starts a new row under the board. */
export function placeScreen(screens: readonly DesignScreen[], frame: DeviceFrame, after?: DesignScreen) {
  if (after) return { x: after.x + after.width + gap, y: after.y };
  if (!screens.length) return { x: 0, y: 0 };
  const last = screens.at(-1)!;
  const left = Math.min(...screens.map(({ x }) => x));
  if (last.frame !== frame) return { x: left, y: Math.max(...screens.map(({ y, height }) => y + height)) + rowGap };
  const row = screens.filter(({ y }) => Math.abs(y - last.y) < 1);
  return { x: Math.max(...row.map(({ x, width }) => x + width)) + gap, y: last.y };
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

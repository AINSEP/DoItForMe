import { convertToExcalidrawElements } from '@excalidraw/excalidraw';
import type { ExcalidrawElementSkeleton } from '@excalidraw/excalidraw/data/transform';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { DesignScreen, SketchSpec } from '../../../contracts/design.ts';

/** Excalidraw elements are plain records here: the board keeps its own types and patches fields by name. */
export type Element = ExcalidrawElement & Record<string, unknown>;
type Rect = { x: number; y: number; width: number; height: number };

/** A changed copy of an element with a new version, so Excalidraw redraws it and collaborators see the change. */
export function patch(element: Element, fields: Record<string, unknown>): Element {
  return { ...element, ...fields, version: element.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: Date.now() } as Element;
}

const screenHost = 'screen.difm.invalid';
export const screenLink = (id: string) => `https://${screenHost}/${id}`;
export function screenIdFromLink(link: string | null | undefined) {
  if (!link) return undefined;
  try {
    const url = new URL(link);
    return url.protocol === 'https:' && url.host === screenHost ? url.pathname.slice(1) : undefined;
  } catch { return undefined; }
}
/**
 * The screen an embeddable shows. Excalidraw needs the link only to validate the embed; the board then clears it so
 * Excalidraw draws no "open link" icon, and the id stays in customData.
 */
export function screenIdOf(element: { type: string; link?: string | null; customData?: Record<string, unknown> }) {
  if (element.type !== 'embeddable') return undefined;
  const kept = element.customData?.['screenId'];
  return screenIdFromLink(element.link) ?? (typeof kept === 'string' ? kept : undefined);
}
export const titleId = (screenId: string) => `title-${screenId}`;
export const isScreenTitle = (element: { id: string }) => element.id.startsWith('title-');

const palette: Record<string, { stroke: string; fill: string }> = {
  yellow: { stroke: '#e8a317', fill: '#fff3bf' }, blue: { stroke: '#1971c2', fill: '#d0ebff' },
  green: { stroke: '#2f9e44', fill: '#d3f9d8' }, pink: { stroke: '#c2255c', fill: '#ffdeeb' },
  gray: { stroke: '#495057', fill: '#f1f3f5' }, red: { stroke: '#e03131', fill: '#ffe3e3' },
};
const tone = (color: string | undefined, fallback: string) => palette[color ?? fallback] ?? palette[fallback]!;
const textSizes: Record<string, number> = { s: 16, m: 20, l: 28, xl: 40 };
const base = { fontFamily: 2 as const, roughness: 0, strokeWidth: 2 };

function convert(skeletons: readonly ExcalidrawElementSkeleton[]) {
  return convertToExcalidrawElements([...skeletons], { regenerateIds: false }) as unknown as Element[];
}

/** One screen is an embeddable element (rendered by ScreenFrame) with a title above it, grouped together. */
export function screenElements(screen: DesignScreen): Element[] {
  const group = `group-${screen.id}`;
  const [frame, title] = convert([
    { type: 'rectangle', id: screen.id, x: screen.x, y: screen.y, width: screen.width, height: screen.height, strokeColor: 'transparent', backgroundColor: 'transparent', roughness: 0, groupIds: [group] },
    { type: 'text', id: titleId(screen.id), x: screen.x, y: screen.y - 34, text: screen.title, fontSize: 20, fontFamily: 2, strokeColor: '#6b6f76', groupIds: [group] },
  ]);
  return [{ ...frame!, type: 'embeddable', link: screenLink(screen.id), customData: { screenId: screen.id }, roundness: { type: 3 } } as Element, title!];
}

export const screenRect = (screen: Rect): Rect => ({ x: screen.x, y: screen.y, width: screen.width, height: screen.height });

function pointRect(point: { x: number; y: number }): Rect {
  return { x: point.x, y: point.y, width: 0, height: 0 };
}

/** Straight arrow from the facing edge of one rectangle to the facing edge of the other. */
export function edgePoints(from: Rect, to: Rect) {
  const a = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const b = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  const gap = 16;
  if (Math.abs(b.x - a.x) * from.height >= Math.abs(b.y - a.y) * from.width) {
    const sign = Math.sign(b.x - a.x) || 1;
    return { start: { x: a.x + sign * (from.width / 2 + gap), y: a.y }, end: { x: b.x - sign * (to.width / 2 + gap), y: b.y } };
  }
  const sign = Math.sign(b.y - a.y) || 1;
  return { start: { x: a.x, y: a.y + sign * (from.height / 2 + gap) }, end: { x: b.x, y: b.y - sign * (to.height / 2 + gap) } };
}

type ArrowSpec = Extract<SketchSpec, { type: 'arrow' }>;
type Endpoint = ArrowSpec['from'];

function arrowElements(spec: ArrowSpec, rectOf: (id: string) => Rect | undefined): Element[] {
  const resolve = (end: Endpoint) => 'screenId' in end ? rectOf(end.screenId) : pointRect(end);
  const from = resolve(spec.from);
  const to = resolve(spec.to);
  if (!from || !to) return [];
  const { start, end } = edgePoints(from, to);
  const { stroke } = tone(spec.color, 'gray');
  const elements = convert([{
    type: 'arrow', id: spec.id, x: start.x, y: start.y, points: [[0, 0], [end.x - start.x, end.y - start.y]] as never,
    strokeColor: stroke, ...base, endArrowhead: 'arrow',
    ...(spec.label ? { label: { text: spec.label, fontSize: 16, fontFamily: 2 } } : {}),
  }]);
  const binding = (end: Endpoint) => 'screenId' in end ? { elementId: end.screenId, focus: 0, gap: 16 } : null;
  return elements.map((element) => element.id === spec.id
    ? { ...element, startBinding: binding(spec.from), endBinding: binding(spec.to) } as Element : element);
}

function noteElements(spec: Extract<SketchSpec, { type: 'note' }>) {
  const { stroke, fill } = tone(spec.color, 'yellow');
  return convert([{
    type: 'rectangle', id: spec.id, x: spec.x, y: spec.y, width: 260, height: 120, strokeColor: stroke, backgroundColor: fill,
    fillStyle: 'solid', ...base, strokeWidth: 1, roundness: { type: 3 },
    label: { text: spec.text, fontSize: 18, fontFamily: 2, textAlign: 'left', verticalAlign: 'top', strokeColor: '#1e1e1e' } as never,
  }]);
}

function boxElements(spec: Extract<SketchSpec, { type: 'box' }>) {
  const { stroke } = tone(spec.color, 'blue');
  return convert([{
    type: 'rectangle', id: spec.id, x: spec.x, y: spec.y, width: spec.width, height: spec.height, strokeColor: stroke,
    backgroundColor: 'transparent', ...base, strokeStyle: 'dashed', roundness: { type: 3 },
    ...(spec.label ? { label: { text: spec.label, fontSize: 18, fontFamily: 2, verticalAlign: 'top' } as never } : {}),
  }]);
}

/** Converts one AI sketch mark into Excalidraw elements; arrows bind to the screens they connect. */
export function markElements(spec: SketchSpec, rectOf: (id: string) => Rect | undefined): Element[] {
  switch (spec.type) {
    case 'arrow': return arrowElements(spec, rectOf);
    case 'note': return noteElements(spec);
    case 'box': return boxElements(spec);
    case 'text': return convert([{ type: 'text', id: spec.id, x: spec.x, y: spec.y, text: spec.text, fontSize: textSizes[spec.size ?? 'm'] ?? 20, fontFamily: 2, strokeColor: '#1e1e1e' }]);
    case 'image': return convert([{ type: 'image', id: spec.id, x: spec.x, y: spec.y, width: spec.width, height: spec.height, fileId: spec.assetId as never, status: 'saved' }]);
  }
}

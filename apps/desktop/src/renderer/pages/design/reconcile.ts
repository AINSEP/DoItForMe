import type { DesignAsset, DesignBoard, DesignScreen } from '../../../contracts/design.ts';
import { isScreenTitle, markElements, screenElements, screenIdFromLink, screenRect, titleId, type Element } from './scene.ts';

/** Revisions of the screens whose database position and title were last applied to the scene. */
export type Applied = Map<string, number>;

function patch(element: Element, fields: Record<string, unknown>): Element {
  return { ...element, ...fields, version: element.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: Date.now() } as Element;
}

export const screenIdOf = (element: Element) => element.type === 'embeddable' ? screenIdFromLink(element.link as string | null) : undefined;

type Pass = { screens: Map<string, DesignScreen>; applied: Applied; present: Set<string>; changed: boolean };

function fresh(screen: DesignScreen, element: Element) {
  const [frame] = screenElements(screen);
  return patch(element, { ...screenRect(screen), isDeleted: false, link: frame!.link });
}

function keepScreen(element: Element, id: string, pass: Pass): Element {
  const screen = pass.screens.get(id);
  if (!screen) { pass.changed ||= !element.isDeleted; return element.isDeleted ? element : patch(element, { isDeleted: true }); }
  pass.present.add(id);
  if (!element.isDeleted && pass.applied.get(id) === screen.revision) return element;
  pass.changed = true;
  return fresh(screen, element);
}

function keepTitle(element: Element, frames: ReadonlyMap<string, Element>, pass: Pass): Element {
  const id = element.id.slice('title-'.length);
  const screen = pass.screens.get(id);
  const frame = frames.get(id);
  if (!screen || !frame || frame.isDeleted) { pass.changed ||= !element.isDeleted; return element.isDeleted ? element : patch(element, { isDeleted: true }); }
  if (!element.isDeleted && pass.applied.get(id) === screen.revision) return element;
  pass.changed = true;
  const [, title] = screenElements({ ...screen, x: frame.x, y: frame.y });
  return patch(title!, { version: element.version });
}

function bindArrows(elements: Element[], added: readonly Element[]) {
  const bound = new Map<string, string[]>();
  for (const arrow of added) {
    for (const end of [arrow['startBinding'], arrow['endBinding']] as ({ elementId: string } | null)[]) {
      if (end) bound.set(end.elementId, [...(bound.get(end.elementId) ?? []), arrow.id]);
    }
  }
  return elements.map((element) => {
    const ids = bound.get(element.id);
    if (!ids) return element;
    const existing = (element.boundElements ?? []) as { id: string; type: string }[];
    return patch(element, { boundElements: [...existing, ...ids.map((id) => ({ id, type: 'arrow' }))] });
  });
}

function addMarks(board: DesignBoard, elements: Element[], known: ReadonlySet<string>) {
  const rects = new Map(elements.filter((element) => screenIdOf(element) && !element.isDeleted).map((element) => [screenIdOf(element)!, element]));
  const rectOf = (id: string) => rects.get(id);
  const added = board.marks.filter(({ id }) => !known.has(id)).flatMap((spec) => markElements(spec, rectOf));
  return added.length ? [...bindArrows(elements, added.filter((element) => element.type === 'arrow')), ...added] : elements;
}

/**
 * Brings an Excalidraw scene in line with the board: screens are added, moved (only when their revision changed),
 * restored or removed; AI marks the scene has never seen are converted. Everything else the owner drew is kept.
 */
export function reconcile(board: DesignBoard, current: readonly Element[], applied: Applied, known: ReadonlySet<string> = new Set()) {
  const pass: Pass = { screens: new Map(board.screens.map((screen) => [screen.id, screen])), applied, present: new Set(), changed: false };
  const kept = current.map((element) => {
    const id = screenIdOf(element);
    return id ? keepScreen(element, id, pass) : element;
  });
  const frames = new Map(kept.flatMap((element) => { const id = screenIdOf(element); return id ? [[id, element] as const] : []; }));
  let elements = kept.map((element) => isScreenTitle(element) ? keepTitle(element, frames, pass) : element);
  const missing = board.screens.filter(({ id }) => !pass.present.has(id));
  const replaced = new Set(missing.map(({ id }) => titleId(id)));
  elements = [...elements.filter(({ id }) => !replaced.has(id)), ...missing.flatMap(screenElements)];
  const seen = new Set([...known, ...current.map(({ id }) => id)]);
  const marked = addMarks(board, elements, seen);
  for (const screen of board.screens) applied.set(screen.id, screen.revision);
  return { elements: marked, changed: pass.changed || missing.length > 0 || marked !== elements };
}

export function boardFiles(assets: readonly DesignAsset[]) {
  return Object.fromEntries(assets.map(({ id, dataUrl, mime }) => [id, { id, dataURL: dataUrl, mimeType: mime, created: 0 }]));
}

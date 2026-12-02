import type { SidebarMove, SidebarSection } from '../../contracts/sidebar.ts';
import type { SidebarRow } from '../nav/sidebar-steps.ts';

export type DropEdge = 'before' | 'after' | 'inside';
export type SidebarDrop = { move: SidebarMove; target: HTMLElement; edge: DropEdge };
type ItemRow = Extract<SidebarRow, { kind: 'item' }>;
type SectionRow = Extract<SidebarRow, { kind: 'section' }>;

const rowSelector = '[data-sidebar-item], [data-sidebar-heading]';

/** The orderable sidebar row an element belongs to. Pinned rows outside a section wrapper are not orderable. */
export function rowFromElement(element: Element | null): { row: SidebarRow; element: HTMLElement } | undefined {
  const target = element?.closest<HTMLElement>(rowSelector);
  const section = target?.closest<HTMLElement>('[data-sidebar-section]')?.dataset['sidebarSection'] as SidebarSection | undefined;
  if (!target || !section) return;
  const item = target.dataset['sidebarItem'];
  return { element: target, row: item ? { kind: 'item', section, item } : { kind: 'section', section } };
}

export function rowElement(root: HTMLElement, row: SidebarRow) {
  const wrapper = root.querySelector<HTMLElement>(`[data-sidebar-section="${CSS.escape(row.section)}"]`);
  if (row.kind === 'section') return wrapper?.querySelector<HTMLElement>('[data-sidebar-heading]') ?? undefined;
  return root.querySelector<HTMLElement>(`[data-sidebar-item="${CSS.escape(row.item)}"]`) ?? undefined;
}

const middle = (element: Element) => {
  const { top, height } = element.getBoundingClientRect();
  return top + height / 2;
};

function sectionDrop(root: HTMLElement, source: SectionRow, y: number): SidebarDrop | undefined {
  const all = [...root.querySelectorAll<HTMLElement>('[data-sidebar-section]')];
  const others = all.filter((element) => element.dataset['sidebarSection'] !== source.section);
  const next = others.find((element) => y < middle(element));
  const target = next ?? others.at(-1);
  const anchor = target?.dataset['sidebarSection'] as SidebarSection | undefined;
  if (!target || !anchor) return;
  // Dropping where the section already sits changes nothing, so it shows no indicator.
  const neighbor = next ? all[all.indexOf(next) - 1] : all.at(-1);
  if (neighbor?.dataset['sidebarSection'] === source.section) return;
  const position = next ? 'before' : 'after';
  return { target, edge: position, move: { kind: 'section', section: source.section, anchor, position } };
}

function closestRow(rows: HTMLElement[], y: number) {
  let best: { element: HTMLElement; distance: number } | undefined;
  for (const element of rows) {
    const { top, bottom } = element.getBoundingClientRect();
    const distance = y < top ? top - y : y > bottom ? y - bottom : 0;
    if (!best || distance < best.distance) best = { element, distance };
  }
  return best?.element;
}

function sectionItems(target: HTMLElement) {
  return [...(target.closest('[data-sidebar-section]')?.querySelectorAll<HTMLElement>('[data-sidebar-item]') ?? [])]
    .map((element) => element.dataset['sidebarItem']);
}

function headingDrop(source: ItemRow, target: HTMLElement, section: SidebarSection): SidebarDrop | undefined {
  const items = sectionItems(target);
  if (items[0] === source.item) return;
  const anchor = items.find((id) => id !== source.item);
  return { target, edge: 'inside', move: { kind: 'item', item: source.item, section, anchor, position: 'before' } };
}

function itemDrop(root: HTMLElement, source: ItemRow, y: number): SidebarDrop | undefined {
  const rows = [...root.querySelectorAll<HTMLElement>(rowSelector)].filter((element) => element.getClientRects().length > 0);
  const hit = rowFromElement(closestRow(rows, y) ?? null);
  if (!hit) return;
  const { row, element: target } = hit;
  if (row.kind === 'section') return headingDrop(source, target, row.section);
  if (row.item === source.item) return;
  const position = y < middle(target) ? 'before' : 'after';
  if (row.section === source.section) {
    const items = sectionItems(target);
    const offset = items.indexOf(row.item) - items.indexOf(source.item);
    if (offset === (position === 'before' ? 1 : -1)) return;
  }
  return { target, edge: position, move: { kind: 'item', item: source.item, section: row.section, anchor: row.item, position } };
}

/** Where a dragged row would land for a pointer at `y`, or nothing when the drop would not change the order. */
export function findDrop(root: HTMLElement, source: SidebarRow, y: number) {
  return source.kind === 'section' ? sectionDrop(root, source, y) : itemDrop(root, source, y);
}

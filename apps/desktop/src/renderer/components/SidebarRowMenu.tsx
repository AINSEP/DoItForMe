import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '@jini-ai/ui';
import { menuFocusIndex } from '@jini-ai/ui/browser';
import type { SidebarMove } from '../../contracts/sidebar.ts';
import { sectionTargets, sidebarRowKey, sidebarStep, type SidebarGroups, type SidebarRow } from '../nav/sidebar-steps.ts';
import { rowFromElement } from './sidebar-drop.ts';

export type MenuRequest = { row: SidebarRow; x: number; y: number };
type Entry = { key: string; label?: string; disabled?: boolean; submenu?: boolean; expanded?: boolean; run?: () => void };

function menuItems(menu: HTMLElement | null) {
  return [...menu?.querySelectorAll<HTMLElement>(':scope > [role="menuitem"]') ?? []];
}

function navigate(event: KeyboardEvent<HTMLElement>) {
  const items = menuItems(event.currentTarget);
  const next = menuFocusIndex({ key: event.key, current: items.indexOf(document.activeElement as HTMLElement), count: items.length });
  if (next === null) return false;
  event.preventDefault();
  items[next]?.focus();
  return true;
}

function useClampedPosition(menu: RefObject<HTMLDivElement | null>, x: number, y: number) {
  const [position, setPosition] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const rect = menu.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition({
      left: Math.max(4, Math.min(x, window.innerWidth - rect.width - 4)),
      top: Math.max(4, Math.min(y, window.innerHeight - rect.height - 4)),
    });
  }, [menu, x, y]);
  return position;
}

function MenuList({ entries, label, x, y, menu, onKeyDown }: {
  entries: Entry[]; label: string; x: number; y: number; menu: RefObject<HTMLDivElement | null>; onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}) {
  const position = useClampedPosition(menu, x, y);
  useEffect(() => { menuItems(menu.current).find((item) => !item.hasAttribute('aria-disabled'))?.focus(); }, [menu]);
  return createPortal(<div ref={menu} role="menu" aria-label={label} className="difm-sidebar-menu" style={position} onKeyDown={onKeyDown}>
    {entries.map((entry) => entry.label === undefined ? <div role="separator" key={entry.key} /> : (
      <button type="button" role="menuitem" key={entry.key} tabIndex={-1} aria-disabled={entry.disabled || undefined}
        aria-haspopup={entry.submenu ? 'menu' : undefined} aria-expanded={entry.submenu ? entry.expanded : undefined}
        onClick={() => { if (!entry.disabled) entry.run?.(); }}>
        <span>{entry.label}</span>{entry.submenu && <span aria-hidden="true">›</span>}
      </button>
    ))}
  </div>, document.body);
}

function useOutsideClose(menus: RefObject<HTMLDivElement | null>[], close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    const down = (event: PointerEvent) => {
      if (!menus.some(({ current }) => current?.contains(event.target as Node))) latest.current();
    };
    window.addEventListener('pointerdown', down, { capture: true });
    return () => window.removeEventListener('pointerdown', down, { capture: true });
  }, [menus]);
}

function useSubmenu(menu: RefObject<HTMLDivElement | null>) {
  const [position, setPosition] = useState<{ x: number; y: number }>();
  const trigger = () => menu.current?.querySelector<HTMLElement>('[aria-haspopup="menu"]');
  return {
    position,
    open: () => {
      const rect = trigger()?.getBoundingClientRect();
      if (rect) setPosition({ x: rect.right - 4, y: rect.top - 4 });
    },
    close: () => { setPosition(undefined); trigger()?.focus(); },
  };
}

/** Keyboard and right-click alternative to dragging: move a sidebar row up, down, or into another section. */
export function SidebarRowMenu({ request, groups, label, onMove, onReset, onClose }: {
  request: MenuRequest; groups: SidebarGroups; label: string;
  onMove: (move: SidebarMove, row: SidebarRow) => void; onReset: () => void; onClose: (restoreFocus: boolean) => void;
}) {
  const t = useT();
  const { row } = request;
  const main = useRef<HTMLDivElement>(null);
  const second = useRef<HTMLDivElement>(null);
  const [menus] = useState(() => [main, second]);
  const submenu = useSubmenu(main);
  useOutsideClose(menus, () => onClose(false));
  const act = (move: SidebarMove | undefined) => () => { if (move) { onClose(false); onMove(move, row); } };
  const up = sidebarStep(groups, row, -1);
  const down = sidebarStep(groups, row, 1);
  const targets = row.kind === 'item' ? sectionTargets(groups, row) : [];
  const entries: Entry[] = [
    { key: 'up', label: t('Move up'), disabled: !up, run: act(up) },
    { key: 'down', label: t('Move down'), disabled: !down, run: act(down) },
    ...targets.length ? [{ key: 'to', label: t('Move to section'), submenu: true, expanded: Boolean(submenu.position), run: submenu.open }] : [],
    { key: 'separator' },
    { key: 'reset', label: t('Reset sidebar order'), run: () => { onClose(true); onReset(); } },
  ];
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (navigate(event)) return;
    if (event.key === 'Tab') onClose(false);
    if (event.key === 'Escape') { event.preventDefault(); onClose(true); }
    if (event.key === 'ArrowRight' && document.activeElement?.getAttribute('aria-haspopup') === 'menu') { event.preventDefault(); submenu.open(); }
  };
  const onSubmenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (navigate(event)) return;
    if (event.key === 'Tab') onClose(false);
    if (event.key === 'Escape' || event.key === 'ArrowLeft') { event.preventDefault(); submenu.close(); }
  };
  return <>
    <MenuList entries={entries} label={t('{name} options', { name: label })} x={request.x} y={request.y} menu={main} onKeyDown={onKeyDown} />
    {submenu.position && <MenuList entries={targets.map(({ section, label: name, move }) => ({ key: section, label: t(name), run: act(move) }))}
      label={t('Move to section')} x={submenu.position.x} y={submenu.position.y} menu={second} onKeyDown={onSubmenuKeyDown} />}
  </>;
}

/** The "…" button that appears over the hovered sidebar row and opens its move menu. */
export function SidebarMoreButton({ root, enabled, labelFor, onOpen }: {
  root: RefObject<HTMLElement | null>; enabled: boolean; labelFor: (row: SidebarRow) => string; onOpen: (request: MenuRequest) => void;
}) {
  const t = useT();
  const [hover, setHover] = useState<{ row: SidebarRow; top: number; height: number }>();
  useEffect(() => {
    const host = root.current;
    setHover(undefined);
    if (!host || !enabled) return;
    const move = (event: PointerEvent) => {
      const found = rowFromElement(event.target as Element);
      if (!found) return;
      const top = found.element.getBoundingClientRect().top - host.getBoundingClientRect().top + host.scrollTop;
      const next = { row: found.row, top, height: found.element.offsetHeight };
      setHover((old) => old && sidebarRowKey(old.row) === sidebarRowKey(next.row) && old.top === top ? old : next);
    };
    const leave = () => setHover(undefined);
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerleave', leave);
    return () => { host.removeEventListener('pointermove', move); host.removeEventListener('pointerleave', leave); };
  }, [root, enabled]);
  if (!hover || !enabled) return null;
  const name = t('More options for {name}', { name: labelFor(hover.row) });
  return <button type="button" className="difm-sidebar-more" data-kind={hover.row.kind} tabIndex={-1} aria-haspopup="menu"
    aria-label={name} title={name} style={{ top: hover.top, height: hover.height }}
    onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); onOpen({ row: hover.row, x: rect.left, y: rect.bottom + 2 }); }}>
    <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
      <circle cx="3.5" cy="8" r="1.3" /><circle cx="8" cy="8" r="1.3" /><circle cx="12.5" cy="8" r="1.3" />
    </svg>
  </button>;
}

import { Sidebar, type NavSections } from '@jini-ai/admin/react';
import type { AdminNavGroup } from '@jini-ai/core/contracts/site/nav';
import { useT } from '@jini-ai/ui';
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { useInterfacePreferences } from '../hooks/use-interface-preferences.ts';
import { sidebarSectionByLabel, type SidebarMove, type SidebarSection } from '../../contracts/sidebar.ts';
import { sidebarLayout } from '../nav/sidebar-layout.ts';
import { sidebarStep, type SidebarGroups, type SidebarRow } from '../nav/sidebar-steps.ts';
import { rowElement, rowFromElement } from './sidebar-drop.ts';
import { SidebarMoreButton, SidebarRowMenu, type MenuRequest } from './SidebarRowMenu.tsx';
import { useSidebarDnd } from './use-sidebar-dnd.ts';
import { useSidebarOrder } from './use-sidebar-order.ts';
import './sidebar-order.css';
import { customPanelId, viewsPanelId } from '../views/routes.ts';
import { DIFM_PANELS } from '../nav/panels.ts';

const builtInIds = new Set([...DIFM_PANELS.map(({ id }) => id), viewsPanelId, customPanelId]);
const keyShortcuts = 'Shift+F10 Alt+ArrowUp Alt+ArrowDown';
type SidebarPreferences = ReturnType<typeof useInterfacePreferences>['sidebar'];
type Translate = ReturnType<typeof useT>;

function sidebarItemLabel(id: string, label: string, t: Translate) {
  return builtInIds.has(id) ? t(label) : label;
}

/** Marks Jini's rendered heading and page rows so drag, menu and keyboard handlers can find them. */
function tagRows(host: HTMLElement, ids: readonly string[]) {
  const heading = host.querySelector('.cms-group');
  heading?.setAttribute('data-sidebar-heading', '');
  heading?.setAttribute('aria-keyshortcuts', keyShortcuts);
  host.querySelectorAll('.cms-section-items > *').forEach((row, index) => {
    const id = ids[index];
    if (!id) return;
    row.setAttribute('data-sidebar-item', id);
    row.setAttribute('draggable', 'false');
    if (row.matches('a')) row.setAttribute('aria-keyshortcuts', keyShortcuts);
  });
}

function LocalizedGroup({ group, section, preferences }: { group: AdminNavGroup; section?: SidebarSection; preferences: SidebarPreferences }) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const label = group.label && t(group.label);
  const named = group.label && sidebarSectionByLabel.get(group.label);
  const open = !named || preferences.sections[named] !== false;
  const sections: NavSections = {
    isOpen: () => open,
    toggle: () => { if (named) preferences.setSection(named, !open); },
  };
  const items = group.items.map((item) => ({ ...item, label: sidebarItemLabel(item.id, item.label, t) }));
  useLayoutEffect(() => {
    // Jini derives IDs from ASCII letters in the heading, so different translations can share an ID.
    const host = root.current;
    const panel = host?.querySelector('.cms-section-items');
    if (!host || !panel) return;
    panel.id = 'difm-sidebar-section-' + (group.label ?? 'top').toLowerCase().replace(/[^a-z0-9]+/gu, '-');
    host.querySelector('.cms-group-toggle')?.setAttribute('aria-controls', panel.id);
    if (section) tagRows(host, group.items.map(({ id }) => id));
  });
  return <div ref={root} data-sidebar-section={section}>
    <Sidebar.Nav groups={[{ label, items }]} collapsibleGroups={label && named ? [label] : []}
      soonLabel={t('Soon')} useNavSectionsHook={() => sections} />
  </div>;
}

function rowLabel(groups: SidebarGroups, row: SidebarRow, t: Translate) {
  const group = groups.find(({ section }) => section === row.section);
  if (row.kind === 'section') return group ? t(group.label) : row.section;
  const item = group?.items.find(({ id }) => id === row.item);
  return item ? sidebarItemLabel(item.id, item.label, t) : row.item;
}

function moveMessage(move: SidebarMove, row: SidebarRow, label: (row: SidebarRow) => string, t: Translate) {
  if (move.kind === 'item' && move.section !== row.section) {
    return t('Moved {name} to {section}.', { name: label(row), section: label({ kind: 'section', section: move.section }) });
  }
  return t('Moved {name}.', { name: label(row) });
}

function useSidebarActions({ groups, preferences }: { groups: readonly AdminNavGroup[]; preferences: SidebarPreferences }) {
  const t = useT();
  const scroll = useRef<HTMLDivElement>(null);
  const { order, change } = useSidebarOrder({ groups, preferences });
  const layout = useMemo(() => sidebarLayout(groups, order), [groups, order]);
  const [status, setStatus] = useState('');
  const announce = (message: string) => { setStatus(''); requestAnimationFrame(() => setStatus(message)); };
  const labelFor = (row: SidebarRow) => rowLabel(layout.visible, row, t);
  const reveal = useRef<{ row: SidebarRow; focus: boolean }>(undefined);
  const focusRow = (row: SidebarRow) => requestAnimationFrame(() => { if (scroll.current) rowElement(scroll.current, row)?.focus(); });
  useLayoutEffect(() => {
    // Runs after a move re-renders the rows, so the moved row is found in its new place.
    const target = reveal.current;
    const element = target && scroll.current && rowElement(scroll.current, target.row);
    reveal.current = undefined;
    element?.scrollIntoView({ block: 'nearest' });
    if (target?.focus) element?.focus();
  }, [layout]);
  const commit = (move: SidebarMove, row: SidebarRow, focus = false) => {
    const message = moveMessage(move, row, labelFor, t);
    reveal.current = { row, focus };
    void change({ action: 'move', move }).then((saved) => { if (saved) announce(message); });
  };
  const reset = () => { void change({ action: 'reset' }).then((saved) => { if (saved) announce(t('Sidebar order reset.')); }); };
  return { scroll, layout, status, labelFor, focusRow, commit, reset };
}

function keyAction(event: KeyboardEvent): 'menu' | -1 | 1 | undefined {
  if ((event.key === 'F10' && event.shiftKey) || event.key === 'ContextMenu') return 'menu';
  if (!event.altKey) return;
  if (event.key === 'ArrowUp') return -1;
  if (event.key === 'ArrowDown') return 1;
}

function useRowKeys({ enabled, groups, commit, openMenu }: {
  enabled: boolean; groups: SidebarGroups; commit: (move: SidebarMove, row: SidebarRow, focus: boolean) => void; openMenu: (request: MenuRequest) => void;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const found = enabled ? rowFromElement(event.target as Element) : undefined;
    const key = keyAction(event);
    if (!found || !key) return;
    event.preventDefault();
    if (key === 'menu') {
      const rect = found.element.getBoundingClientRect();
      openMenu({ row: found.row, x: rect.left + 16, y: rect.bottom + 2 });
      return;
    }
    const move = sidebarStep(groups, found.row, key);
    if (move) commit(move, found.row, true);
  };
  const onContextMenu = (event: MouseEvent<HTMLElement>) => {
    const found = enabled ? rowFromElement(event.target as Element) : undefined;
    if (!found) return;
    event.preventDefault();
    const rect = found.element.getBoundingClientRect();
    const keyboard = event.clientX === 0 && event.clientY === 0;
    openMenu({ row: found.row, x: keyboard ? rect.left + 16 : event.clientX, y: keyboard ? rect.bottom + 2 : event.clientY });
  };
  return { onKeyDown, onContextMenu };
}

export function AppSidebar({ groups, activeId, preferences }: {
  groups: readonly AdminNavGroup[]; activeId: string; preferences: SidebarPreferences;
}) {
  const t = useT();
  const actions = useSidebarActions({ groups, preferences });
  const { scroll, layout, labelFor } = actions;
  const enabled = !preferences.collapsed && Boolean(preferences.changeOrder);
  const [menu, setMenu] = useState<MenuRequest>();
  const dnd = useSidebarDnd({ enabled, onDrop: actions.commit, labelFor });
  const keys = useRowKeys({ enabled, groups: layout.visible, commit: actions.commit, openMenu: setMenu });
  const closeMenu = (restore: boolean) => { if (menu && restore) actions.focusRow(menu.row); setMenu(undefined); };
  return (
    <Sidebar activeId={activeId} base="#" label={t('Main navigation')} id="difm-sidebar" railStorageKey="difm.sidebar.rail"
      railOverride={preferences.collapsed} onRailCollapsedChange={preferences.setCollapsed}>
      <div ref={scroll} className="difm-sidebar-scroll" data-reorderable={enabled || undefined} {...dnd.containerProps} {...keys}>
        {layout.fixed.map((group) => <LocalizedGroup key={group.label ?? 'top'} group={group} preferences={preferences} />)}
        {layout.visible.map((group) => <LocalizedGroup key={group.section} group={group} section={group.section} preferences={preferences} />)}
        <SidebarMoreButton root={scroll} enabled={enabled && !dnd.dragging && !menu} labelFor={labelFor} onOpen={setMenu} />
      </div>
      {menu && <SidebarRowMenu request={menu} groups={layout.visible} label={labelFor(menu.row)} onMove={(move, row) => actions.commit(move, row, true)}
        onReset={actions.reset} onClose={closeMenu} />}
      <span className="difm-visually-hidden" role="status" aria-live="polite">{actions.status}</span>
      <Sidebar.Footer className="difm-sidebar-footer">
        <Sidebar.RailToggle expandLabel={t('Expand sidebar')} collapseLabel={t('Collapse sidebar')} />
      </Sidebar.Footer>
    </Sidebar>
  );
}

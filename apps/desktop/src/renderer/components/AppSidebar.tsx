import { Sidebar, type useSidebar, type NavSections } from '@jini-ai/admin/react';
import type { AdminNavGroup, AdminNavItem } from '@jini-ai/core/contracts/site/nav';
import type { useSidebarEmptyClickToggle } from '@jini-ai/admin/shell/hooks/use-sidebar-empty-click-toggle.hooks';
import type { useT } from '@jini-ai/ui';
import { pageNavigation } from '../shared/page-context-marks.ts';
import { FILES_PANEL_ID } from '@difm/contracts/files';
import { LIBRARY_PANEL_ID, MEDIA_PANEL_ID, sidebarGroups, type NamedGroup } from '@difm/contracts';
import { type useNarrowWindow, RAIL_BELOW } from '../hooks/use-narrow-window.ts';
import { SortableGroup, SortableGroups, SortableItem, type useSortableOrder, type SortableOrderPort, type SortableTranslate } from '@jini-ai/ui/sortable/react';
import '@jini-ai/ui/sortable/style.css';
import { useCallback, useLayoutEffect, useMemo, useRef, type MouseEvent, type RefObject } from 'react';
import type { useInterfacePreferences } from '../hooks/use-interface-preferences.ts';
import './sidebar-order.css';
import { routeHref } from '@difm/contracts/route-location';
import type { DisplaySettings } from '../../contracts/app-data.ts';
import { itemLabel, openCalendarPage } from '../nav/page-targets.ts';
import type { CalendarBridge } from '@difm/contracts/calendar';
import type { useSidebarDrop } from '../nav/use-sidebar-drop.ts';
import type { useLearningWaiting } from '../nav/use-learning-waiting.ts';
import { waitingAttributes } from '../nav/learning-waiting.ts';
import { SidebarBrand } from '../shared/ShellChrome.tsx';
import type { useRevealCurrent } from '../nav/use-reveal-current.ts';

const filePageIds = new Set([FILES_PANEL_ID, MEDIA_PANEL_ID, LIBRARY_PANEL_ID]);
type SidebarPreferences = ReturnType<typeof useInterfacePreferences>['sidebar'];
type Translate = ReturnType<typeof useT>;
export type SidebarHooks = {
  useT: typeof useT; useSidebar: typeof useSidebar; useNarrowWindow: typeof useNarrowWindow;
  useSortableOrder: typeof useSortableOrder; useSidebarDrop: typeof useSidebarDrop;
  useLearningWaiting: typeof useLearningWaiting; useUniquePanelIds: typeof useUniquePanelIds;
  useRevealCurrent: typeof useRevealCurrent;
  useSidebarEmptyClickToggle: typeof useSidebarEmptyClickToggle;
};

const alwaysOpen: NavSections = { isOpen: () => true, toggle: () => {} };
const useAlwaysOpen = () => alwaysOpen;
/** Without the app-data bridge nothing is stored: the defaults show and reordering is off. */
const noPort: SortableOrderPort = { load: () => Promise.resolve(undefined), save: () => {} };

/** The package names a "group"; the sidebar calls it a "section". */
const sidebarKeys: Record<string, string> = {
  'Move to group': 'Move to section', 'Reset order': 'Reset sidebar order', 'Order reset.': 'Sidebar order reset.',
  'Moved {name} to {group}.': 'Moved {name} to {section}.',
};

function sidebarTranslate(t: Translate): SortableTranslate {
  return (key, vars = {}) => t(sidebarKeys[key] ?? key, { ...vars, section: vars['group'] ?? '' });
}

const panelId = (name: string) => 'difm-sidebar-section-' + name.toLowerCase().replace(/[^a-z0-9]+/gu, '-');

/** Groups without a section (Chat) stay pinned above the sortable sections. */
function FixedGroup({ group, useT }: { group: AdminNavGroup; useT: SidebarHooks['useT'] }) {
  const t = useT();
  const label = group.label && t(group.label);
  const items = group.items.map((item) => ({ ...item, label: itemLabel(item, t) }));
  return <Sidebar.Nav groups={[{ label, items }]} soonLabel={t('Soon')} useNavSectionsHook={useAlwaysOpen} />;
}

/**
 * The section name is plain text, so a click on it counts as blank sidebar space and toggles the nav
 * (owner, 2026-12-09). The chevron is the section's own collapse button, for mouse, keyboard and touch.
 */
function SectionHeader({ label, open, rail, controls, onToggle, t }: { label: string; open: boolean; rail: boolean; controls: string; onToggle: () => void; t: Translate }) {
  if (rail) return <div className="cms-group">{label}</div>;
  const name = t(open ? 'Collapse the {section} section' : 'Expand the {section} section', { section: label });
  return <div className={`cms-group cms-group-head${open ? '' : ' is-closed'}`}>
    <span>{label}</span>
    <button type="button" className="cms-group-toggle" aria-expanded={open} aria-controls={controls} aria-label={name} title={name} onClick={onToggle}>
      <svg className="cms-group-chevron" viewBox="0 0 18 18" fill="none" aria-hidden="true">
        <path d="M5 7l4 4 4-4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  </div>;
}

/** A section as a sortable group: DIFM's own heading, and one Jini `Sidebar.Nav` row per page so icons, active state and rail tooltips stay Jini's. */
function sectionGroup({ group, rail, preferences, waiting, t }: { group: NamedGroup; rail: boolean; preferences: SidebarPreferences; waiting: number; t: Translate }) {
  const label = t(group.label);
  const open = rail || preferences.sections[group.section] !== false;
  const controls = panelId(group.label);
  // Owner 2026-12-09: Custom pages are unfinished. Grey them with a Soon badge, but keep them clickable for previews.
  const soon = group.section === 'custom';
  return <SortableGroup key={group.section} id={group.section} label={label} collapsed={!open} className="cms-section"
    itemsProps={{ id: controls, className: 'cms-section-items' }}
    header={<SectionHeader label={label} open={open} rail={rail} controls={controls} t={t} onToggle={() => preferences.setSection(group.section, !open)} />}>
    {group.items.filter(({ id }) => preferences.items[id] !== false).map((item) => {
      const name = itemLabel(item, t);
      return <SortableItem key={item.id} id={item.id} label={name}>
        <Sidebar.Nav groups={[{ items: [{ ...item, label: name, ...waitingAttributes({ id: item.id, name, waiting, t }), ...(soon ? { soon: true, soonPreviewable: true } : {}) }] }]} soonLabel={t('Soon')} useNavSectionsHook={useAlwaysOpen} />
      </SortableItem>;
    })}
  </SortableGroup>;
}

/** Each one-row `Sidebar.Nav` renders a panel with the same generated id; only the sections' own panels keep ids. */
export function useUniquePanelIds(root: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const host = root.current;
    host?.querySelectorAll('.jini-sortable-item .cms-section-items[id]').forEach((panel) => panel.removeAttribute('id'));
    const fixed = host?.querySelector(':scope > .cms-section > .cms-section-items');
    if (fixed) fixed.id = panelId('top');
  });
}

function SortableSections({ groups, activeId, preferences, root, hooks }: {
  groups: readonly AdminNavGroup[]; activeId: string; preferences: SidebarPreferences; root: RefObject<HTMLDivElement | null>; hooks: SidebarHooks;
}) {
  const t = hooks.useT();
  hooks.useUniquePanelIds(root);
  const waiting = hooks.useLearningWaiting();
  const { collapsed: rail } = hooks.useSidebar();
  const describeError = useCallback(() => t('Could not save sidebar order.'), [t]);
  const saved = hooks.useSortableOrder({ port: preferences.orderPort ?? noPort }, { describeError });
  const onOrderChange = hooks.useSidebarDrop(root, saved.onOrderChange);
  const { named } = useMemo(() => sidebarGroups(groups), [groups]);
  const translate = useMemo(() => sidebarTranslate(t), [t]);
  hooks.useRevealCurrent(root, activeId, saved.ready);
  if (!saved.ready) return null;
  return <>
    <SortableGroups order={saved.order} onOrderChange={onOrderChange} label={t('Sidebar sections')} translate={translate}
      disabled={rail || !preferences.orderPort}>
      {named.map((group) => sectionGroup({ group, rail, preferences, waiting, t }))}
    </SortableGroups>
    {saved.saveError && <p className="difm-sidebar-error" role="alert">{saved.saveError}</p>}
  </>;
}

/**
 * A click on blank sidebar space (section names, gaps between rows, never a link or button) collapses
 * or expands the nav (owner, 2026-12-09). On file pages it flips the "pin navigation open" choice instead,
 * since that is what decides the rail there. The AI does the same through settings.set.
 */
function ToggleOnEmptyClick({ toggle, useEmptyClickToggle }: {
  toggle: () => void; useEmptyClickToggle: typeof useSidebarEmptyClickToggle;
}) {
  useEmptyClickToggle({ toggleRail: toggle }, { navId: 'difm-sidebar' });
  return null;
}

// Historical rationale for the earlier expand-only behavior, replaced by the two-way toggle above:

/** In the collapsed rail, a click on blank space (not an icon) expands the sidebar; expanded, blank clicks do nothing. */

function RailToggleOnEmptyClick({ hooks }: { hooks: SidebarHooks }) {
  const { toggleRail } = hooks.useSidebar();
  return <ToggleOnEmptyClick toggle={toggleRail} useEmptyClickToggle={hooks.useSidebarEmptyClickToggle} />;
}

function openCalendar(event: MouseEvent<HTMLDivElement>, calendar?: CalendarBridge) {
  if (!calendar || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if (!(event.target instanceof Element) || !event.target.closest(`a[href="${routeHref('/calendar')}"]`)) return;
  event.preventDefault();
  openCalendarPage(calendar);
}

function SidebarItems({ groups, preferences, hooks }: { groups: readonly AdminNavGroup[]; preferences: SidebarPreferences; hooks: SidebarHooks }) {
  const t = hooks.useT();
  const { collapsed } = hooks.useSidebar();
  if (collapsed || !preferences.orderPort) return null;
  const { named } = sidebarGroups(groups);
  return <details className="difm-sidebar-items">
    <summary>{t('Sidebar links')}</summary>
    <div className="difm-sidebar-item-options">
      {named.flatMap(({ items }) => items).map((item) => <label key={item.id}>
        <input type="checkbox" checked={preferences.items[item.id] !== false}
          onChange={(event) => preferences.setItem(item.id, event.currentTarget.checked)} />{itemLabel(item, t)}
      </label>)}
    </div>
  </details>;
}

/**
 * On file pages the rail follows the "keep navigation open on file pages" choice, so the same
 * expand/collapse toggle every page shows flips that choice instead of the general one.
 */
const filesRail = (pinned: boolean, toggle: () => void, useSidebar: SidebarHooks['useSidebar']): typeof useSidebar => function useFilesRail() {
  return { ...useSidebar(), collapsed: !pinned, toggleRail: toggle };
};

export function AppSidebar({ groups, activeId, preferences, calendar, viewingFile, version, hooks }: {
  groups: readonly AdminNavGroup[]; activeId: string; preferences: SidebarPreferences; calendar?: CalendarBridge;
  viewingFile: boolean; version: string | null; hooks: SidebarHooks;
}) {
  const t = hooks.useT();
  const narrow = hooks.useNarrowWindow({ below: RAIL_BELOW });
  const scroll = useRef<HTMLDivElement>(null);
  const fixed = useMemo(() => sidebarGroups(groups).fixed, [groups]);
  const filesPage = viewingFile || filePageIds.has(activeId);
  const collapsed = filesPage ? !preferences.filesPinned : narrow || preferences.collapsed;
  const { filesPinned, setFilesPinned } = preferences;
  const togglePin = useCallback(() => setFilesPinned(!filesPinned), [filesPinned, setFilesPinned]);
  const useFilesRail = useMemo(() => filesRail(filesPinned, togglePin, hooks.useSidebar), [filesPinned, togglePin, hooks.useSidebar]);
  return (
    <Sidebar activeId={activeId} base="" routeHref={routeHref} label={t('Main navigation')} id="difm-sidebar" railStorageKey="difm.sidebar.rail"
      railOverride={collapsed} onRailCollapsedChange={(value) => { if (!narrow && !filesPage) preferences.setCollapsed(value); }}>
      {filesPage ? <ToggleOnEmptyClick toggle={togglePin} useEmptyClickToggle={hooks.useSidebarEmptyClickToggle} /> : <RailToggleOnEmptyClick hooks={hooks} />}
      <SidebarBrand version={version} />
      <div ref={scroll} className="difm-sidebar-scroll" {...pageNavigation({
        collapsed, narrow, filesPage, normalCollapsed: preferences.collapsed, filesPinned: preferences.filesPinned,
      })} onClick={(event) => openCalendar(event, calendar)}>
        {fixed.map((group) => <FixedGroup key={group.label ?? 'top'} group={group} useT={hooks.useT} />)}
        <SortableSections groups={groups} activeId={activeId} preferences={preferences} root={scroll} hooks={hooks} />
      </div>
      <Sidebar.Footer className="difm-sidebar-footer">
        <SidebarItems groups={groups} preferences={preferences} hooks={hooks} />
        <Sidebar.RailToggle expandLabel={t('Expand sidebar')} collapseLabel={t('Collapse sidebar')} useSidebarHook={filesPage ? useFilesRail : undefined} />
      </Sidebar.Footer>
    </Sidebar>
  );
}

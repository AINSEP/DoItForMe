import { Sidebar, useSidebar, type NavSections } from '@jini-ai/admin/react';
import type { AdminNavGroup, AdminNavItem } from '@jini-ai/core/contracts/site/nav';
import { useSidebarEmptyClickToggle } from '@jini-ai/admin/shell/hooks/use-sidebar-empty-click-toggle.hooks';
import { useT } from '@jini-ai/ui';
import { pageNavigation } from '../shared/page-context-marks.ts';
import { FILES_PANEL_ID } from '@difm/contracts/files';
import { LIBRARY_PANEL_ID, MEDIA_PANEL_ID, sidebarGroups, type NamedGroup, DIFM_PANELS } from '@difm/contracts';
import { useNarrowWindow, RAIL_BELOW } from '../hooks/use-narrow-window.ts';
import { SortableGroup, SortableGroups, SortableItem, useSortableOrder, type SortableOrderPort, type SortableTranslate } from '@jini-ai/ui/sortable/react';
import '@jini-ai/ui/sortable/style.css';
import { useCallback, useLayoutEffect, useMemo, useRef, type MouseEvent, type RefObject } from 'react';
import type { useInterfacePreferences } from '../hooks/use-interface-preferences.ts';
import './sidebar-order.css';
import type { DisplaySettings } from '../../contracts/app-data.ts';
import { customPanelId, viewsPanelId } from '../views/routes.ts';
import type { CalendarBridge } from '@difm/contracts/calendar';
import { useSidebarDrop } from '../nav/use-sidebar-drop.ts';
import { useLearningWaiting } from '../nav/use-learning-waiting.ts';
import { waitingAttributes } from '../nav/learning-waiting.ts';
import { SidebarBrand } from '../shared/ShellChrome.tsx';

const builtInIds = new Set([...DIFM_PANELS.map(({ id }) => id), viewsPanelId, customPanelId]);
const filePageIds = new Set([FILES_PANEL_ID, MEDIA_PANEL_ID, LIBRARY_PANEL_ID]);
type SidebarPreferences = ReturnType<typeof useInterfacePreferences>['sidebar'];
type Translate = ReturnType<typeof useT>;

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

function itemLabel(item: AdminNavItem, t: Translate) {
  return builtInIds.has(item.id) ? t(item.label) : item.label;
}

const panelId = (name: string) => 'difm-sidebar-section-' + name.toLowerCase().replace(/[^a-z0-9]+/gu, '-');

/** Groups without a section (Chat) stay pinned above the sortable sections. */
function FixedGroup({ group }: { group: AdminNavGroup }) {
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
function useUniquePanelIds(root: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const host = root.current;
    host?.querySelectorAll('.jini-sortable-item .cms-section-items[id]').forEach((panel) => panel.removeAttribute('id'));
    const fixed = host?.querySelector(':scope > .cms-section > .cms-section-items');
    if (fixed) fixed.id = panelId('top');
  });
}

function SortableSections({ groups, preferences, root, useSidebarDropHook = useSidebarDrop, useLearningWaitingHook = useLearningWaiting }: {
  groups: readonly AdminNavGroup[]; preferences: SidebarPreferences; root: RefObject<HTMLDivElement | null>;
  useSidebarDropHook?: typeof useSidebarDrop; useLearningWaitingHook?: typeof useLearningWaiting;
}) {
  const t = useT();
  useUniquePanelIds(root);
  const waiting = useLearningWaitingHook();
  const { collapsed: rail } = useSidebar();
  const describeError = useCallback(() => t('Could not save sidebar order.'), [t]);
  const saved = useSortableOrder({ port: preferences.orderPort ?? noPort }, { describeError });
  const onOrderChange = useSidebarDropHook(root, saved.onOrderChange);
  const { named } = useMemo(() => sidebarGroups(groups), [groups]);
  const translate = useMemo(() => sidebarTranslate(t), [t]);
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
function ToggleOnEmptyClick({ toggle, useEmptyClickToggle = useSidebarEmptyClickToggle }: {
  toggle: () => void; useEmptyClickToggle?: typeof useSidebarEmptyClickToggle;
}) {
  useEmptyClickToggle({ toggleRail: toggle }, { navId: 'difm-sidebar' });
  return null;
}

// Historical rationale for the earlier expand-only behavior, replaced by the two-way toggle above:

/** In the collapsed rail, a click on blank space (not an icon) expands the sidebar; expanded, blank clicks do nothing. */

function RailToggleOnEmptyClick({ useSidebarState = useSidebar }: { useSidebarState?: typeof useSidebar }) {
  const { toggleRail } = useSidebarState();
  return <ToggleOnEmptyClick toggle={toggleRail} />;
}

function openCalendar(event: MouseEvent<HTMLDivElement>, calendar?: CalendarBridge) {
  if (!calendar || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if (!(event.target instanceof Element) || !event.target.closest('a[href="#/calendar"]')) return;
  event.preventDefault();
  void calendar.request({ action: 'open', input: {} }).catch(() => { location.hash = '/calendar'; });
}

function SidebarItems({ groups, preferences }: { groups: readonly AdminNavGroup[]; preferences: SidebarPreferences }) {
  const t = useT();
  const { collapsed } = useSidebar();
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
const filesRail = (pinned: boolean, toggle: () => void): typeof useSidebar => function useFilesRail() {
  return { ...useSidebar(), collapsed: !pinned, toggleRail: toggle };
};

export function AppSidebar({ groups, activeId, preferences, calendar, viewingFile, version }: {
  groups: readonly AdminNavGroup[]; activeId: string; preferences: SidebarPreferences; calendar?: CalendarBridge;
  viewingFile: boolean; version: string | null;
}) {
  const t = useT();
  const narrow = useNarrowWindow({ below: RAIL_BELOW });
  const scroll = useRef<HTMLDivElement>(null);
  const fixed = useMemo(() => sidebarGroups(groups).fixed, [groups]);
  const filesPage = viewingFile || filePageIds.has(activeId);
  const collapsed = filesPage ? !preferences.filesPinned : narrow || preferences.collapsed;
  const { filesPinned, setFilesPinned } = preferences;
  const togglePin = useCallback(() => setFilesPinned(!filesPinned), [filesPinned, setFilesPinned]);
  const useFilesRail = useMemo(() => filesRail(filesPinned, togglePin), [filesPinned, togglePin]);
  return (
    <Sidebar activeId={activeId} base="#" label={t('Main navigation')} id="difm-sidebar" railStorageKey="difm.sidebar.rail"
      railOverride={collapsed} onRailCollapsedChange={(value) => { if (!narrow && !filesPage) preferences.setCollapsed(value); }}>
      {filesPage ? <ToggleOnEmptyClick toggle={togglePin} /> : <RailToggleOnEmptyClick />}
      <SidebarBrand version={version} />
      <div ref={scroll} className="difm-sidebar-scroll" {...pageNavigation({
        collapsed, narrow, filesPage, normalCollapsed: preferences.collapsed, filesPinned: preferences.filesPinned,
      })} onClick={(event) => openCalendar(event, calendar)}>
        {fixed.map((group) => <FixedGroup key={group.label ?? 'top'} group={group} />)}
        <SortableSections groups={groups} preferences={preferences} root={scroll} />
      </div>
      <Sidebar.Footer className="difm-sidebar-footer">
        <SidebarItems groups={groups} preferences={preferences} />
        <Sidebar.RailToggle expandLabel={t('Expand sidebar')} collapseLabel={t('Collapse sidebar')} useSidebarHook={filesPage ? useFilesRail : undefined} />
      </Sidebar.Footer>
    </Sidebar>
  );
}

import { Sidebar, type NavSections } from '@jini-ai/admin/react';
import type { AdminNavGroup } from '@jini-ai/core/contracts/site/nav';
import { useT } from '@jini-ai/ui';
import { useLayoutEffect, useRef } from 'react';
import type { useInterfacePreferences } from '../hooks/use-interface-preferences.ts';
import { sidebarSectionByLabel } from '../nav/sidebar-preferences.ts';
import { customPanelId, viewsPanelId } from '../views/routes.ts';
import { DIFM_PANELS } from '../nav/panels.ts';

const builtInIds = new Set([...DIFM_PANELS.map(({ id }) => id), viewsPanelId, customPanelId]);
type SidebarPreferences = ReturnType<typeof useInterfacePreferences>['sidebar'];

function LocalizedGroup({ group, preferences }: { group: AdminNavGroup; preferences: SidebarPreferences }) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const label = group.label && t(group.label);
  const section = group.label && sidebarSectionByLabel.get(group.label);
  const open = !section || preferences.sections[section] !== false;
  const sections: NavSections = {
    isOpen: () => open,
    toggle: () => { if (section) preferences.setSection(section, !open); },
  };
  const items = group.items.map((item) => builtInIds.has(item.id) ? { ...item, label: t(item.label) } : item);
  useLayoutEffect(() => {
    // Jini derives IDs from ASCII letters in the heading, so different translations can share an ID.
    const panel = root.current?.querySelector('.cms-section-items');
    if (!panel) return;
    panel.id = 'difm-sidebar-section-' + (group.label ?? 'top').toLowerCase().replace(/[^a-z0-9]+/gu, '-');
    root.current?.querySelector('.cms-group-toggle')?.setAttribute('aria-controls', panel.id);
  }, [group.label, label, preferences.collapsed]);
  return <div ref={root}>
    <Sidebar.Nav groups={[{ label, items }]} collapsibleGroups={label && section ? [label] : []}
      soonLabel={t('Soon')} useNavSectionsHook={() => sections} />
  </div>;
}

export function AppSidebar({ groups, activeId, preferences }: {
  groups: readonly AdminNavGroup[]; activeId: string; preferences: SidebarPreferences;
}) {
  const t = useT();
  return (
    <Sidebar activeId={activeId} base="#" label={t('Main navigation')} id="difm-sidebar" railStorageKey="difm.sidebar.rail"
      railOverride={preferences.collapsed} onRailCollapsedChange={preferences.setCollapsed}>
      <div className="difm-sidebar-scroll">
        {groups.map((group) => <LocalizedGroup key={group.label ?? 'top'} group={group} preferences={preferences} />)}
      </div>
      <Sidebar.Footer>
        <Sidebar.RailToggle expandLabel={t('Expand sidebar')} collapseLabel={t('Collapse sidebar')} />
      </Sidebar.Footer>
    </Sidebar>
  );
}

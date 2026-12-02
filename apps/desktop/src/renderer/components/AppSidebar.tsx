import { Sidebar, useNavSections } from '@jini-ai/admin/react';
import type { AdminNavGroup } from '@jini-ai/core/contracts/site/nav';
import { useT } from '@jini-ai/ui';
import { customPanelId, viewsPanelId } from '../views/routes.ts';
import { DIFM_PANELS } from '../nav/panels.ts';

const builtInIds = new Set([...DIFM_PANELS.map(({ id }) => id), viewsPanelId, customPanelId]);
const sectionKeys = new Set(['Custom', 'Pinned views', ...DIFM_PANELS.flatMap(({ nav }) => nav?.group ? [nav.group] : [])]);

const useLocalizedSections: typeof useNavSections = (ports, options) => {
  const t = useT();
  const sections = useNavSections(ports, options);
  const keys = new Map([...sectionKeys].map((key) => [t(key), key === 'Files' ? 'Library' : key]));
  return {
    isOpen: ({ groupLabel }) => sections.isOpen({ groupLabel: keys.get(groupLabel) ?? groupLabel }),
    toggle: ({ groupLabel }) => sections.toggle({ groupLabel: keys.get(groupLabel) ?? groupLabel }),
  };
};

export function AppSidebar({ groups, activeId }: { groups: readonly AdminNavGroup[]; activeId: string }) {
  const t = useT();
  const localized = groups.map(({ label, items }) => ({
    label: label && t(label),
    items: items.map((item) => builtInIds.has(item.id) ? { ...item, label: t(item.label) } : item),
  }));
  const collapsibleGroups = localized.flatMap(({ label }) => label ? [label] : []);
  return (
    <Sidebar activeId={activeId} base="#" label={t('Main navigation')} id="difm-sidebar" railStorageKey="difm.sidebar.rail">
      <div className="difm-sidebar-scroll">
        <Sidebar.Nav groups={localized} collapsibleGroups={collapsibleGroups} soonLabel={t('Soon')}
          useNavSectionsHook={useLocalizedSections} />
      </div>
      <Sidebar.Footer>
        <Sidebar.RailToggle expandLabel={t('Expand sidebar')} collapseLabel={t('Collapse sidebar')} />
      </Sidebar.Footer>
    </Sidebar>
  );
}

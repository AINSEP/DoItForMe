import { Sidebar } from '@jini-ai/admin/react';
import type { AdminNavGroup } from '@jini-ai/core/contracts/site/nav';

export function AppSidebar({ groups, activeId }: { groups: readonly AdminNavGroup[]; activeId: string }) {
  const [top, ...sections] = groups;
  const collapsibleGroups = sections.flatMap(({ label }) => label ? [label] : []);
  return (
    <Sidebar activeId={activeId} base="#" label="Do It For Me" id="difm-sidebar" railStorageKey="difm.sidebar.rail">
      {top && <Sidebar.Nav groups={[top]} />}
      <Sidebar.RailToggle />
      <Sidebar.Nav groups={sections} collapsibleGroups={collapsibleGroups} />
    </Sidebar>
  );
}

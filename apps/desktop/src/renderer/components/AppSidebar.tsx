import { Sidebar } from '@jini-ai/admin/react';
import type { AdminNavGroup } from '@jini-ai/core/contracts/site/nav';

/** Hash base: `Sidebar` turns route path `/skills` into href `#/skills`. */
const HASH_BASE = '#';

export interface AppSidebarProps {
  readonly groups: readonly AdminNavGroup[];
  readonly activeId: string;
  readonly version: string | null;
}

/** Jini's admin Sidebar with DIFM's brand row and footer. Rows come only from `groups`. */
export function AppSidebar({ groups, activeId, version }: AppSidebarProps) {
  return (
    <Sidebar activeId={activeId} base={HASH_BASE} label="DoItForMe" id="difm-sidebar" railStorageKey="difm.sidebar.rail">
      <div className="difm-brand">
        <span className="difm-brand-mark" aria-hidden="true">D</span>
        <span className="difm-brand-name">DoItForMe</span>
      </div>
      <Sidebar.Nav groups={groups} />
      <Sidebar.Footer>
        <div className="difm-version">{version ? `v${version}` : ' '}</div>
        <Sidebar.RailToggle />
      </Sidebar.Footer>
    </Sidebar>
  );
}

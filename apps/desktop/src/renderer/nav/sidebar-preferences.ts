import { DEFAULT_NAV_SECTIONS_STORAGE_KEY } from '@jini-ai/admin/react';
import type { DisplaySettings } from '../../contracts/app-data.ts';
import { sidebarSectionLabels, type SidebarSection } from '../../contracts/sidebar.ts';

const entries = Object.entries(sidebarSectionLabels) as [SidebarSection, string][];

function legacySections() {
  try {
    const stored = JSON.parse(localStorage.getItem(DEFAULT_NAV_SECTIONS_STORAGE_KEY) ?? '{}') as Record<string, unknown> | null;
    return Object.fromEntries(entries.flatMap(([id, label]) => {
      const value = stored?.[label === 'Files' ? 'Library' : label];
      return typeof value === 'boolean' ? [[id, value]] : [];
    })) as NonNullable<DisplaySettings['sidebarSections']>;
  } catch { return {}; }
}

export function readLegacySidebar() {
  return { sidebarCollapsed: localStorage.getItem('difm.sidebar.rail') === '1', sidebarSections: legacySections() };
}

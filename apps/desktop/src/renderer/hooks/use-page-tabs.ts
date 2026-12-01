import { useEffect, useState } from 'react';
import { findPanel, type NavModel } from '../nav/nav-model.ts';
import type { PageContent } from '../nav/panels.ts';

export function usePageTabs({ model, activeId }: { model: NavModel<PageContent>; activeId: string }) {
  const [opened, setOpened] = useState([model.defaultPanelId]);
  useEffect(() => {
    setOpened((ids) => ids.includes(activeId) ? ids : [...ids, activeId]);
  }, [activeId]);

  function closeTab({ id }: { id: string }) {
    if (id === model.defaultPanelId) return;
    const remaining = opened.filter((tab) => tab !== id);
    if (id === activeId) {
      const next = remaining[Math.max(0, opened.indexOf(id) - 1)] ?? model.defaultPanelId;
      location.hash = `/${next}`;
    }
    setOpened(remaining);
  }

  return { tabs: opened.map((id) => findPanel({ model, id })), closeTab };
}

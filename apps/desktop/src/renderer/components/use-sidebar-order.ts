import { useEffect, useRef, useState } from 'react';
import type { AdminNavGroup } from '@jini-ai/core/contracts/site/nav';
import { defaultSidebarOrder, type SidebarOrder, type SidebarRequest } from '../../contracts/sidebar.ts';
import type { useInterfacePreferences } from '../hooks/use-interface-preferences.ts';
import { moveSidebar } from '../nav/sidebar-layout.ts';

type SidebarPreferences = ReturnType<typeof useInterfacePreferences>['sidebar'];

/**
 * The sidebar order with pending changes applied right away, so a dropped row lands without waiting
 * for the save. Saves run one after another; a failed save falls back to the stored order.
 */
export function useSidebarOrder({ groups, preferences }: { groups: readonly AdminNavGroup[]; preferences: SidebarPreferences }) {
  const [pending, setPending] = useState<SidebarOrder>();
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { setPending(undefined); }, [preferences.order]);
  const order = pending ?? preferences.order;
  const change = (request: SidebarRequest): Promise<boolean> => {
    const save = preferences.changeOrder;
    if (!save) return Promise.resolve(false);
    try {
      setPending(request.action === 'move' ? moveSidebar(groups, order, request.move) : defaultSidebarOrder);
    } catch {
      return Promise.resolve(false);
    }
    const run = queue.current.then(() => save(request)).then((saved) => {
      if (!saved) setPending(undefined);
      return saved;
    });
    queue.current = run;
    return run;
  };
  return { order, change };
}

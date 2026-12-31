import { openRoute, readRoute, subscribeRoute } from '@difm/contracts/route-location';
import { useSyncExternalStore } from 'react';

function tabFromHash({ fallback, ids }: { fallback: string; ids: readonly string[] }) {
  const id = new URLSearchParams(readRoute().split('?')[1]).get('tab');
  return id && ids.includes(id) ? id : fallback;
}

export function usePageTab({ route, ids, fallback }: { route: string; ids: readonly string[]; fallback: string }) {
  const tab = useSyncExternalStore(subscribeRoute, () => tabFromHash({ fallback, ids }));
  const onTabChange = (id: string) => { openRoute(`/${route}?tab=${encodeURIComponent(id)}`); };
  return { tab, onTabChange };
}

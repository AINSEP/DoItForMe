import { useSyncExternalStore } from 'react';

function subscribeToHash(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

function tabFromHash({ fallback, ids }: { fallback: string; ids: readonly string[] }) {
  const id = new URLSearchParams(location.hash.split('?')[1]).get('tab');
  return id && ids.includes(id) ? id : fallback;
}

export function usePageTab({ route, ids, fallback }: { route: string; ids: readonly string[]; fallback: string }) {
  const tab = useSyncExternalStore(subscribeToHash, () => tabFromHash({ fallback, ids }));
  const onTabChange = (id: string) => { location.hash = `/${route}?tab=${encodeURIComponent(id)}`; };
  return { tab, onTabChange };
}

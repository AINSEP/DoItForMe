import { useEffect, useState } from 'react';

function tabFromHash({ fallback, ids }: { fallback: string; ids: readonly string[] }) {
  const id = new URLSearchParams(location.hash.split('?')[1]).get('tab');
  return id && ids.includes(id) ? id : fallback;
}

export function usePageTab({ route, ids, fallback }: { route: string; ids: readonly string[]; fallback: string }) {
  const [tab, setTab] = useState(() => tabFromHash({ fallback, ids }));
  useEffect(() => {
    const syncTab = () => setTab(tabFromHash({ fallback, ids }));
    window.addEventListener('hashchange', syncTab);
    return () => window.removeEventListener('hashchange', syncTab);
  }, [fallback, ids]);
  const onTabChange = (id: string) => { location.hash = `/${route}?tab=${encodeURIComponent(id)}`; };
  return { tab, onTabChange };
}

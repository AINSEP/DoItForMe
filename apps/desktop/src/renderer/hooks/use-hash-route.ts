import { useEffect, useState } from 'react';
import { panelIdFromHash, type NavModel } from '../nav/nav-model.ts';

/**
 * The active panel id from `location.hash` (`#/skills`). Hash routing works over `file://`, so the
 * packaged app and the dev server behave the same. `win` is injectable for tests.
 */
export function useHashRoute<T>({ model }: { model: NavModel<T> }, { win = window }: { win?: Window } = {}): string {
  const [activeId, setActiveId] = useState(() => panelIdFromHash({ model, hash: win.location.hash }));
  useEffect(() => {
    const onChange = (): void => setActiveId(panelIdFromHash({ model, hash: win.location.hash }));
    win.addEventListener('hashchange', onChange);
    onChange();
    return () => win.removeEventListener('hashchange', onChange);
  }, [model, win]);
  return activeId;
}

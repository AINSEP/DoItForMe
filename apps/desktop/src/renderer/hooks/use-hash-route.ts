import { currentRouteHash, subscribeRouteAddress } from '../shared/route-address.ts';
import { useEffect, useState } from 'react';
import { panelIdFromHash, type NavModel } from '@difm/contracts';

/**
 * The active panel id from `location.hash` (`#/skills`). Hash routing works over `file://`, so the
 * packaged app and the dev server behave the same. `win` is injectable for tests.
 */
export function useHashRoute<T>({ model, acceptUnlisted, aliases }: { model: NavModel<T>; acceptUnlisted?: (id: string) => boolean; aliases?: ReadonlyMap<string, string> }, { win = window }: { win?: Window } = {}): string {
  const read = () => readRoute(model, currentRouteHash(win.location.hash), acceptUnlisted, aliases);
  const [activeId, setActiveId] = useState(read);
  useEffect(() => {
    const onChange = (): void => setActiveId(readRoute(model, currentRouteHash(win.location.hash), acceptUnlisted, aliases));
    const stop = subscribeRouteAddress(onChange, win);
    onChange();
    return stop;
  }, [model, win, acceptUnlisted, aliases]);
  return activeId;
}

function readRoute<T>(model: NavModel<T>, hash: string, acceptUnlisted?: (id: string) => boolean, aliases?: ReadonlyMap<string, string>) {
  const route = hash.replace(/^#\/?/u, '').split('?')[0] ?? '';
  return acceptUnlisted?.(route) ? route : panelIdFromHash({ model, hash, aliases });
}

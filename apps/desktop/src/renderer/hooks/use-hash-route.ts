import { currentRouteHash, subscribeRouteAddress } from '../shared/route-address.ts';
import { readRoute } from '@difm/contracts/route-location';
import { useEffect, useState } from 'react';
import { panelIdFromHash, type NavModel } from '@difm/contracts';

/**
 * The active panel id from the address (`/skills`). `win` is injectable for tests.
 */
export function useHashRoute<T>({ model, acceptUnlisted, aliases }: { model: NavModel<T>; acceptUnlisted?: (id: string) => boolean; aliases?: ReadonlyMap<string, string> }, { win = window }: { win?: Window } = {}): string {
  const read = () => readPanel(model, currentRouteHash(readRoute(win)), acceptUnlisted, aliases);
  const [activeId, setActiveId] = useState(read);
  useEffect(() => {
    const onChange = (): void => setActiveId(readPanel(model, currentRouteHash(readRoute(win)), acceptUnlisted, aliases));
    const stop = subscribeRouteAddress(onChange, win);
    onChange();
    return stop;
  }, [model, win, acceptUnlisted, aliases]);
  return activeId;
}

function readPanel<T>(model: NavModel<T>, hash: string, acceptUnlisted?: (id: string) => boolean, aliases?: ReadonlyMap<string, string>) {
  const route = hash.replace(/^#?\/?/u, '').split('?')[0] ?? '';
  return acceptUnlisted?.(route) ? route : panelIdFromHash({ model, hash, aliases });
}

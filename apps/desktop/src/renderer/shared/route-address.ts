import { useEffect } from 'react';
import { hasRouteAddress, type RouteTranslation } from '@difm/contracts';
import type { CommandBridge } from '../../contracts/commands.ts';

let resolved: { raw: string; route: RouteTranslation } | undefined;
const routeChanged = 'difm:route-address-changed';

export function currentRouteHash(raw = location.hash) {
  return resolved?.raw === raw ? resolved.route.internal : raw;
}

export function currentRouteRecords(raw = location.hash) {
  return resolved?.raw === raw ? resolved.route.records : [];
}

export function subscribeRouteAddress(listener: () => void, win: Window = window) {
  win.addEventListener(routeChanged, listener);
  win.addEventListener('hashchange', listener);
  return () => {
    win.removeEventListener(routeChanged, listener);
    win.removeEventListener('hashchange', listener);
  };
}

function publishRoute(raw: string, route: RouteTranslation) {
  if (raw !== route.canonical) history.replaceState(history.state, '', route.canonical);
  const changed = resolved?.raw !== route.canonical || resolved.route.internal !== route.internal ||
    JSON.stringify(resolved.route.records) !== JSON.stringify(route.records);
  resolved = { raw: route.canonical, route };
  if (changed) window.dispatchEvent(new Event(routeChanged));
}

function routeFailure(error: unknown) {
  console.warn('Could not resolve the record address.', error instanceof Error ? error.name : typeof error);
}

export function useRouteAddress(resolve: CommandBridge['resolveRouteAddress']) {
  useEffect(() => {
    if (!resolve) return;
    let generation = 0;
    let pending: string | undefined;
    const refresh = () => {
      const raw = location.hash;
      if (pending === raw || !hasRouteAddress(raw)) return;
      pending = raw;
      const request = ++generation;
      void resolve(raw).then((route) => {
        if (request === generation && raw === location.hash) publishRoute(raw, route);
      }).catch(routeFailure).finally(() => { if (request === generation) pending = undefined; });
    };
    window.addEventListener('hashchange', refresh);
    // Open record titles can change from another window or a background command.
    const timer = window.setInterval(refresh, 1500);
    refresh();
    return () => {
      generation++;
      window.removeEventListener('hashchange', refresh);
      window.clearInterval(timer);
    };
  }, [resolve]);
}

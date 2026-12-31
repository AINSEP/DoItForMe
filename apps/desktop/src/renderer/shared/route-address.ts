import { openRoute, readRoute, subscribeRoute } from '@difm/contracts/route-location';
import { useEffect } from 'react';
import { hasRouteAddress, type RouteTranslation } from '@difm/contracts';
import type { CommandBridge } from '../../contracts/commands.ts';

let resolved: { raw: string; route: RouteTranslation } | undefined;
const routeChanged = 'difm:route-address-changed';

export function currentRouteHash(raw = readRoute()) {
  return resolved?.raw === raw ? resolved.route.internal : raw;
}

export function currentRouteRecords(raw = readRoute()) {
  return resolved?.raw === raw ? resolved.route.records : [];
}

export function subscribeRouteAddress(listener: () => void, win: Window = window) {
  win.addEventListener(routeChanged, listener);
  const stop = subscribeRoute(listener, win);
  return () => {
    win.removeEventListener(routeChanged, listener);
    stop();
  };
}

function publishRoute(raw: string, route: RouteTranslation) {
  const changed = resolved?.raw !== route.canonical || resolved.route.internal !== route.internal ||
    JSON.stringify(resolved.route.records) !== JSON.stringify(route.records);
  resolved = { raw: route.canonical, route };
  // After `resolved`: route listeners run inside this call and read it.
  if (raw !== route.canonical) openRoute(route.canonical, { replace: true });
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
      const raw = readRoute();
      if (pending === raw || !hasRouteAddress(raw)) return;
      pending = raw;
      const request = ++generation;
      void resolve(raw).then((route) => {
        if (request === generation && raw === readRoute()) publishRoute(raw, route);
      }).catch(routeFailure).finally(() => { if (request === generation) pending = undefined; });
    };
    const stop = subscribeRoute(refresh);
    // Open record titles can change from another window or a background command.
    const timer = window.setInterval(refresh, 1500);
    refresh();
    return () => {
      generation++;
      stop();
      window.clearInterval(timer);
    };
  }, [resolve]);
}

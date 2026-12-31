import { openRoute, readRoute, subscribeRoute } from '@difm/contracts/route-location';
import type { PageHistoryDirection } from '../contracts/commands.ts';

type AppNavigation = EventTarget & {
  currentEntry: NavigationHistoryEntry | null;
  entries: () => NavigationHistoryEntry[];
  traverseTo: (key: string) => { committed: Promise<unknown>; finished: Promise<unknown> };
};

function appNavigation() {
  const navigation = (window as { navigation?: AppNavigation }).navigation;
  return navigation?.currentEntry ? navigation : undefined;
}

function appEntry(navigation: AppNavigation, direction: PageHistoryDirection) {
  const current = navigation.currentEntry;
  if (!current?.url) return undefined;
  const entry = navigation.entries()[current.index + (direction === 'back' ? -1 : 1)];
  // Never step out of the app document, even if other pages share the browser tab.
  return entry?.sameDocument ? entry : undefined;
}

/** Older browsers and opaque origins track the app's history entries with an index on each entry. */
function trackHashHistory() {
  const marker = crypto.randomUUID();
  let index = 0;
  let last = 0;
  let hash = readRoute();
  const mark = () => history.replaceState({ ...history.state, difmPageHistory: { marker, index } }, '');
  const refresh = () => {
    const state = history.state?.difmPageHistory;
    if (state?.marker === marker) index = state.index;
    else if (hash !== readRoute()) { last = ++index; mark(); }
    hash = readRoute();
  };
  mark();
  subscribeRoute(refresh);
  return (direction: PageHistoryDirection) => direction === 'back' ? index > 0 : index < last;
}

let fallback: ReturnType<typeof trackHashHistory> | undefined;

function canStep(direction: PageHistoryDirection) {
  const navigation = appNavigation();
  return navigation ? Boolean(appEntry(navigation, direction)) : fallback?.(direction) ?? false;
}

export function readPageHistory() {
  return { canGoBack: canStep('back'), canGoForward: canStep('forward') };
}

export function subscribePageHistory(listener: () => void) {
  const navigation = appNavigation();
  if (!navigation) fallback ??= trackHashHistory();
  navigation?.addEventListener('currententrychange', listener);
  const stop = subscribeRoute(listener);
  return () => {
    navigation?.removeEventListener('currententrychange', listener);
    stop();
  };
}

export function stepPageHistory(direction: PageHistoryDirection) {
  const navigation = appNavigation();
  if (navigation) {
    const entry = appEntry(navigation, direction);
    if (!entry) return false;
    const result = navigation.traverseTo(entry.key);
    void result.committed.catch(() => {});
    void result.finished.catch(() => {});
    return true;
  }
  if (!canStep(direction)) return false;
  history.go(direction === 'back' ? -1 : 1);
  return true;
}

/** Keep redirects and page corrections in the current slot, including in the fallback. */
export function replacePageHash(route: string) {
  openRoute(route, { replace: true });
}

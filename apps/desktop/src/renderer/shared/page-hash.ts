import { useSyncExternalStore } from 'react';

import { currentRouteHash, subscribeRouteAddress } from './route-address.ts';

export function usePageHash() {
  return useSyncExternalStore(subscribeRouteAddress, currentRouteHash);
}

export function useNotificationParameter({ key }: { key: 'task' | 'run' | 'phoneRun' | 'notification' | 'item' }) {
  const hash = usePageHash();
  return new URLSearchParams(hash.split('?')[1]).get(key) ?? undefined;
}

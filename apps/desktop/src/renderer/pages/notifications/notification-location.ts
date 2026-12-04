import { useSyncExternalStore } from 'react';
export { notificationHash } from '../../../contracts/notifications.ts';

function subscribe(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

function readHash() {
  return window.location.hash;
}

export function useNotificationParameter({ key }: { key: 'task' | 'run' | 'phoneRun' | 'notification' }) {
  const hash = useSyncExternalStore(subscribe, readHash);
  return new URLSearchParams(hash.split('?')[1]).get(key) ?? undefined;
}

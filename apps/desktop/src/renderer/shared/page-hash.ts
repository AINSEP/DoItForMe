import { useSyncExternalStore } from 'react';

function subscribeHash(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

export function usePageHash() {
  return useSyncExternalStore(subscribeHash, () => location.hash);
}

export function useNotificationParameter({ key }: { key: 'task' | 'run' | 'phoneRun' | 'notification' }) {
  const hash = usePageHash();
  return new URLSearchParams(hash.split('?')[1]).get(key) ?? undefined;
}

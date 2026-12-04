import { useSyncExternalStore } from 'react';
import type { NotificationTarget } from '../../../contracts/notifications.ts';

function subscribe(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

function readHash() {
  return window.location.hash;
}

export function useNotificationParameter({ key }: { key: 'task' | 'run' | 'phoneRun' }) {
  const hash = useSyncExternalStore(subscribe, readHash);
  return new URLSearchParams(hash.split('?')[1]).get(key) ?? undefined;
}

export function notificationHash({ target }: { target: Exclude<NotificationTarget, { kind: 'inbox' }> }) {
  if (target.kind === 'task') return `#/tasks?task=${encodeURIComponent(target.id)}`;
  return `#/schedules?run=${target.cursor}`;
}

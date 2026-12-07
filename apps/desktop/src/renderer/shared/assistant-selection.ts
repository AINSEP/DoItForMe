import { useSyncExternalStore } from 'react';
import type { AssistantObject } from '@difm/contracts';

let active: { hash: string; object: AssistantObject } | undefined;
const listeners = new Set<() => void>();
const emit = () => { for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener('hashchange', listener);
  return () => { listeners.delete(listener); window.removeEventListener('hashchange', listener); };
};
export const readAssistantObject = (hash = location.hash) => active?.hash === hash ? active.object : undefined;

export function selectAssistantObject(object: AssistantObject) {
  object = { ...object, title: object.title.trim().slice(0, 160) || object.kind };
  if (active?.hash === location.hash && JSON.stringify(active.object) === JSON.stringify(object)) return;
  active = { hash: location.hash, object };
  emit();
}

export function focusAssistantDocument({ id, node, title }: { id: string; node?: string; title: string }) {
  const previous = readAssistantObject();
  if (previous?.kind !== 'doc' || previous.id !== id || previous.node !== node) {
    selectAssistantObject({ kind: 'doc', id, node, title });
  }
}

export function clearAssistantObject(id: string, kind: AssistantObject['kind'], node?: string) {
  const current = readAssistantObject();
  if (current?.id !== id || current.kind !== kind || ('node' in current ? current.node : undefined) !== node) return;
  active = undefined;
  emit();
}

export function useAssistantObject() { return useSyncExternalStore(subscribe, readAssistantObject); }

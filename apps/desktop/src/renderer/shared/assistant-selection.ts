import { useSyncExternalStore } from 'react';
import { assistantContext, type AssistantObject } from '@difm/contracts';

const selectionKey = 'difm.assistant-selection';
type Selection = { hash: string; object: AssistantObject };
let active: Selection | null | undefined;

function inSession<T>(work: () => T) {
  try { return work(); }
  catch (error) {
    // Storage can be unavailable, or its previous data can be malformed. Live selection still works.
    if (error instanceof SyntaxError || (error instanceof DOMException
      && ['SecurityError', 'QuotaExceededError'].includes(error.name))) return;
    throw error;
  }
}

function savedSelection(): Selection | null {
  const candidate = inSession((): { hash?: unknown; object?: unknown } | null =>
    JSON.parse(sessionStorage.getItem(selectionKey) ?? 'null'));
  if (typeof candidate?.hash !== 'string') return null;
  const parsed = assistantContext.shape.object.safeParse(candidate.object);
  return parsed.success && parsed.data ? { hash: candidate.hash, object: parsed.data } : null;
}

function persistSelection(selection: Selection) {
  const { object } = selection;
  // Keep selection identity on reload, not the previous renderer's selected document text.
  const restorable = object.kind === 'doc' ? { ...object, text: undefined } : object;
  inSession(() => sessionStorage.setItem(selectionKey, JSON.stringify({ hash: selection.hash, object: restorable })));
}
const listeners = new Set<() => void>();
const emit = () => { for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener('hashchange', listener);
  return () => { listeners.delete(listener); window.removeEventListener('hashchange', listener); };
};
export function readAssistantObject(hash = location.hash) {
  if (active === undefined) active = savedSelection();
  return active?.hash === hash ? active.object : undefined;
}

export function selectAssistantObject(object: AssistantObject) {
  object = { ...object, title: object.title.trim().slice(0, 160) || object.kind };
  if (active?.hash === location.hash && JSON.stringify(active.object) === JSON.stringify(object)) return;
  active = { hash: location.hash, object };
  persistSelection(active);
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
  active = null;
  inSession(() => sessionStorage.removeItem(selectionKey));
  emit();
}

export function useAssistantObject() { return useSyncExternalStore(subscribe, readAssistantObject); }

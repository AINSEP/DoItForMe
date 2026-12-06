import { useSyncExternalStore } from 'react';
import type { AssistantContext, AssistantObject } from '../contracts/assistant-context.ts';
import { readViewerContext } from '../features/files/renderer/index.ts';
import { capturePageContext } from '../features/first-call/renderer/index.ts';
import { currentOfficeId } from './pages/office/routes.ts';
import { currentViewId } from './views/routes.ts';
import { readPageHistory } from './page-history.ts';

let active: { hash: string; object: AssistantObject } | undefined;
const listeners = new Set<() => void>();
const emit = () => { for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener('hashchange', listener);
  return () => { listeners.delete(listener); window.removeEventListener('hashchange', listener); };
};
const snapshot = (hash = location.hash) => active?.hash === hash ? active.object : undefined;

export function selectAssistantObject(object: AssistantObject) {
  object = { ...object, title: object.title.trim().slice(0, 160) || object.kind };
  if (active?.hash === location.hash && JSON.stringify(active.object) === JSON.stringify(object)) return;
  active = { hash: location.hash, object };
  emit();
}

export function focusAssistantDocument({ id, node, title }: { id: string; node?: string; title: string }) {
  const previous = snapshot();
  if (previous?.kind !== 'doc' || previous.id !== id || previous.node !== node) {
    selectAssistantObject({ kind: 'doc', id, node, title });
  }
}

export function clearAssistantObject(id: string, kind: AssistantObject['kind'], node?: string) {
  const current = snapshot();
  if (current?.id !== id || current.kind !== kind || ('node' in current ? current.node : undefined) !== node) return;
  active = undefined;
  emit();
}

export function useAssistantObject() { return useSyncExternalStore(subscribe, snapshot); }

export function assistantContextAt(hash: string): AssistantContext {
  const page = hash.replace(/^#\/?/u, '').split('?')[0] ?? '';
  return { page, object: snapshot(hash) };
}

export function currentAssistantContext() {
  const context = assistantContextAt(location.hash);
  const pageContext = { ...capturePageContext(context, readViewerContext(location.hash)), pageHistory: readPageHistory(),
    assistantDockOpen: Boolean(document.querySelector('.difm-chat[data-view="dock"]:not([hidden])')) };
  const workspace = pageContext.workspace && { ...pageContext.workspace, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
  return { activeViewId: currentViewId(), activeOfficeId: currentOfficeId() ?? workspace?.viewer?.active?.officeId,
    assistantContext: context, workspace, pageContext };
}

import { useSyncExternalStore } from 'react';
import { examplePageId, type ExamplePage } from './examples-content.ts';

/**
 * Which pages the user turned "Show examples" on for. Kept per page in this window's storage.
 * The AI command and app settings plug in through setExamplesShown / loadExamplesShown.
 */
const storageKey = 'difm:examples-shown';
const listeners = new Set<() => void>();
let shown: Readonly<Partial<Record<ExamplePage, boolean>>> = read();

function read(): Partial<Record<ExamplePage, boolean>> {
  try {
    const value = JSON.parse(globalThis.localStorage?.getItem(storageKey) ?? '{}') as unknown;
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Partial<Record<ExamplePage, boolean>> : {};
  } catch { return {}; }
}

function emit() { for (const listener of listeners) listener(); }

export function subscribeExamples(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const readExamplesShown = () => shown;

export function setExamplesShown(page: string, value: boolean) {
  const id = examplePageId(page);
  if (!id || Boolean(shown[id]) === value) return;
  shown = { ...shown, [id]: value };
  try { globalThis.localStorage?.setItem(storageKey, JSON.stringify(shown)); } catch { /* private mode: keep it for this session */ }
  emit();
}

/** Settings loaded from disk win over this window's copy. */
export function loadExamplesShown(value: Partial<Record<string, boolean>>) {
  shown = Object.fromEntries(Object.entries(value).flatMap(([page, on]) => {
    const id = examplePageId(page);
    return id && typeof on === 'boolean' ? [[id, on]] : [];
  }));
  emit();
}

export function useExamplesShown(page: string | undefined) {
  const map = useSyncExternalStore(subscribeExamples, readExamplesShown);
  const id = examplePageId(page);
  return id ? Boolean(map[id]) : false;
}

/**
 * Only one examples block shows per page, even when a page renders several empty states
 * (a list and a detail pane) or the "Show examples" block and an empty list at the same time.
 * The block under the page heading wins; otherwise the first empty state to mount does.
 */
type Owner = { owner: symbol; rank: number };
const owners: Owner[] = [];

export function claimExamples(owner: symbol, rank: 'heading' | 'empty') {
  if (!owners.some((entry) => entry.owner === owner)) owners.push({ owner, rank: rank === 'heading' ? 0 : 1 });
  emit();
  return () => {
    const index = owners.findIndex((entry) => entry.owner === owner);
    if (index >= 0) owners.splice(index, 1);
    emit();
  };
}

export function examplesOwner() {
  return owners.reduce<Owner | undefined>((best, entry) => !best || entry.rank < best.rank ? entry : best, undefined)?.owner;
}

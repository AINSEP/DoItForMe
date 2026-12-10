import { useSyncExternalStore } from 'react';
import { examplePageId, type ExamplePage } from '../../contracts/page-examples.ts';

/**
 * Which pages the user turned "Show examples" on for, kept in memory for this window.
 * Saving it in app settings, and the AI command for it, plug in through setExamplesShown / loadExamplesShown.
 */
const listeners = new Set<() => void>();
let shown: Readonly<Partial<Record<ExamplePage, boolean>>> = {};
// Saved per page in app settings (examplesShown), the same setting the AI's examples.show changes.
let save: ((page: ExamplePage, value: boolean) => void) | undefined;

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
  save?.(id, value);
  emit();
}

/** Connects the saved setting; returns the disconnect for an effect cleanup. */
export function connectExamplesShown(saver: (page: ExamplePage, value: boolean) => void) {
  save = saver;
  return () => { if (save === saver) save = undefined; };
}

// Loaded at start and after every change from any window or the AI.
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

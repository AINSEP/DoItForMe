import { useSyncExternalStore } from 'react';

/** A rename in progress. A list that unmounts its rows holds this above them, one for each file. */
export type RenameDraft = { name?: string; invalid?: boolean; pending?: boolean; error?: string };
export type RenameHold = { draft: RenameDraft; change: (next: RenameDraft) => void; drop: () => void };

// Kept here, not in a component: rows are virtual, and opening another item unmounts the page.
const held = new Map<string, RenameDraft>();
const listeners = new Set<() => void>();
let version = 0;

function publish() {
  version++;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const holdFor = (key: string): RenameHold => ({
  draft: held.get(key) ?? {},
  change: (next) => { held.set(key, { ...held.get(key), ...next }); publish(); },
  drop: () => { held.delete(key); publish(); },
});

/** The kept rename for any item, by its key. The caller renders again when one changes. */
export function useHeldRenames() {
  useSyncExternalStore(subscribe, () => version, () => version);
  return holdFor;
}

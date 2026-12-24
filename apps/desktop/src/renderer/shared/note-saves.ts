import type { NotesUi } from '@jini-ai/office/notes/react';
import type { DifmBridge } from '../../contracts/bridge.ts';

type Guard = Parameters<NonNullable<NotesUi['guardClose']>>[0];
export type LostDraft = { key: number; title: string; body?: string };

const guards = new Set<Guard>();
const leaving = new Set<Promise<void>>();
const bodies = new WeakMap<Promise<void>, string>();
const refused = new WeakMap<Guard, string>();
const listeners = new Set<() => void>();
let lost: readonly LostDraft[] = [];
let sequence = 0;

const version = (guard: Guard) => JSON.stringify(guard.version());

/** A draft whose save just failed does not hold the window twice, unless it was changed since. */
const unsaved = () => [...guards].filter((guard) => guard.unsaved() && refused.get(guard) !== version(guard));

async function save(guard: Guard) {
  const sent = version(guard);
  try { await guard.save(); }
  catch (error) { refused.set(guard, sent); throw error; }
}

/**
 * A page cannot tell a close from a reload here, so the desktop app is told the outcome and finishes whichever it
 * asked for. A browser tab has no such host.
 */
function finishUnload(saved: boolean) {
  const host = (window as Window & { difm?: DifmBridge }).difm?.unload;
  if (host) host.settled({ saved });
  else if (saved) window.close();
}

let holding = false;
/** Lost drafts whose notice has already held the window once. */
const shown = new WeakSet<LostDraft>();
const unshown = () => lost.some((draft) => !shown.has(draft));

/**
 * Closing or reloading waits for the note to be saved. A failed save keeps the page with the draft in it, and a
 * draft already listed as lost keeps it once, so its notice is seen.
 */
function holdWindow(event: BeforeUnloadEvent) {
  const waiting = holding ? [] : [...leaving, ...unsaved().map(save)];
  if (!holding && !waiting.length && !unshown()) return;
  event.preventDefault();
  event.returnValue = '';
  // One outcome per wait: a second report would reload a window that is already closing.
  if (holding) return;
  holding = true;
  void Promise.allSettled(waiting).then((results) => {
    holding = false;
    const saved = results.every(({ status }) => status === 'fulfilled') && !unshown();
    for (const draft of lost) shown.add(draft);
    finishUnload(saved);
  });
}

export function guardClose(guard: Guard) {
  guards.add(guard);
  window.addEventListener('beforeunload', holdWindow);
  return () => { guards.delete(guard); };
}

function publish(next: readonly LostDraft[]) {
  lost = next;
  for (const listener of listeners) listener();
}

/** Every save started by leaving a note. A failure is kept on screen, wherever the person went. */
export function onLeaveSave(saving: Promise<void>, { title }: { id: string; title: string }) {
  leaving.add(saving);
  window.addEventListener('beforeunload', holdWindow);
  void saving.then(() => { leaving.delete(saving); }, () => {
    leaving.delete(saving);
    publish([...lost, { key: ++sequence, title, body: bodies.get(saving) }]);
  });
}

/** For an editor outside the Notes page, whose draft Jini does not keep. */
export function keepLeftBody(saving: Promise<void>, body: string) { bodies.set(saving, body); }

export const readLostDrafts = () => lost;
export const dropLostDraft = (key: number) => publish(lost.filter((draft) => draft.key !== key));
export function subscribeLostDrafts(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

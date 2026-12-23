import type { NotesUi } from '@jini-ai/office/notes/react';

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

/** Closing waits for the note to be saved. A failed save keeps the window open with the draft in it. */
function holdWindow(event: BeforeUnloadEvent) {
  const waiting = [...leaving, ...unsaved().map(save)];
  if (!waiting.length) return;
  event.preventDefault();
  event.returnValue = '';
  void Promise.allSettled(waiting).then((results) => {
    if (results.every(({ status }) => status === 'fulfilled')) window.close();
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

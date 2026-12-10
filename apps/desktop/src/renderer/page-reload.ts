/** Remount the current page view (not the whole app window) so it fetches its data again. */
let generation = 0;
const listeners = new Set<() => void>();

export const readPageReload = () => generation;

export function subscribePageReload(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function reloadPage() {
  generation += 1;
  for (const listener of listeners) listener();
}

import type { View } from '@difm/contracts/calendar';

export type ShownView = { view: View; date: string };
export type ViewHistory = { current?: ShownView; past: readonly ShownView[] };

export const noViewHistory: ViewHistory = { past: [] };
const limit = 50;

/** Only a change of view is a step to go back to. Moving through dates just updates what that step will return to. */
export function recordView(history: ViewHistory, shown: ShownView): ViewHistory {
  const { current, past } = history;
  if (current?.view === shown.view && current.date === shown.date) return history;
  if (!current || current.view === shown.view) return { current: shown, past };
  return { current: shown, past: [...past, current].slice(-limit) };
}

/** Steps to the view before this one, so that showing it again is not counted as a new step. */
export function stepBack(history: ViewHistory): ViewHistory {
  const current = history.past.at(-1);
  return current ? { current, past: history.past.slice(0, -1) } : history;
}

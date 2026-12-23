import { createCommandHistoryRecorder, type CommandHistory, type CommandHistoryStep } from '@jini-ai/core';
import { StaleInverseError, withCommandUndo } from '@difm/commands';

/** Applies one side of a change, or returns false when the canvas no longer matches what the change left behind. */
type Apply = () => boolean;
type Step = CommandHistoryStep<Apply>;
type Direction = 'undo' | 'redo';
export type CanvasChange = 'add' | 'move' | 'remove' | 'restore' | 'edit';
export type CanvasHistoryResult = { status: 'undone' | 'redone' | 'empty' | 'changed'; change?: string; message?: string };

/** Declared by name: the inferred type would expand a @jini-ai/core type that package does not export. */
export interface CanvasHistory {
  record(label: CanvasChange, undo: Apply, redo: Apply): Step;
  latest(): Step | undefined;
  take(step: Step, direction: Direction): void;
  undo(): Promise<CanvasHistoryResult>;
  redo(): Promise<CanvasHistoryResult>;
}

const done = { undo: 'undone', redo: 'redone' } as const;

/**
 * One undo and redo history for the canvas, shared by the user and the assistant.
 * It holds closures, so it lasts as long as the app is open and nothing new is stored.
 */
export function createCanvasHistory(newId: () => string): CanvasHistory {
  let history: CommandHistory<Apply> = { past: [], future: [] };
  let checkpoint = 0;
  const set = (next: CommandHistory<Apply>) => { history = next; checkpoint += 1; };
  const recorder = createCommandHistoryRecorder<Apply>({ port: {
    load: async () => ({ checkpointId: String(checkpoint), history }),
    save: async ({ expectedHistory, history: next, effect }) => {
      if (expectedHistory !== history || (effect && !effect.value())) return false;
      set(next);
      return true;
    },
  } });
  const stacks = (direction: Direction) => direction === 'undo' ? ['past', 'future'] as const : ['future', 'past'] as const;

  /** Moves one known step across, for a command inverse that may not be the latest step. */
  const take = (step: Step, direction: Direction) => {
    const [from, to] = stacks(direction);
    if (!history[from].includes(step) || !step[direction]?.()) throw new StaleInverseError();
    set({ ...history, [from]: history[from].filter((item) => item !== step), [to]: [...history[to], step] });
  };

  const move = async (direction: Direction): Promise<CanvasHistoryResult> => {
    const [from] = stacks(direction);
    const top = history[from].at(-1);
    const result = await recorder[direction]({ scope: 'canvas', checkpointId: String(checkpoint) });
    if (result.status === 'applied') {
      return withCommandUndo({ status: done[direction], change: result.step.label },
        () => take(result.step, direction === 'undo' ? 'redo' : 'undo'));
    }
    // A step that can no longer apply is dropped, so it does not block the ones before it.
    if (top && result.status === 'stale') set({ ...history, [from]: history[from].filter((item) => item !== top) });
    const status = top ? 'changed' as const : 'empty' as const;
    const message = top ? `This chart changed since then, so it was not ${done[direction]}.` : `Nothing to ${direction}.`;
    return withCommandUndo({ status, message }, () => {});
  };

  return {
    record(label: CanvasChange, undo: Apply, redo: Apply) {
      const step: Step = { id: newId(), actor: 'canvas', label, undo, redo };
      set(recorder.append({ history, step }));
      return step;
    },
    latest: () => history.past.at(-1),
    take,
    undo: () => move('undo'),
    redo: () => move('redo'),
  };
}

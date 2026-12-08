import type { TaskUi } from '../ui.ts';
import { readTaskLocation, type TaskLocation } from '@difm/contracts';

export function useTaskRoute({ ui, openTask }: { openTask: (input: TaskLocation) => Promise<{ href: string }> } & { ui: TaskUi }) {
  const { usePageHash } = ui;
  const location = readTaskLocation(usePageHash()) ?? {};
  const open = async (patch: Partial<TaskLocation>) => {
    const input = { ...location, ...patch };
    window.location.hash = (await openTask(input)).href;
  };
  return { location, open };
}

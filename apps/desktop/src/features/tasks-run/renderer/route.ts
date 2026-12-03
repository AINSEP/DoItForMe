import { readTaskLocation, taskHash, type TaskLocation } from '../contracts/index.ts';
import type { TasksBridge } from '../../../contracts/tasks.ts';
import { usePageHash } from '../../../renderer/pages/notes/shared.ts';

export function useTaskRoute(bridge: TasksBridge) {
  const location = readTaskLocation(usePageHash()) ?? {};
  const open = async (patch: Partial<TaskLocation>) => {
    const input = { ...location, ...patch };
    window.location.hash = bridge.open ? (await bridge.open(input)).href : taskHash(input);
  };
  return { location, open };
}

import { readTaskLocation, type TaskLocation } from '../contracts/index.ts';
import { usePageHash } from '../../../renderer/shared/page-hash.ts';

export function useTaskRoute(openTask: (input: TaskLocation) => Promise<{ href: string }>) {
  const location = readTaskLocation(usePageHash()) ?? {};
  const open = async (patch: Partial<TaskLocation>) => {
    const input = { ...location, ...patch };
    window.location.hash = (await openTask(input)).href;
  };
  return { location, open };
}

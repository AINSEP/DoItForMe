import { useLiveData as useData, useView as useViewRead, usePluginPages as usePages, useSavedViews, type ViewEvents } from '@difm/views-design/react';
import { viewRevisionChanged, type ViewsBridge } from '@difm/contracts';
import { bindingKey, isTaskBinding } from '../../features/page-check/contracts/index.ts';
import { readBridge } from '../bridge.ts';

const events: ViewEvents = {
  bindingKey, isTaskBinding,
  onTasksChanged: (listener) => readBridge({ win: window })?.tasks.onChanged({ listener }),
  onRevision: (id, read) => {
    const onRevision = (event: Event) => { if ((event as CustomEvent<{ id: string }>).detail?.id === id) read(); };
    window.addEventListener(viewRevisionChanged, onRevision);
    return () => window.removeEventListener(viewRevisionChanged, onRevision);
  },
};

export function useLiveData(input: Omit<Parameters<typeof useData>[0], 'events'>) {
  return useData({ ...input, events });
}
export function useView(bridge: ViewsBridge | undefined, id: string, includeTrash = false) {
  return useViewRead(bridge, id, includeTrash, events);
}
function reportPluginPages(error: unknown) {
  console.warn('Could not load plugin pages.', error instanceof Error ? error.name : typeof error);
}
export function usePluginPages(bridge?: ViewsBridge) {
  return usePages(bridge, reportPluginPages);
}
export { useSavedViews };

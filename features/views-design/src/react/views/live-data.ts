import { operationError } from '@difm/contracts';
import type { ViewJson } from '@difm/contracts';
import { useEffect, useRef, useState } from 'react';
import type { PersistedView, ViewBinding, ViewsBridge } from '@difm/contracts';


type SlotState = { value?: ViewJson; error?: string };
export type ViewEvents = {
  onTasksChanged(listener: () => void): (() => void) | undefined;
  onRevision(id: string, listener: () => void): () => void;
  isTaskBinding(binding: ViewBinding): boolean;
  bindingKey(binding: ViewBinding): string;
};
const isRecordsBinding = ({ source }: ViewBinding) => source.kind === 'query' && source.command === 'record.query';

function subscribeQueries(events: ViewEvents, bridge: ViewsBridge, bindings: ViewBinding[], read: (binding: ViewBinding) => void) {
  const offRecords = bridge.onChanged({ listener: () => bindings.filter(isRecordsBinding).forEach(read) });
  const liveTasks = bindings.filter((binding) => events.isTaskBinding(binding) && binding.refresh.mode !== 'manual');
  const offTasks = liveTasks.length ? events.onTasksChanged(() => liveTasks.forEach(read)) : undefined;
  return () => { offRecords(); offTasks?.(); };
}

export function useLiveData({ bridge, view, visible, events }: { events: ViewEvents; bridge: ViewsBridge; view: PersistedView; visible: boolean }) {
  const [state, setState] = useState<{ revision: number; slots: Record<string, SlotState> }>();
  const [refreshes, refresh] = useState(0);
  const lastRefresh = useRef(0);
  const openedRevision = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!visible) return;
    const manual = lastRefresh.current !== refreshes;
    const firstOpen = openedRevision.current !== view.revision;
    openedRevision.current = view.revision;
    lastRefresh.current = refreshes;
    let active = true;
    const timers: number[] = [];
    const busy = new Set<string>();
    const repeat = new Set<string>();
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const read = async (binding: ViewBinding) => {
      const key = events.bindingKey(binding);
      if (busy.has(key)) { repeat.add(key); return; }
      busy.add(key);
      const update = (slot: SlotState) => {
        if (!active) return;
        setState((previous) => {
          if (previous && previous.revision > view.revision) return previous;
          const slots = previous?.revision === view.revision ? previous.slots : {};
          return { revision: view.revision, slots: { ...slots, [key]: { ...slots[key], ...slot } } };
        });
      };
      try {
        const { value } = await bridge.request({ type: 'resolve', id: view.id, revision: view.revision, node: binding.node, slot: binding.slot, timeZone });
        update({ value, error: undefined });
      } catch (error) { update({ value: undefined, error: operationError({ error, fallback: 'Could not refresh this slot.' }) }); }
      finally { busy.delete(key); if (repeat.delete(key) && active) void read(binding); }
    };
    for (const binding of view.bindings.filter(({ source }) => source.kind !== 'literal')) {
      if (manual || ((firstOpen || events.isTaskBinding(binding)) && binding.refresh.mode !== 'manual')) void read(binding);
      if (binding.refresh.mode === 'interval') {
        timers.push(window.setInterval(() => { if (!document.hidden) void read(binding); }, binding.refresh.seconds * 1000));
      }
    }
    const off = subscribeQueries(events, bridge, view.bindings, (binding) => void read(binding));
    return () => { active = false; off(); timers.forEach((timer) => window.clearInterval(timer)); };
  }, [bridge, view, visible, refreshes, events]);
  return {
    slots: state?.revision === view.revision ? state.slots : {},
    hasBindings: view.bindings.some(({ source }) => source.kind !== 'literal'),
    refresh: () => refresh((count) => count + 1),
  };
}

export function useView(bridge: ViewsBridge | undefined, id: string, includeTrash: boolean, events: Pick<ViewEvents, 'onRevision'>) {
  const [view, setView] = useState<PersistedView>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!bridge) return;
    let active = true;
    const read = () => {
      void bridge.request({ type: 'get', id, includeTrash }).then((newView) => {
        if (!active) return;
        setView((oldView) => oldView?.id === id && oldView.revision >= newView.revision ? oldView : newView);
        setError('');
      }).catch((problem: unknown) => { if (active) setError(operationError({ error: problem, fallback: 'Could not open the view.' })); });
    };
    const off = bridge.onChanged({ listener: read });
    const offRevision = events.onRevision(id, read);
    read();
    return () => { active = false; off(); offRevision(); };
  }, [bridge, id, includeTrash, events, attempt]);
  const retry = () => { setError(''); setAttempt((count) => count + 1); };
  return { view: view?.id === id ? view : undefined, error, setView, retry };
}

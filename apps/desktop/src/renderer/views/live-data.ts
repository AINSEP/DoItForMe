import { useEffect, useRef, useState } from 'react';
import { viewRevisionChanged } from '../../contracts/chat-ag-ui.ts';
import type { PersistedView, ViewBinding, ViewsBridge } from '../../contracts/views.ts';
import { bindingKey, isTaskBinding, type SlotState } from '../../features/page-check/contracts/index.ts';
import { readBridge } from '../bridge.ts';

export const describeError = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

const isRecordsBinding = ({ source }: ViewBinding) => source.kind === 'query' && source.command === 'record.query';

function subscribeQueries(bridge: ViewsBridge, bindings: ViewBinding[], read: (binding: ViewBinding) => void) {
  const offRecords = bridge.onChanged({ listener: () => bindings.filter(isRecordsBinding).forEach(read) });
  const liveTasks = bindings.filter((binding) => isTaskBinding(binding) && binding.refresh.mode !== 'manual');
  const offTasks = liveTasks.length ? readBridge({ win: window })?.tasks.onChanged({ listener: () => liveTasks.forEach(read) }) : undefined;
  return () => { offRecords(); offTasks?.(); };
}

export function useLiveData({ bridge, view, visible }: { bridge: ViewsBridge; view: PersistedView; visible: boolean }) {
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
      const key = bindingKey(binding);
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
      } catch (error) { update({ value: undefined, error: describeError(error, 'Could not refresh this slot.') }); }
      finally { busy.delete(key); if (repeat.delete(key) && active) void read(binding); }
    };
    for (const binding of view.bindings.filter(({ source }) => source.kind !== 'literal')) {
      if (manual || ((firstOpen || isTaskBinding(binding)) && binding.refresh.mode !== 'manual')) void read(binding);
      if (binding.refresh.mode === 'interval') {
        timers.push(window.setInterval(() => { if (!document.hidden) void read(binding); }, binding.refresh.seconds * 1000));
      }
    }
    const off = subscribeQueries(bridge, view.bindings, (binding) => void read(binding));
    return () => { active = false; off(); timers.forEach((timer) => window.clearInterval(timer)); };
  }, [bridge, view, visible, refreshes]);
  return {
    slots: state?.revision === view.revision ? state.slots : {},
    hasBindings: view.bindings.some(({ source }) => source.kind !== 'literal'),
    refresh: () => refresh((count) => count + 1),
  };
}

export function useView(bridge: ViewsBridge | undefined, id: string, includeTrash = false) {
  const [view, setView] = useState<PersistedView>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!bridge) return;
    let active = true;
    const read = () => {
      void bridge.request({ type: 'get', id, includeTrash }).then((newView) => {
        if (!active) return;
        setView((oldView) => oldView?.id === id && oldView.revision >= newView.revision ? oldView : newView);
        setError('');
      }).catch((problem: unknown) => { if (active) setError(describeError(problem, 'Could not open the view.')); });
    };
    const off = bridge.onChanged({ listener: read });
    const onRevision = (event: Event) => { if ((event as CustomEvent<{ id: string }>).detail?.id === id) read(); };
    window.addEventListener(viewRevisionChanged, onRevision);
    read();
    return () => { active = false; off(); window.removeEventListener(viewRevisionChanged, onRevision); };
  }, [bridge, id, includeTrash]);
  return { view: view?.id === id ? view : undefined, error, setView };
}

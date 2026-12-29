import { operationError } from '@difm/contracts';
import type { MemoryRecallSummary } from '@difm/contracts/renderer-command';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { recordFailureCopy } from './failures.js';
import type { MemoryBridge, MemoryMutation } from '@difm/contracts';

type MemoryPageInput = Parameters<MemoryBridge['list']>[0];
type MemoryPage = Awaited<ReturnType<MemoryBridge['list']>>;

type MemoryTab = { tab: string; onTabChange: (tab: string) => void };

/** Saved or Candidates lives in the address, so a click, the assistant, a reload and Back agree. */
function useMemoryFilter({ tab, onTabChange }: MemoryTab) {
  const state = tab === 'candidates' ? 'candidate' as const : 'accepted' as const;
  const [rest, setRest] = useState({ query: '', offset: 0 });
  // A tab change starts from the first page, wherever it came from.
  const [shown, setShown] = useState(state);
  if (shown !== state) { setShown(state); setRest((old) => ({ ...old, offset: 0 })); }
  const filter: MemoryPageInput = useMemo(() => ({ state, ...rest }), [state, rest]);
  // A save can finish after the page is gone; its tab change must not pull the person back here.
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const setFilter = ({ state: next, query = '', offset = 0 }: MemoryPageInput) => {
    setRest({ query, offset });
    if (mounted.current && next !== state) onTabChange(next === 'candidate' ? 'candidates' : 'saved');
  };
  return { filter, setFilter };
}

function useMemoryList({ bridge, readSummary, ...page }: { bridge: MemoryBridge; readSummary: () => Promise<MemoryRecallSummary> } & MemoryTab) {
  const { filter, setFilter } = useMemoryFilter(page);
  const [read, setRead] = useState<{ filter: MemoryPageInput; data?: MemoryPage; error?: string }>();
  const [revision, setRevision] = useState(0);
  const [summary, setSummary] = useState<MemoryRecallSummary>();
  const [summaryError, setSummaryError] = useState<string>();
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => bridge.onChanged({ listener: refresh }), [bridge, refresh]);
  useEffect(() => {
    let active = true;
    void bridge.list(filter).then((data) => {
      if (active) setRead({ filter, data });
    }).catch((error: unknown) => {
      if (active) setRead({ filter, error: operationError({ error, fallback: 'The memory operation could not finish.' }) });
    });
    return () => { active = false; };
  }, [bridge, filter, revision]);
  useEffect(() => {
    let active = true;
    void readSummary().then((data) => {
      if (!active) return;
      setSummary(data);
      setSummaryError(undefined);
    }).catch((error: unknown) => {
      if (active) setSummaryError(recordFailureCopy(error, 'Could not load the memory summary.'));
    });
    return () => { active = false; };
  }, [readSummary, revision]);
  const current = read?.filter === filter ? read : undefined;
  // Clearing the failure takes the button away until this read settles.
  const retrySummary = () => { setSummaryError(undefined); refresh(); };
  return { filter, setFilter, data: current?.data, readError: current?.error, summary, summaryError, retrySummary };
}

export function useMemoryView({ bridge, readSummary, runMutation, tab, onTabChange }: {
  bridge: MemoryBridge; readSummary: () => Promise<MemoryRecallSummary>; runMutation: (input: MemoryMutation) => Promise<void>;
} & MemoryTab) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const list = useMemoryList({ bridge, readSummary, tab, onTabChange });
  async function mutate({ input }: { input: MemoryMutation }) {
    setBusy(true);
    setError('');
    try {
      await runMutation(input);
      return true;
    } catch (error) {
      setError(operationError({ error, fallback: 'The memory operation could not finish.' }));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { ...list, busy, error, mutate, clearError: () => setError('') };
}

export type MemoryView = ReturnType<typeof useMemoryView>;

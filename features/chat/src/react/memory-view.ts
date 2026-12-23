import type { MemoryRecallSummary } from '@difm/contracts/renderer-command';
import { useEffect, useState } from 'react';
import { recordFailureCopy } from './failures.js';
import type { MemoryBridge, MemoryMutation } from '@difm/contracts';

type MemoryPageInput = Parameters<MemoryBridge['list']>[0];
type MemoryPage = Awaited<ReturnType<MemoryBridge['list']>>;

function failureMessage({ error }: { error: unknown }) {
  if (!(error instanceof Error)) return 'The memory operation could not finish.';
  return error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '');
}

function useMemoryList({ bridge, readSummary }: { bridge: MemoryBridge; readSummary: () => Promise<MemoryRecallSummary> }) {
  const [filter, setFilter] = useState<MemoryPageInput>({ state: 'accepted', query: '', offset: 0 });
  const [read, setRead] = useState<{ filter: MemoryPageInput; data?: MemoryPage; error?: string }>();
  const [revision, setRevision] = useState(0);
  const [summary, setSummary] = useState<MemoryRecallSummary>();
  const [summaryError, setSummaryError] = useState<string>();
  const refresh = () => setRevision((value) => value + 1);
  useEffect(() => bridge.onChanged({ listener: refresh }), [bridge]);
  useEffect(() => {
    let active = true;
    void bridge.list(filter).then((data) => {
      if (active) setRead({ filter, data });
    }).catch((error: unknown) => {
      if (active) setRead({ filter, error: failureMessage({ error }) });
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
  return { filter, setFilter, data: current?.data, readError: current?.error, summary, summaryError };
}

export function useMemoryView({ bridge, readSummary, runMutation }: { bridge: MemoryBridge; readSummary: () => Promise<MemoryRecallSummary>; runMutation: (input: MemoryMutation) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const list = useMemoryList({ bridge, readSummary });
  async function mutate({ input }: { input: MemoryMutation }) {
    setBusy(true);
    setError('');
    try {
      await runMutation(input);
      return true;
    } catch (error) {
      setError(failureMessage({ error }));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { ...list, busy, error, mutate, clearError: () => setError('') };
}

export type MemoryView = ReturnType<typeof useMemoryView>;

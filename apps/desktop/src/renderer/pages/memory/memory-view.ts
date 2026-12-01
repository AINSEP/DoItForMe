import { useEffect, useState } from 'react';
import type { MemoryPage, MemoryPageInput } from '@difm/memory/model';
import type { MemoryBridge, MemoryMutation } from '../../../contracts/memory.ts';

function failureMessage({ error }: { error: unknown }) {
  if (!(error instanceof Error)) return 'The memory operation could not finish.';
  return error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '');
}

function useMemoryList({ bridge }: { bridge: MemoryBridge }) {
  const [filter, setFilter] = useState<MemoryPageInput>({ state: 'accepted', query: '', offset: 0 });
  const [read, setRead] = useState<{ filter: MemoryPageInput; data?: MemoryPage; error?: string }>();
  const [revision, setRevision] = useState(0);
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
  const current = read?.filter === filter ? read : undefined;
  return { filter, setFilter, data: current?.data, readError: current?.error };
}

export function useMemoryView({ bridge }: { bridge: MemoryBridge }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const list = useMemoryList({ bridge });
  async function mutate({ input }: { input: MemoryMutation }) {
    setBusy(true);
    setError('');
    try {
      await bridge.mutate(input);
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

import { operationError } from '@difm/contracts';
import { useCallback, useEffect, useState } from 'react';
import type { TasksBridge } from '../../contracts/tasks.ts';

export function useTaskQuery<T>({ bridge, read }: { bridge: Pick<TasksBridge, 'onChanged'> | undefined; read: () => Promise<T> | undefined }) {
  const [result, setResult] = useState<{ read: typeof read; data: T }>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((previous) => previous + 1), []);
  useEffect(() => bridge?.onChanged({ listener: refresh }), [bridge, refresh]);
  useEffect(() => {
    let current = true;
    void read()?.then((value) => {
      if (!current) return;
      setError('');
      setResult({ read, data: value });
    }).catch((error: unknown) => { if (current) setError(operationError({ error, fallback: 'The task operation could not finish.' })); });
    return () => { current = false; };
  }, [read, revision]);
  // Clearing the failure first takes a Retry button away, so one retry runs at a time.
  const retry = () => { setError(''); refresh(); };
  return { data: result?.read === read ? result.data : undefined, previousData: result?.data, error, refresh, retry };
}

export function useTaskAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = ({ work }: { work: () => Promise<void> }) => {
    setBusy(true);
    setError('');
    void work().catch((error: unknown) => setError(operationError({ error, fallback: 'The task operation could not finish.' }))).finally(() => setBusy(false));
  };
  return { run, error, busy };
}

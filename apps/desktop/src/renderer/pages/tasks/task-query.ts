import { useEffect, useState } from 'react';
import type { TasksBridge } from '../../../contracts/tasks.ts';

export function taskError({ error }: { error: unknown }) {
  if (!(error instanceof Error)) return 'The task operation could not finish.';
  return error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '');
}

export function useTaskQuery<T>({ bridge, read }: { bridge: Pick<TasksBridge, 'onChanged'> | undefined; read: () => Promise<T> | undefined }) {
  const [result, setResult] = useState<{ read: typeof read; data: T }>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((previous) => previous + 1);
  useEffect(() => bridge?.onChanged({ listener: refresh }), [bridge]);
  useEffect(() => {
    let current = true;
    void read()?.then((value) => {
      if (!current) return;
      setError('');
      setResult({ read, data: value });
    }).catch((error: unknown) => { if (current) setError(taskError({ error })); });
    return () => { current = false; };
  }, [read, revision]);
  return { data: result?.read === read ? result.data : undefined, previousData: result?.data, error, refresh };
}

export function useTaskAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = ({ work }: { work: () => Promise<void> }) => {
    setBusy(true);
    setError('');
    void work().catch((error: unknown) => setError(taskError({ error }))).finally(() => setBusy(false));
  };
  return { run, error, busy };
}

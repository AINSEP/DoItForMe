import { useEffect, useState } from 'react';
import type { ScheduleHistory, SchedulesBridge } from '../../../contracts/schedules.ts';
import { taskError } from '../tasks/task-query.ts';

const pageSize = 30;
type History = { id?: string; items: ScheduleHistory[]; more: boolean };

function nextHistory({ id, incoming, current, append }: {
  id?: string; incoming: ScheduleHistory[]; current?: History; append: boolean;
}): History {
  const added = incoming.slice(0, pageSize);
  const previous = current && current.id === id ? current.items : [];
  if (append) return { id, items: [...previous, ...added], more: incoming.length > pageSize };
  const oldestNew = added.at(-1)?.cursor ?? 0;
  const overlaps = previous.some(({ cursor }) => cursor === oldestNew);
  const older = overlaps ? previous.filter(({ cursor }) => cursor < oldestNew) : [];
  return { id, items: [...added, ...older], more: older.length ? Boolean(current?.more) : incoming.length > pageSize };
}

export function useScheduleHistory({ bridge, id, revision }: { bridge: SchedulesBridge; id?: string; revision: number }) {
  const [history, setHistory] = useState<History>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    setError('');
    void bridge.request<ScheduleHistory[]>({ action: 'history', id }).then((incoming) => {
      if (current) setHistory((previous) => nextHistory({ id, incoming, current: previous, append: false }));
    }).catch((error: unknown) => { if (current) setError(taskError({ error })); });
    return () => { current = false; };
  }, [bridge, id, revision]);
  const selected = history?.id === id ? history : undefined;
  const more = () => {
    const before = selected?.items.at(-1)?.cursor;
    if (before === undefined) return;
    setBusy(true);
    setError('');
    void bridge.request<ScheduleHistory[]>({ action: 'history', id, before }).then((incoming) => {
      setHistory((current) => current?.id === id ? nextHistory({ id, incoming, current, append: true }) : current);
    }).catch((error: unknown) => setError(taskError({ error }))).finally(() => setBusy(false));
  };
  return { selected, busy, error, more };
}

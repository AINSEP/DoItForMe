import { operationError } from '@difm/contracts';
import type { TaskUi } from '../ui.ts';
import { useEffect, useState } from 'react';
import type { ScheduleHistory, SchedulesBridge } from '@difm/contracts';

const pageSize = 15;

export function useScheduleHistory({ ui, bridge, id, revision, before }: {
  bridge: SchedulesBridge; id?: string; revision: number; before?: number;
} & { ui: TaskUi }) {
  const { taskError } = ui;
  const [loaded, setLoaded] = useState<{ before?: number; items: ScheduleHistory[] }>();
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    setError('');
    void bridge.request<ScheduleHistory[]>({ action: 'history', id, before }).then((incoming) => {
      if (current) setLoaded({ before, items: incoming });
    }).catch((error: unknown) => { if (current) setError(operationError({ error, fallback: 'The task operation could not finish.' })); });
    return () => { current = false; };
  }, [bridge, id, revision, before]);
  const items = loaded?.before === before ? loaded?.items : undefined;
  const page = items?.slice(0, pageSize);
  return { page, error, next: items && items.length > pageSize ? page?.at(-1)?.cursor : undefined };
}

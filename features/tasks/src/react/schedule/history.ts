import { operationError } from '@difm/contracts';
import { useEffect, useMemo, useState } from 'react';
import type { ScheduleHistory, SchedulesBridge } from '@difm/contracts';

const pageSize = 15;

export function useScheduleHistory({ bridge, id, revision, before }: {
  bridge: SchedulesBridge; id?: string; revision: number; before?: number;
}) {
  const [loaded, setLoaded] = useState<{ before?: number; items: ScheduleHistory[] }>();
  const [failure, setFailure] = useState<{ request: object; message: string }>();
  // A refresh clears the old failure immediately while keeping any previously loaded page.
  const request = useMemo(() => ({ bridge, id, before, revision }), [bridge, id, before, revision]);
  useEffect(() => {
    let current = true;
    const { bridge, id, before } = request;
    void bridge.request<ScheduleHistory[]>({ action: 'history', id, before }).then((incoming) => {
      if (current) setLoaded({ before, items: incoming });
    }).catch((error: unknown) => {
      if (current) setFailure({ request, message: operationError({ error, fallback: 'The task operation could not finish.' }) });
    });
    return () => { current = false; };
  }, [request]);
  const items = loaded && loaded.before === before ? loaded.items : undefined;
  const page = items?.slice(0, pageSize);
  const error = failure?.request === request ? failure.message : '';
  return { page, error, next: items && items.length > pageSize ? page?.at(-1)?.cursor : undefined };
}

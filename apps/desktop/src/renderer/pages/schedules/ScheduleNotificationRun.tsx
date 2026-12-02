import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import type { ScheduleHistory, SchedulesBridge } from '../../../contracts/schedules.ts';
import { taskError } from '../tasks/task-query.ts';
import { History } from './panels.tsx';

export function ScheduleNotificationRun({ bridge, cursor }: { bridge: SchedulesBridge; cursor: number }) {
  const t = useT();
  const [run, setRun] = useState<ScheduleHistory | null>();
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    void bridge.request<ScheduleHistory[]>({ action: 'history', before: cursor + 1 }).then((history) => {
      if (current) setRun(history.find((item) => item.cursor === cursor) ?? null);
    }).catch((error: unknown) => { if (current) setError(taskError({ error })); });
    return () => { current = false; };
  }, [bridge, cursor]);
  return <div className="difm-schedules">
    <header><h1>{t('Schedules')}</h1><a href="#/schedules">{t('Back to schedules')}</a></header>
    {error && <p role="alert">{t(error)}</p>}
    {run === undefined && !error && <p role="status">{t('Loading run…')}</p>}
    {run === null && <p>{t('This schedule run is unavailable.')}</p>}
    {run && <History items={[run]} title={t('Run history')} busy={false} />}
  </div>;
}

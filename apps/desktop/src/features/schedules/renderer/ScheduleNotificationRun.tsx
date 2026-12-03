import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import type { ScheduleHistory, SchedulesBridge } from '../../../contracts/schedules.ts';
import { taskError } from '../../../renderer/pages/tasks/task-query.ts';
import { History } from './panels.tsx';
import { Glyph } from '../../../renderer/components/IconButton.tsx';
import { PageHeading } from '../../../renderer/pages/PageLayout.tsx';

export function ScheduleNotificationRun({ bridge, cursor }: { bridge: SchedulesBridge; cursor: number }) {
  const t = useT();
  const [run, setRun] = useState<ScheduleHistory | null>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => bridge.onChanged({ listener: () => setRevision((value) => value + 1) }), [bridge]);
  useEffect(() => {
    let current = true;
    void bridge.request<ScheduleHistory[]>({ action: 'history', before: cursor + 1 }).then((history) => {
      if (current) setRun(history.find((item) => item.cursor === cursor) ?? null);
    }).catch((error: unknown) => { if (current) setError(taskError({ error })); });
    return () => { current = false; };
  }, [bridge, cursor, revision]);
  const retry = (id: string) => {
    setBusy(true);
    setError('');
    void bridge.request({ action: 'retry-delivery', id }).catch((error: unknown) => setError(taskError({ error }))).finally(() => setBusy(false));
  };
  return <div className="difm-schedules">
    <PageHeading title={t('Schedules')} actions={
      <a href="#/schedules" className="difm-icon-button" aria-label={t('Back to schedules')} title={t('Back to schedules')}>
        <Glyph name="arrow-left-line" size={17} />
      </a>} />
    {error && <p role="alert">{t(error)}</p>}
    {run === undefined && !error && <p role="status">{t('Loading run…')}</p>}
    {run === null && <p>{t('This schedule run is unavailable.')}</p>}
    {run && <History items={[run]} title={t('Run history')} busy={busy} retry={retry} />}
  </div>;
}

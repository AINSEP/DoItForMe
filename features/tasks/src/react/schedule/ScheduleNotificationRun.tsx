import { operationError } from '@difm/contracts';
import type { TaskUi } from '../ui.ts';
import { useEffect, useState } from 'react';
import type { ScheduleHistory, SchedulesBridge } from '@difm/contracts';
import { History } from './panels.tsx';

export function ScheduleNotificationRun({ ui, bridge, cursor }: { bridge: SchedulesBridge; cursor: number } & { ui: TaskUi }) {
  const { Glyph, PageHeading, taskError, useT } = ui;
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
    }).catch((error: unknown) => { if (current) setError(operationError({ error, fallback: 'The task operation could not finish.' })); });
    return () => { current = false; };
  }, [bridge, cursor, revision]);
  const retry = (id: string) => {
    setBusy(true);
    setError('');
    void ui.requestSchedule(bridge, { action: 'retry-delivery', id }).catch((error: unknown) => setError(operationError({ error, fallback: 'The task operation could not finish.' }))).finally(() => setBusy(false));
  };
  return <div className="difm-schedules">
    <PageHeading title={t('Schedules')} actions={
      <a href="#/schedules" className="difm-icon-button" aria-label={t('Back to schedules')} title={t('Back to schedules')}>
        <Glyph name="arrow-left-line" size={16} />
      </a>} />
    {error && <p role="alert">{t(error)}</p>}
    {run === undefined && !error && <p role="status">{t('Loading run…')}</p>}
    {run === null && <p>{t('This schedule run is unavailable.')}</p>}
    {run && <History ui={ui} items={[run]} title={t('Run history')} busy={busy} retry={retry} />}
  </div>;
}

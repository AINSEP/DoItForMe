import { useCallback, useEffect, useState } from 'react';
import { maxGrantCalls, operationError, type ApprovalRow, type ScheduleApprovalView, type SchedulesBridge } from '@difm/contracts';
import type { TaskUi } from '../ui.ts';

type Request = Parameters<SchedulesBridge['request']>[0];
type Props = { ui: TaskUi; bridge: SchedulesBridge; id: string; useApprovalsHook?: typeof useApprovals };

function useApprovals({ ui, bridge, id }: Props) {
  const [view, setView] = useState<ScheduleApprovalView>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = useCallback((request: Request) => {
    setBusy(true);
    setError('');
    void ui.requestSchedule<ScheduleApprovalView>(bridge, request).then(setView)
      .catch(async (error: unknown) => {
        // Refresh the card even if the request changed before this editor subscribed.
        if (request.action === 'allow-approval') {
          await ui.requestSchedule<ScheduleApprovalView>(bridge, { action: 'approvals', id }).then(setView, () => undefined);
        }
        setError(operationError({ error, fallback: 'The task operation could not finish.' }));
      })
      .finally(() => setBusy(false));
  }, [bridge, id, ui]);
  useEffect(() => {
    const load = () => run({ action: 'approvals', id });
    load();
    return bridge.onChanged({ listener: load });
  }, [bridge, id, run]);
  return { view, error, busy, run };
}

function RequestRows({ ui, title, rows }: { ui: TaskUi; title: string; rows: ApprovalRow[] }) {
  const t = ui.useT();
  return <>
    <strong>{t(title)}</strong>
    <dl>{rows.map(({ label, value }, index) => <div key={index}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>
  </>;
}

function PendingRequest({ ui, request, busy, allow }: {
  ui: TaskUi; request: ScheduleApprovalView['requests'][number]; busy: boolean; allow: (maxCallsPerRun: number) => void;
}) {
  const t = ui.useT();
  const [calls, setCalls] = useState(1);
  const valid = Number.isInteger(calls) && calls >= 1 && calls <= maxGrantCalls;
  return <li className="difm-schedule-card">
    <RequestRows ui={ui} title={request.title} rows={request.rows} />
    {request.spends ? <p>{t('This can spend money, so it always asks.')}</p> : <div className="difm-schedule-options">
      <label>{t('Times per run')}<input type="number" min={1} max={maxGrantCalls} value={calls}
        onChange={(event) => setCalls(Number(event.currentTarget.value))}
        // Enter here allows the request; it must not save the schedule around it.
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (valid) allow(calls); } }} /></label>
      <button type="button" className="difm-button" disabled={busy || !valid} onClick={() => allow(calls)}>{t('Allow on scheduled runs')}</button>
    </div>}
  </li>;
}

/** Only a person works these controls: the assistant's page tools cannot see a private region. */
export function ScheduleApprovals(props: Props) {
  const { ui, id, useApprovalsHook = useApprovals } = props;
  const t = ui.useT();
  const { view, error, busy, run } = useApprovalsHook(props);
  return <section className="difm-schedule-approvals difm-schedule-wide" aria-label={t('Approvals on scheduled runs')} data-agent-private="">
    <h3>{t('Approvals on scheduled runs')}</h3>
    {error && <p role="alert">{t(error)}</p>}
    {view && <>
      <div className="difm-schedule-options">
        <label><input type="checkbox" checked={view.allowContentChanges} disabled={busy}
          onChange={(event) => run({ action: 'approval-content', id, allow: event.currentTarget.checked })} />
          {' '}{t('Allow approved scheduled actions to change their content without asking again')}</label>
      </div>
      {!view.grants.length && !view.requests.length && <p>{t('Nothing has asked yet. Requests from this schedule’s runs appear here.')}</p>}
      <ul className="difm-schedule-history">
        {view.grants.map((grant) => <li className="difm-schedule-card" key={grant.id}>
          <RequestRows ui={ui} title={grant.title} rows={grant.rows} />
          <p>{t('Allowed on scheduled runs, up to {count} per run.', { count: grant.maxCallsPerRun })}</p>
          <button type="button" className="difm-button" disabled={busy} onClick={() => run({ action: 'remove-approval', id, grantId: grant.id })}>{t('Remove')}</button>
        </li>)}
        {view.requests.map((request) => <PendingRequest ui={ui} key={request.id} request={request} busy={busy}
          allow={(maxCallsPerRun) => run({ action: 'allow-approval', id, requestId: request.id, maxCallsPerRun })} />)}
      </ul>
      <small>{t('Changing what this schedule does or where it delivers ends these approvals.')}</small>
    </>}
  </section>;
}

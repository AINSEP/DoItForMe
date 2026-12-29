import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { maxGrantCalls, operationError, type ApprovalRow, type ScheduleApprovalView, type SchedulesBridge } from '@difm/contracts';
import type { TaskUi } from '../ui.ts';

type Request = Parameters<SchedulesBridge['request']>[0];
type Props = { ui: TaskUi; bridge: SchedulesBridge; id: string; disabled?: boolean; useApprovalsHook?: typeof useApprovals };

function useApprovals({ ui, bridge, id }: Props) {
  const [view, setView] = useState<ScheduleApprovalView>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const run = useCallback((request: Request) => {
    const current = ++sequence.current;
    const show = (next: ScheduleApprovalView) => { if (current === sequence.current) setView(next); };
    setBusy(true);
    setError('');
    void ui.requestSchedule<ScheduleApprovalView>(bridge, request).then(show)
      .catch(async (error: unknown) => {
        // Refresh the card even if the request changed before this editor subscribed.
        if (request.action === 'allow-approval' || request.action === 'dismiss-approval') {
          await ui.requestSchedule<ScheduleApprovalView>(bridge, { action: 'approvals', id }).then(show, () => undefined);
        }
        if (current === sequence.current) setError(operationError({ error, fallback: 'The task operation could not finish.' }));
      })
      .finally(() => { if (current === sequence.current) setBusy(false); });
  }, [bridge, id, ui]);
  useEffect(() => {
    const load = () => run({ action: 'approvals', id });
    load();
    return bridge.onChanged({ listener: load });
  }, [bridge, id, run]);
  return { view, error, busy, run };
}

function RequestRows({ ui, rows }: { ui: TaskUi; rows: ApprovalRow[] }) {
  const t = ui.useT();
  return <dl>{rows.map(({ label, value }, index) => <div key={index}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>;
}

function AllowControls({ ui, initial, busy, allow, children }: {
  ui: TaskUi; initial?: number; busy: boolean; allow: (maxCallsPerRun: number) => void; children: ReactNode;
}) {
  const t = ui.useT();
  const { Button } = ui;
  const [calls, setCalls] = useState(String(initial ?? 1));
  const count = Number(calls);
  const valid = Number.isInteger(count) && count >= 1 && count <= maxGrantCalls;
  return <>
    <div className="difm-schedule-options">
      <label>{t('Times per run')}<input type="number" min={1} max={maxGrantCalls} value={calls} disabled={busy} aria-invalid={!valid}
        onChange={(event) => setCalls(event.currentTarget.value)}
        // Enter here allows the request; it must not save the schedule around it.
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (valid && !busy) allow(count); } }} /></label>
      {!valid && <small>{t('Enter a whole number from 1 to {max}.', { max: maxGrantCalls })}</small>}
    </div>
    <div className="difm-schedule-actions">
      <Button variant="secondary" className="difm-button" disabled={busy || !valid} onPress={() => allow(count)}>{t('Allow on scheduled runs')}</Button>
      {children}
    </div>
  </>;
}

function PendingRequest({ ui, request, previous, busy, allow, dismiss }: {
  ui: TaskUi; request: ScheduleApprovalView['requests'][number]; previous?: ScheduleApprovalView['grants'][number];
  busy: boolean; allow: (maxCallsPerRun: number) => void; dismiss: () => void;
}) {
  const t = ui.useT();
  const { Button } = ui;
  const previousValues = previous?.rows.filter(({ label, value }) => !request.rows.some((row) => row.label === label && row.value === value)) ?? [];
  const dismissButton = <Button variant="secondary" className="difm-button" disabled={busy} onPress={dismiss}>{t('Dismiss')}</Button>;
  return <li className="difm-schedule-card">
    <strong>{previous ? t('Updated request: {title}', { title: t(request.title) }) : t(request.title)}</strong>
    {previous && !request.spends && <p>{t('Allowing this request replaces the current allowance.')}</p>}
    {previousValues.length > 0 && <div>
      <small>{t('Previously approved values')}</small>
      <RequestRows ui={ui} rows={previousValues} />
    </div>}
    <div>
      {previousValues.length > 0 && <small>{t('Requested values')}</small>}
      <RequestRows ui={ui} rows={request.rows} />
    </div>
    {request.spends ? <>
      <p>{t('This can spend money, so it always asks.')}</p>
      <div className="difm-schedule-actions">{dismissButton}</div>
    </> : <AllowControls ui={ui} initial={previous?.maxCallsPerRun} busy={busy} allow={allow}>{dismissButton}</AllowControls>}
  </li>;
}

/** Only a person works these controls: the assistant's page tools cannot see a private region. */
export function ScheduleApprovals(props: Props) {
  const { ui, id, disabled, useApprovalsHook = useApprovals } = props;
  const t = ui.useT();
  const { view, error, busy: working, run } = useApprovalsHook(props);
  const busy = working || Boolean(disabled);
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
          <strong>{t(grant.title)}</strong>
          <RequestRows ui={ui} rows={grant.rows} />
          <p>{t('Allowed on scheduled runs, up to {count} per run.', { count: grant.maxCallsPerRun })}</p>
          <button type="button" className="difm-button" disabled={busy} onClick={() => run({ action: 'remove-approval', id, grantId: grant.id })}>{t('Remove')}</button>
        </li>)}
        {view.requests.map((request) => <PendingRequest ui={ui} key={request.id} request={request} busy={busy}
          previous={view.grants.find(({ id }) => id === request.replacesGrantId)}
          dismiss={() => run({ action: 'dismiss-approval', id, requestId: request.id })}
          allow={(maxCallsPerRun) => run({ action: 'allow-approval', id, requestId: request.id, maxCallsPerRun })} />)}
      </ul>
      <small>{t('Changing what this schedule does or where it delivers ends these approvals.')}</small>
    </>}
  </section>;
}

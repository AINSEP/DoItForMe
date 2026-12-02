import { useEffect, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { WorkspaceConfirmation } from '../../components/WorkspaceDialog.tsx';
import type { DesktopSchedule, DesktopScheduleInput, ScheduleContext, ScheduleOverview, SchedulesBridge } from '../../../contracts/schedules.ts';
import { taskError } from '../tasks/task-query.ts';
import { useNotificationParameter } from '../notifications/notification-location.ts';
import { ScheduleNotificationRun } from './ScheduleNotificationRun.tsx';
import { useScheduleHistory } from './history.ts';
import { ScheduleEditor } from './editor.tsx';
import { ChatPins, History, Proposals, repeat, when } from './panels.tsx';
import './schedules.css';

const emptyOverview: ScheduleOverview = { schedules: [], proposals: [] };
const emptyContext: ScheduleContext = { templates: [], engines: [], readers: [], chats: [] };
const jobLabels: Record<DesktopScheduleInput['job']['handler'], string> = {
  'chat-retention': 'Chat retention', 'watch-url': 'URL watch', 'run-prompt': 'Run a prompt',
};
type Request = Parameters<SchedulesBridge['request']>[0];

function useSchedulePage({ bridge }: { bridge: SchedulesBridge }) {
  const [overview, setOverview] = useState<ScheduleOverview>();
  const [context, setContext] = useState(emptyContext);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => bridge.onChanged({ listener: () => setRevision((previous) => previous + 1) }), [bridge]);
  useEffect(() => {
    let current = true;
    const forget = () => { current = false; };
    const onError = (error: unknown) => { if (current) setError(taskError({ error })); };
    void bridge.request<ScheduleOverview>({ action: 'list' }).then((value) => { if (current) setOverview(value); }).catch(onError);
    void bridge.request<ScheduleContext>({ action: 'context' }).then((value) => { if (current) setContext(value); }).catch(onError);
    return forget;
  }, [bridge, revision]);
  const run = ({ request, done }: { request: Request; done?: () => void }) => {
    setBusy(true);
    setError('');
    void bridge.request(request).then(done).catch((error: unknown) => setError(taskError({ error }))).finally(() => setBusy(false));
  };
  return { overview, context, error, busy, run, revision };
}

function ScheduleRow({ schedule, busy, edit, showHistory, act }: {
  schedule: DesktopSchedule; busy: boolean; edit: () => void; showHistory: () => void; act: (request: Request) => void;
}) {
  const t = useT();
  const [deleting, setDeleting] = useState(false);
  const { id, name, timezone, enabled, lastRunAt, nextRunAt, lastStatus, job } = schedule;
  const needsEngine = job.handler === 'run-prompt' && !job.input.engine;
  return <article className="difm-schedule-card">
    <h3>{name}</h3>
    <p>{jobLabels[job.handler]} · {repeat(schedule)} · {timezone} · {enabled ? 'Enabled' : 'Paused'}</p>
    <dl><div><dt>Next run</dt><dd>{when({ at: nextRunAt, timezone })}</dd></div>
      <div><dt>Last result</dt><dd>{lastStatus ? `${lastStatus} · ${when({ at: lastRunAt, timezone })}` : 'No runs yet'}</dd></div></dl>
    {needsEngine && <p>Edit this schedule to choose an engine before resuming it.</p>}
    {schedule.lastSummary && <p>{schedule.lastSummary}</p>}
    <div className="difm-schedule-actions">
      <button disabled={busy || lastStatus === 'running' || needsEngine} onClick={() => act({ action: 'run', id })}>Run now</button>
      <button disabled={busy} onClick={() => act({ action: 'pause', id, paused: enabled })}>{enabled ? 'Pause' : 'Resume'}</button>
      <button disabled={busy} onClick={edit}>Edit</button>
      <button onClick={showHistory}>History</button>
      <button disabled={busy} onClick={() => setDeleting(true)}>{t('Delete')}</button>
    </div>
    {deleting && <WorkspaceConfirmation title={t('Delete schedule?')} confirmLabel={t('Delete schedule')} tone="danger"
      body={<p>{t('Delete “{name}”? Its run history will stay available.', { name })}</p>}
      onCancel={() => setDeleting(false)} onConfirm={() => { setDeleting(false); act({ action: 'delete', id }); }} />}
  </article>;
}

function useEditor({ run }: { run: ReturnType<typeof useSchedulePage>['run'] }) {
  const [editor, setEditor] = useState<DesktopSchedule | 'new'>();
  const initial = editor === 'new' ? undefined : editor;
  const close = () => setEditor(undefined);
  const save = (input: DesktopScheduleInput) => run({
    request: { action: 'save', id: initial?.id, input }, done: close,
  });
  return { editor, initial, setEditor, close, save };
}

function ScheduleHistoryPanel({ bridge, id, name, revision, showAll }: {
  bridge: SchedulesBridge; id?: string; name?: string; revision: number; showAll: () => void;
}) {
  const { selected, error, busy, more } = useScheduleHistory({ bridge, id, revision });
  return <>
    {id && <button onClick={showAll}>Show all run history</button>}
    <History items={selected?.items} title={name ? `Run history · ${name}` : 'Run history'}
      busy={busy} more={selected?.more ? more : undefined} />
    {error && <p role="alert">{error}</p>}
  </>;
}

function SchedulesWorkspace({ bridge }: { bridge: SchedulesBridge }) {
  const t = useT();
  const [historyId, setHistoryId] = useState<string>();
  const { overview, context, error, busy, run, revision } = useSchedulePage({ bridge });
  const { editor, initial, setEditor, close, save } = useEditor({ run });
  const { schedules, proposals } = overview ?? emptyOverview;
  const act = (request: Request) => run({ request });
  return <div className="difm-schedules">
    <header><div><h1>Schedules</h1><p>Schedules run only while Do It For Me is open.</p></div>
      <button className="difm-button is-primary" disabled={busy} onClick={() => setEditor('new')}>{t('New schedule')}</button>
    </header>
    {error && !editor && <p role="alert">{error}</p>}
    {editor && <ScheduleEditor key={initial?.id ?? 'new'} initial={initial} context={context} busy={busy} error={error}
      onSave={save} onClose={close} />}
    <Proposals proposals={proposals} context={context} busy={busy} act={act} />
    <section className="difm-schedule-section" aria-label="Saved schedules">
      {overview && !schedules.length && <p>No schedules yet.</p>}
      {schedules.map((schedule) => <ScheduleRow key={schedule.id} schedule={schedule} busy={busy} act={act}
        edit={() => setEditor(schedule)} showHistory={() => setHistoryId(schedule.id)} />)}
    </section>
    <ChatPins chats={context.chats} busy={busy} pin={(input) => act({ action: 'pin', ...input })} />
    <ScheduleHistoryPanel bridge={bridge} id={historyId} revision={revision}
      name={schedules.find(({ id }) => id === historyId)?.name} showAll={() => setHistoryId(undefined)} />
  </div>;
}

export default function SchedulesPage({ bridge }: { bridge: SchedulesBridge }) {
  const cursor = Number(useNotificationParameter({ key: 'run' }));
  if (Number.isSafeInteger(cursor) && cursor > 0 && cursor < Number.MAX_SAFE_INTEGER) {
    return <ScheduleNotificationRun key={cursor} bridge={bridge} cursor={cursor} />;
  }
  return <SchedulesWorkspace bridge={bridge} />;
}

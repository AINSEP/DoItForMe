import { useEffect, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { WorkspaceConfirmation } from '../../components/WorkspaceDialog.tsx';
import type { BackgroundPreferences, DesktopSchedule, DesktopScheduleInput, ScheduleContext, ScheduleOverview, SchedulesBridge } from '../../../contracts/schedules.ts';
import { taskError } from '../tasks/task-query.ts';
import { useNotificationParameter } from '../notifications/notification-location.ts';
import { ScheduleNotificationRun } from './ScheduleNotificationRun.tsx';
import { useScheduleHistory } from './history.ts';
import { ScheduleEditor } from './editor.tsx';
import { ChatPins, deliveryLabel, History, Proposals, repeat, when } from './panels.tsx';
import './schedules.css';

const emptyOverview: ScheduleOverview = { schedules: [], proposals: [] };
const emptyContext: ScheduleContext = { templates: [], engines: [], readers: [], chats: [], deliveryTargets: [] };
const jobLabels: Record<DesktopScheduleInput['job']['handler'], string> = {
  'chat-retention': 'Chat retention', 'watch-url': 'URL watch', 'run-prompt': 'Run a prompt', reminder: 'One-time reminder',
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

function ScheduleRow({ schedule, targets, busy, edit, showHistory, act }: {
  schedule: DesktopSchedule; targets: ScheduleContext['deliveryTargets']; busy: boolean; edit: () => void; showHistory: () => void; act: (request: Request) => void;
}) {
  const { name, timezone, enabled, lastRunAt, nextRunAt, lastStatus, job } = schedule;
  const once = schedule.timing.kind === 'once';
  const finished = schedule.timing.kind === 'once' && lastRunAt !== null && lastRunAt >= schedule.timing.at;
  const needsEngine = job.handler === 'run-prompt' && !job.input.engine;
  return <article className="difm-schedule-card">
    <h3>{name}</h3>
    <p>{jobLabels[job.handler]} · {repeat(schedule)} · {timezone} · {enabled ? 'Enabled' : finished ? 'Finished' : 'Paused'}</p>
    {schedule.delivery && <p>Delivery · {deliveryLabel(schedule.delivery, targets)}</p>}
    <dl><div><dt>Next run</dt><dd>{when({ at: nextRunAt, timezone })}</dd></div>
      <div><dt>Last result</dt><dd>{lastStatus ? `${lastStatus} · ${when({ at: lastRunAt, timezone })}` : 'No runs yet'}</dd></div></dl>
    {needsEngine && <p>Edit this schedule to choose an engine before resuming it.</p>}
    {schedule.lastSummary && <p>{schedule.lastSummary}</p>}
    <ScheduleActions schedule={schedule} busy={busy} edit={edit} showHistory={showHistory} act={act}
      once={once} finished={finished} needsEngine={needsEngine} />
  </article>;
}

function ScheduleActions({ schedule, busy, edit, showHistory, act, once, finished, needsEngine }: {
  schedule: DesktopSchedule; busy: boolean; edit: () => void; showHistory: () => void; act: (request: Request) => void;
  once: boolean; finished: boolean; needsEngine: boolean;
}) {
  const t = useT();
  const [deleting, setDeleting] = useState(false);
  const { id, name, enabled, lastStatus } = schedule;
  return <><div className="difm-schedule-actions">
      {!once && <button disabled={busy || lastStatus === 'running' || needsEngine} onClick={() => act({ action: 'run', id })}>Run now</button>}
      {!finished && <button disabled={busy} onClick={() => act({ action: 'pause', id, paused: enabled })}>{enabled ? 'Pause' : 'Resume'}</button>}
      <button disabled={busy} onClick={edit}>Edit</button>
      <button onClick={showHistory}>History</button>
      <button disabled={busy} onClick={() => setDeleting(true)}>{t('Move to Trash')}</button>
    </div>
    {deleting && <WorkspaceConfirmation title={t('Move schedule to Trash?')} confirmLabel={t('Move to Trash')} tone="danger"
      body={<p>{t('Move “{name}” and its run history to Trash?', { name })}</p>}
      onCancel={() => setDeleting(false)} onConfirm={() => { setDeleting(false); act({ action: 'delete', id }); }} />}
  </>;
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

function ScheduleHistoryPanel({ bridge, id, name, revision, showAll, retry, acting }: {
  bridge: SchedulesBridge; id?: string; name?: string; revision: number; showAll: () => void; retry: (id: string) => void; acting: boolean;
}) {
  const { selected, error, busy, more } = useScheduleHistory({ bridge, id, revision });
  return <>
    {id && <button onClick={showAll}>Show all run history</button>}
    <History items={selected?.items} title={name ? `Run history · ${name}` : 'Run history'}
      busy={busy || acting} retry={retry} more={selected?.more ? more : undefined} />
    {error && <p role="alert">{error}</p>}
  </>;
}

function BackgroundOptions({ settings, busy, save }: {
  settings: BackgroundPreferences; busy: boolean; save: (value: BackgroundPreferences) => void;
}) {
  return <section className="difm-schedule-card">
    <h2>Background operation</h2>
    <div className="difm-schedule-options">
      <label><input type="checkbox" checked={settings.keepRunning} disabled={busy}
        onChange={(event) => save({ ...settings, keepRunning: event.target.checked })} /> Keep running in the tray or menu bar after closing the window</label>
      <label><input type="checkbox" checked={settings.startAtLogin} disabled={busy || !settings.loginSupported}
        onChange={(event) => save({ ...settings, startAtLogin: event.target.checked })} /> Start Do It For Me at login</label>
    </div>
    {!settings.loginSupported && <p>Start at login is available for installed desktop builds using the default profile.</p>}
  </section>;
}

function SchedulesHeader({ busy, create, error, background, act }: {
  busy: boolean; create: () => void; error: string; background: ScheduleContext['background']; act: (request: Request) => void;
}) {
  const t = useT();
  return <>
    <header><div><h1>{t('Schedules')}</h1><p>{t('Jobs run while DIFM is open. Closing your laptop pauses jobs. Enable the tray or menu bar to keep jobs running after closing the window.')}</p></div>
      <button className="difm-button is-primary" disabled={busy} onClick={create}>{t('New schedule')}</button>
    </header>
    {error && <p role="alert">{error}</p>}
    {background && <BackgroundOptions settings={background} busy={busy}
      save={({ keepRunning, startAtLogin }) => act({ action: 'background', keepRunning, startAtLogin })} />}
  </>;
}

function SchedulesWorkspace({ bridge }: { bridge: SchedulesBridge }) {
  const [historyId, setHistoryId] = useState<string>();
  const { overview, context, error, busy, run, revision } = useSchedulePage({ bridge });
  const { editor, initial, setEditor, close, save } = useEditor({ run });
  const { schedules, proposals } = overview ?? emptyOverview;
  const act = (request: Request) => run({ request });
  return <div className="difm-schedules">
    <SchedulesHeader busy={busy} create={() => setEditor('new')} error={editor ? '' : error} background={context.background} act={act} />
    {editor && <ScheduleEditor key={initial?.id ?? 'new'} initial={initial} context={context} busy={busy} error={error}
      onSave={save} onClose={close} />}
    <Proposals proposals={proposals} context={context} busy={busy} act={act} />
    <section className="difm-schedule-section" aria-label="Saved schedules">
      {overview && !schedules.length && <p>No schedules yet.</p>}
      {schedules.map((schedule) => <ScheduleRow key={schedule.id} schedule={schedule} targets={context.deliveryTargets} busy={busy} act={act}
        edit={() => setEditor(schedule)} showHistory={() => setHistoryId(schedule.id)} />)}
    </section>
    <ChatPins chats={context.chats} busy={busy} pin={(input) => act({ action: 'pin', ...input })} />
    <ScheduleHistoryPanel bridge={bridge} id={historyId} revision={revision} acting={busy} retry={(id) => act({ action: 'retry-delivery', id })}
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

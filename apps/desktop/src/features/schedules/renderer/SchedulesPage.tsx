import { WatchesWorkspace, ScheduleViewTabs } from './WatchesWorkspace.tsx';
import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import type { BackgroundPreferences, DesktopSchedule, DesktopScheduleInput, ScheduleContext, ScheduleOverview, ScheduleProposal, SchedulesBridge } from '../../../contracts/schedules.ts';
import { sectionsFor } from '../../../contracts/workspace-context.ts';
import { IconButton } from '../../../renderer/components/IconButton.tsx';
import { DialogForm, WorkspaceDialog } from '../../../renderer/components/WorkspaceDialog.tsx';
import { usePageTab } from '../../../renderer/hooks/use-page-tab.ts';
import { useFormats } from '../../../renderer/i18n/index.ts';
import { useNotificationParameter } from '../../../renderer/pages/notifications/notification-location.ts';
import { EmptyState, PageHeading } from '../../../renderer/pages/PageLayout.tsx';
import { taskError } from '../../../renderer/pages/tasks/task-query.ts';
import { schedulePageSize } from '../contracts/index.ts';
import { ScheduleNotificationRun } from './ScheduleNotificationRun.tsx';
import { useScheduleHistory } from './history.ts';
import { ScheduleEditor } from './editor.tsx';
import { ChatPins, Proposals, repeat, RunStatus, when } from './panels.tsx';
import './schedules.css';

const emptyContext: ScheduleContext = { templates: [], engines: [], readers: [], chats: [], deliveryTargets: [] };
const tabs = sectionsFor('schedules');
type Request = Parameters<SchedulesBridge['request']>[0];

function useSchedulePage({ bridge, offset }: { bridge: SchedulesBridge; offset: number }) {
  const [overview, setOverview] = useState<ScheduleOverview>();
  const [context, setContext] = useState(emptyContext);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => bridge.onChanged({ listener: () => setRevision((previous) => previous + 1) }), [bridge]);
  useEffect(() => {
    let current = true;
    void bridge.request<ScheduleOverview>({ action: 'list', offset, limit: schedulePageSize })
      .then((value) => { if (current) setOverview(value); })
      .catch((error: unknown) => { if (current) setError(taskError({ error })); });
    return () => { current = false; };
  }, [bridge, offset, revision]);
  useEffect(() => {
    let current = true;
    void bridge.request<ScheduleContext>({ action: 'context' }).then((value) => { if (current) setContext(value); })
      .catch((error: unknown) => { if (current) setError(taskError({ error })); });
    return () => { current = false; };
  }, [bridge, revision]);
  const run = <T,>({ request, done }: { request: Request; done?: (result: T) => void }) => {
    setBusy(true);
    setError('');
    void bridge.request<T>(request).then(done).catch((error: unknown) => setError(taskError({ error }))).finally(() => setBusy(false));
  };
  return { overview, context, error, busy, run, revision };
}

type RowActions = {
  schedule: DesktopSchedule; busy: boolean; edit: () => void; showHistory: () => void; act: (request: Request) => void;
};

function actionAvailability({ timing, enabled, lastStatus, job }: DesktopSchedule, busy: boolean, finished: boolean) {
  const missingEngine = job.handler === 'run-prompt' && !job.input.engine;
  return { canRunNow: timing.kind !== 'once', canPause: !finished, cannotRun: busy || lastStatus === 'running' || missingEngine,
    cannotToggle: busy || (!enabled && missingEngine) };
}

function ScheduleActions({ schedule, busy, edit, showHistory, act, finished }: RowActions & { finished: boolean }) {
  const t = useT();
  const { id, name, enabled } = schedule;
  const [deleting, setDeleting] = useState(false);
  const { canRunNow, canPause, cannotRun, cannotToggle } = actionAvailability(schedule, busy, finished);
  const pauseIcon = enabled ? 'pause-line' : 'play-circle-line';
  const pauseLabel = t(enabled ? 'Pause' : 'Resume');
  return <><div className="difm-schedule-actions">
      {canRunNow && <IconButton label={t('Run now')} icon="play-line" disabled={cannotRun} onClick={() => act({ action: 'run', id })} />}
      {canPause && <IconButton label={pauseLabel} icon={pauseIcon} disabled={cannotToggle} onClick={() => act({ action: 'pause', id, paused: enabled })} />}
      <IconButton label={t('Edit schedule')} icon="edit-line" disabled={busy} onClick={edit} />
      <IconButton label={t('Show schedule history')} icon="history-line" onClick={showHistory} />
      <IconButton label={t('Move to Trash')} icon="delete-bin-line" disabled={busy} onClick={() => setDeleting(true)} />
    </div>
    {deleting && <WorkspaceDialog title={t('Move schedule to Trash?')} size="small" iconClose onClose={() => setDeleting(false)}>
      <DialogForm onSubmit={(event) => { event.preventDefault(); setDeleting(false); act({ action: 'delete', id }); }}
        actions={<button className="difm-button is-primary" type="submit">{t('Move to Trash')}</button>}>
        <p>{t('Move “{name}” and its run history to Trash?', { name })}</p>
      </DialogForm>
    </WorkspaceDialog>}
  </>;
}

function ScheduleRow(props: RowActions) {
  const { t, locale } = useFormats();
  const { name, timezone, enabled, lastRunAt, nextRunAt, lastStatus } = props.schedule;
  const finished = props.schedule.timing.kind === 'once' && lastRunAt !== null && lastRunAt >= props.schedule.timing.at;
  const timing = repeat(locale, t, props.schedule, true);
  const next = nextRunAt === null ? '—' : new Intl.DateTimeFormat(locale, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: timezone,
  }).format(nextRunAt);
  return <li className="difm-schedule-row">
    <strong className="difm-schedule-ellipsis" title={name}>{name}</strong>
    <span className="difm-schedule-ellipsis difm-schedule-timing" title={`${timing} · ${timezone}`}>{timing}</span>
    <span className="difm-schedule-ellipsis difm-schedule-next" title={when(locale, { at: nextRunAt, timezone })}>{next}</span>
    {lastStatus === 'interrupted' || lastStatus === 'running' ? <RunStatus status={lastStatus} />
      : <span className="difm-schedule-badge">{t(enabled ? 'Enabled' : finished ? 'Finished' : 'Paused')}</span>}
    <ScheduleActions {...props} finished={finished} />
  </li>;
}

function PageArrows({ label, previous, next }: { label: string; previous?: () => void; next?: () => void }) {
  const t = useT();
  return <div className="difm-schedule-pagination">
    <span role="status">{label}</span>
    <IconButton label={t('Previous page')} icon="arrow-left-s-line" disabled={!previous} onClick={previous} />
    <IconButton label={t('Next page')} icon="arrow-right-s-line" disabled={!next} onClick={next} />
  </div>;
}

function ScheduleList({ overview, offset, setOffset, ...row }: {
  overview: ScheduleOverview | undefined; offset: number; setOffset: (offset: number) => void; busy: boolean;
  edit: (schedule: DesktopSchedule) => void; showHistory: (schedule: DesktopSchedule) => void; act: (request: Request) => void;
}) {
  const { t, number } = useFormats();
  if (!overview) return <p role="status">{t('Loading schedules…')}</p>;
  const { schedules, total = schedules.length } = overview;
  if (!total) return <EmptyState title={t('No schedules yet.')} />;
  return <section className="difm-schedule-list" aria-label={t('Saved schedules')}>
    <div className="difm-schedule-row difm-schedule-columns" aria-hidden="true">
      <span>{t('Name')}</span><span>{t('Repeat')}</span><span className="difm-schedule-next">{t('Next run')}</span><span>{t('Status')}</span><span />
    </div>
    <ul className="difm-schedule-rows">
      {schedules.map((schedule) => <ScheduleRow key={schedule.id} {...row} schedule={schedule}
        edit={() => row.edit(schedule)} showHistory={() => row.showHistory(schedule)} />)}
    </ul>
    <PageArrows label={t('{first}–{last} of {total}', {
      first: number(Math.min(offset + 1, total)), last: number(Math.min(offset + schedulePageSize, total)), total: number(total),
    })}
    previous={offset > 0 ? () => setOffset(offset - schedulePageSize) : undefined}
    next={offset + schedulePageSize < total ? () => setOffset(offset + schedulePageSize) : undefined} />
  </section>;
}

function HistoryRows({ page, open }: { page: NonNullable<ReturnType<typeof useScheduleHistory>['page']>; open: (cursor: number) => void }) {
  const { t, locale } = useFormats();
  if (!page.length) return <p>{t('No runs recorded.')}</p>;
  return <ol className="difm-schedule-rows" aria-label={t('Run history')}>
    {page.map((run) => <li key={run.id}>
      <button type="button" className="difm-schedule-history-row" onClick={() => open(run.cursor)}>
        <span className="difm-schedule-ellipsis" title={`${run.scheduleName} · ${when(locale, { at: run.startedAt })}`}>{run.scheduleName}</span>
        <RunStatus status={run.status} />
      </button>
    </li>)}
  </ol>;
}

function ScheduleHistoryPanel({ bridge, filter, revision, showAll, open }: {
  bridge: SchedulesBridge; filter?: { id: string; name: string }; revision: number; showAll: () => void; open: (cursor: number) => void;
}) {
  const { t, number } = useFormats();
  const [cursors, setCursors] = useState<number[]>([]);
  const { page, error, next } = useScheduleHistory({ bridge, id: filter?.id, revision, before: cursors.at(-1) });
  return <div className="difm-schedule-section">
    {filter && <div className="difm-schedule-filter-heading">
      <strong className="difm-schedule-ellipsis" title={filter.name}>{filter.name}</strong>
      <IconButton label={t('Show all run history')} icon="filter-off-line" onClick={showAll} />
    </div>}
    {error ? <p role="alert">{t(error)}</p> : page ? <HistoryRows page={page} open={open} /> : <p role="status">{t('Loading run history…')}</p>}
    {(next !== undefined || cursors.length > 0) && <PageArrows label={t('Page {page}', { page: number(cursors.length + 1) })}
      previous={cursors.length > 0 ? () => setCursors(cursors.slice(0, -1)) : undefined}
      next={next === undefined ? undefined : () => setCursors([...cursors, next])} />}
  </div>;
}

function BackgroundOptions({ settings, busy, save }: {
  settings: BackgroundPreferences | undefined; busy: boolean; save: (value: BackgroundPreferences) => void;
}) {
  const t = useT();
  return <section className="difm-schedule-section">
    <h2>{t('Background operation')}</h2>
    {settings ? <div className="difm-schedule-options">
      <label><input type="checkbox" checked={settings.keepRunning} disabled={busy}
        onChange={(event) => save({ ...settings, keepRunning: event.target.checked })} /> {t('Keep running after the window closes')}</label>
      <label><input type="checkbox" checked={settings.startAtLogin} disabled={busy || !settings.loginSupported}
        onChange={(event) => save({ ...settings, startAtLogin: event.target.checked })} /> {t('Start Do It For Me at login')}</label>
      {!settings.loginSupported && <small>{t('Start at login is available for installed desktop builds using the default profile.')}</small>}
    </div> : <p>{t('Background preferences are available in the desktop app.')}</p>}
  </section>;
}

function useScheduleWorkspace({ bridge }: { bridge: SchedulesBridge }) {
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState<{ id: string; name: string }>();
  const page = useSchedulePage({ bridge, offset });
  const { tab, onTabChange } = usePageTab({ route: 'schedules', ids: tabs, fallback: 'history' });
  const total = page.overview?.total;
  useEffect(() => {
    if (total !== undefined && offset > 0 && offset >= total) setOffset(Math.max(0, offset - schedulePageSize));
  }, [total, offset]);
  return { ...page, offset, setOffset, filter, setFilter, tab, onTabChange };
}

function ScheduleSidebar({ bridge, workspace, act }: {
  bridge: SchedulesBridge; workspace: ReturnType<typeof useScheduleWorkspace>; act: (request: Request) => void;
}) {
  const t = useT();
  const { tab, filter, setFilter, revision, context, busy, run } = workspace;
  const open = (cursor: number) => run<{ path: string }>({
    request: { action: 'open-run', cursor }, done: ({ path }) => { location.hash = path; },
  });
  return <aside className="difm-schedule-sidebar" aria-label={t('Schedule details')}>
    <nav className="difm-schedule-tabs" aria-label={t('Schedule details')}>
      <a href="#/schedules?tab=history" aria-current={tab === 'history' ? 'page' : undefined}>{t('Run history')}</a>
      <a href="#/schedules?tab=settings" aria-current={tab === 'settings' ? 'page' : undefined}>{t('Settings')}</a>
    </nav>
    {tab === 'history' ? <ScheduleHistoryPanel key={filter?.id ?? 'all'} bridge={bridge} filter={filter} revision={revision}
      showAll={() => setFilter(undefined)} open={open} /> :
      <div className="difm-schedule-section">
        <BackgroundOptions settings={context.background} busy={busy}
          save={({ keepRunning, startAtLogin }) => act({ action: 'background', keepRunning, startAtLogin })} />
        <ChatPins chats={context.chats} busy={busy} pin={(input) => act({ action: 'pin', ...input })} />
      </div>}
  </aside>;
}

function reviewScheduleProposal(run: ReturnType<typeof useSchedulePage>['run']) {
  return (id: string, show: (proposal: ScheduleProposal) => void) => run<ScheduleOverview>({
    request: { action: 'list', limit: 1 },
    done: ({ proposals }) => {
      const proposal = proposals.find((item) => item.id === id);
      if (!proposal) throw new Error('This schedule proposal expired.');
      show(proposal);
    },
  });
}

function SchedulesWorkspace({ bridge }: { bridge: SchedulesBridge }) {
  const { t, locale } = useFormats();
  const [editor, setEditor] = useState<DesktopSchedule | 'new'>();
  const workspace = useScheduleWorkspace({ bridge });
  const { overview, context, error, busy, run, offset, setOffset, setFilter, onTabChange } = workspace;
  const initial = editor === 'new' ? undefined : editor;
  const close = () => setEditor(undefined);
  const act = (request: Request) => run({ request });
  const save = (input: DesktopScheduleInput) => run({ request: { action: 'save', id: initial?.id, input }, done: close });

  return <div className="difm-schedules" lang={locale}>
    <PageHeading title={t('Schedules')} description={t('Schedules pause when DIFM quits.')}
      actions={<IconButton label={t('New schedule')} icon="add-line" className="difm-button is-primary"
        disabled={busy} onClick={() => setEditor('new')} />} />
    {error && !editor && <p role="alert">{t(error)}</p>}
    {editor && <ScheduleEditor key={initial?.id ?? 'new'} initial={initial} context={context} busy={busy} error={error} onSave={save} onClose={close} />}
    <ScheduleViewTabs watches={false} />
    <div className="difm-schedules-layout">
      <div className="difm-schedule-section">
        <Proposals proposals={overview?.proposals ?? []} context={context} busy={busy} act={act} review={reviewScheduleProposal(run)} />
        <ScheduleList overview={overview} offset={offset} setOffset={setOffset} busy={busy} act={act} edit={setEditor}
          showHistory={({ id, name }) => { setFilter({ id, name }); onTabChange('history'); }} />
      </div>
      <ScheduleSidebar bridge={bridge} workspace={workspace} act={act} />
    </div>
  </div>;
}

export default function SchedulesPage({ bridge }: { bridge: SchedulesBridge }) {
  const { tab } = usePageTab({ route: 'schedules', ids: tabs, fallback: 'history' });
  const cursor = Number(useNotificationParameter({ key: 'run' }));
  if (Number.isSafeInteger(cursor) && cursor > 0 && cursor < Number.MAX_SAFE_INTEGER) {
    return <ScheduleNotificationRun key={cursor} bridge={bridge} cursor={cursor} />;
  }
  return tab === 'watches' ? <WatchesWorkspace bridge={bridge} /> : <SchedulesWorkspace bridge={bridge} />;
}

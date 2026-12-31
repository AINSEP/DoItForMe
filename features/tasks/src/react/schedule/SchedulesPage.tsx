import { openRoute } from '@difm/contracts/route-location';
import { operationError } from '@difm/contracts';
import type { EventLinksUiBridge } from '../../core/event-links/settings.ts';
import { EventLinksPanel } from './EventLinksPanel.tsx';
import { HeaderActionsMenu, type HeaderMenuAction } from '@jini-ai/ui';
import '@jini-ai/ui/styles/header-actions-menu.css';
import type { TaskUi } from '../ui.ts';
import { WatchesWorkspace, ScheduleViewTabs } from './WatchesWorkspace.tsx';
import { useEffect, useState } from 'react';
import type { DesktopSchedule, DesktopScheduleInput, RecipeCatalogEntry, RecipePreview, ScheduleContext, ScheduleOverview, ScheduleProposal, SchedulesBridge } from '@difm/contracts';
import { defaultBrowserAccess, sectionsFor } from '@difm/contracts';
import { schedulePageSize, type BackgroundPreferences } from '@difm/contracts';
import { ScheduleNotificationRun } from './ScheduleNotificationRun.tsx';
import { useScheduleHistory } from './history.ts';
import { RecipePicker, RecipeTag, savedRecipeTitle } from './RecipePicker.tsx';
import { ScheduleEditor } from './editor.tsx';
import { ScheduleApprovals } from './ScheduleApprovals.tsx';
import { ChatPins, Proposals, RunStatus } from './panels.tsx';
import { repeat, when } from './timing-text.ts';
import './schedules.css';

const emptyContext: ScheduleContext = { templates: [], engines: [], readers: [], chats: [], deliveryTargets: [] };
const tabs = sectionsFor('schedules');
type Request = Parameters<SchedulesBridge['request']>[0];

function useSchedulePage({ ui, bridge, offset }: { bridge: SchedulesBridge; offset: number } & { ui: TaskUi }) {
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
      .catch((error: unknown) => { if (current) setError(operationError({ error, fallback: 'The task operation could not finish.' })); });
    return () => { current = false; };
  }, [bridge, offset, revision]);
  useEffect(() => {
    let current = true;
    void bridge.request<ScheduleContext>({ action: 'context' }).then((value) => { if (current) setContext(value); })
      .catch((error: unknown) => { if (current) setError(operationError({ error, fallback: 'The task operation could not finish.' })); });
    return () => { current = false; };
  }, [bridge, revision]);
  const run = <T,>({ request, done }: { request: Request; done?: (result: T) => void }) => {
    setBusy(true);
    setError('');
    void ui.requestSchedule<T>(bridge, request).then(done).catch((error: unknown) => setError(operationError({ error, fallback: 'The task operation could not finish.' }))).finally(() => setBusy(false));
  };
  const retry = () => { setError(''); setRevision((previous) => previous + 1); };
  return { overview, context, error, busy, run, revision, retry };
}

type RowActions = {
  schedule: DesktopSchedule; recipeTitles?: ScheduleContext['recipeTitles']; busy: boolean; edit: () => void; showHistory: () => void; act: (request: Request) => void;
};

function actionAvailability({ timing, enabled, lastStatus, job }: DesktopSchedule, busy: boolean, finished: boolean) {
  const missingEngine = job.handler === 'run-prompt' && !job.input.engine;
  return { canRunNow: timing.kind !== 'once' || (job.handler === 'run-prompt' && enabled && !finished), canPause: !finished, cannotRun: busy || lastStatus === 'running' || missingEngine,
    cannotToggle: busy || (!enabled && missingEngine) };
}

/** The same row actions as the icon buttons, for a list too narrow to show them. */
function rowMenu(t: ReturnType<TaskUi['useT']>, row: {
  busy: boolean; canPause: boolean; cannotToggle: boolean; enabled: boolean; access: ReturnType<typeof browserAccessControl>;
  toggle: () => void; edit: () => void; showHistory: () => void; trash: () => void;
}): HeaderMenuAction[] {
  const items: HeaderMenuAction[] = [];
  if (row.canPause) items.push({ id: 'pause', label: t(row.enabled ? 'Pause' : 'Resume'), icon: row.enabled ? 'stop' : 'play', disabled: row.cannotToggle, onClick: row.toggle });
  if (row.access.change) items.push({ id: 'access', label: t('Change browser access'), icon: 'lock', disabled: row.access.disabled, onClick: row.access.change });
  items.push({ id: 'edit', label: t('Edit schedule'), icon: 'edit', disabled: row.busy, onClick: row.edit },
    { id: 'history', label: t('Show schedule history'), icon: 'history', onClick: row.showHistory },
    { id: 'trash', label: t('Move to Trash'), icon: 'trash', disabled: row.busy, onClick: row.trash });
  return items;
}

function ScheduleActions({ ui, schedule, busy, edit, showHistory, act, finished }: RowActions & { finished: boolean } & { ui: TaskUi }) {
  const { DialogForm, IconButton, WorkspaceDialog, useT, useTaskAction } = ui;
  const t = useT();
  const { id, name, enabled } = schedule;
  const [deleting, setDeleting] = useState(false);
  const { canRunNow, canPause, cannotRun, cannotToggle } = actionAvailability(schedule, busy, finished);
  const pauseIcon = enabled ? 'pause-line' : 'play-circle-line';
  const pauseLabel = t(enabled ? 'Pause' : 'Resume');
  const access = browserAccessControl({ ui, action: useTaskAction(), schedule, busy });
  const toggle = () => act({ action: 'pause', id, paused: enabled });
  const menu = rowMenu(t, { busy, canPause, cannotToggle, enabled, access, toggle, edit, showHistory, trash: () => setDeleting(true) });
  return <><div className="difm-schedule-actions">
      {canRunNow && <IconButton label={t('Run now')} icon="play-line" disabled={cannotRun} onClick={() => act({ action: 'run', id })} />}
      <span className="difm-schedule-secondary">
        {canPause && <IconButton label={pauseLabel} icon={pauseIcon} disabled={cannotToggle} onClick={toggle} />}
        {access.change && <IconButton label={t('Change browser access')} icon="shield-line" disabled={access.disabled} onClick={access.change} />}
        <IconButton label={t('Edit schedule')} icon="edit-line" disabled={busy} onClick={edit} />
        <IconButton label={t('Show schedule history')} icon="history-line" onClick={showHistory} />
        <IconButton label={t('Move to Trash')} icon="delete-bin-line" disabled={busy} onClick={() => setDeleting(true)} />
      </span>
      <span className="difm-schedule-menu"><HeaderActionsMenu label={t('Actions for {name}', { name })} groups={[menu]} /></span>
      {access.error && <span role="alert">{t(access.error)}</span>}
    </div>
    {deleting && <WorkspaceDialog title={t('Move schedule to Trash?')} size="small" iconClose onClose={() => setDeleting(false)}>
      <DialogForm onSubmit={(event) => { event.preventDefault(); setDeleting(false); act({ action: 'delete', id }); }}
        actions={<button className="difm-button is-primary" type="submit">{t('Move to Trash')}</button>}>
        <p>{t('Move “{name}” and its run history to Trash?', { name })}</p>
      </DialogForm>
    </WorkspaceDialog>}
  </>;
}

/** `change` is set only for a saved recipe that runs a prompt, the one kind with a browser-access choice. */
function browserAccessControl({ ui, action, schedule, busy }: {
  ui: TaskUi; action: ReturnType<TaskUi['useTaskAction']>; schedule: DesktopSchedule; busy: boolean;
}) {
  const { job, recipe, id } = schedule;
  if (!recipe || job.handler !== 'run-prompt') return { disabled: true, error: action.error };
  const browserAccess = job.input.browserAccess ?? defaultBrowserAccess;
  const change = () => action.run({ work: async () => { await ui.invoke('work.setBrowserAccess', { kind: 'schedule', id, browserAccess }); } });
  return { change, disabled: busy || action.busy, error: action.error };
}

function ScheduleRow({ ui, ...props }: RowActions & { ui: TaskUi }) {
  const { useFormats } = ui;
  const { t, locale } = useFormats();
  const { name, timezone, enabled, lastRunAt, nextRunAt, lastStatus } = props.schedule;
  const finished = props.schedule.timing.kind === 'once' && lastRunAt !== null && nextRunAt === null;
  const timing = repeat(locale, t, props.schedule, true);
  const next = nextRunAt === null ? '—' : new Intl.DateTimeFormat(locale, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: timezone,
  }).format(nextRunAt);
  return <li className="difm-schedule-row">
    <div className="difm-schedule-ellipsis"><strong title={name}>{name}</strong>
      {props.schedule.recipe && <RecipeTag t={t} title={savedRecipeTitle(props.schedule.recipe, props.recipeTitles)} />}</div>
    <span className="difm-schedule-ellipsis difm-schedule-timing" title={`${timing} · ${timezone}`}>{timing}</span>
    <span className="difm-schedule-ellipsis difm-schedule-next" title={when(locale, { at: nextRunAt, timezone })}>{next}</span>
    {lastStatus === 'interrupted' || lastStatus === 'running' ? <RunStatus ui={ui} status={lastStatus} />
      : <span className="difm-schedule-badge">{t(enabled ? 'Enabled' : finished ? 'Finished' : 'Paused')}</span>}
    <ScheduleActions ui={ui} {...props} finished={finished} />
  </li>;
}

function PageArrows({ ui, label, previous, next }: { label: string; previous?: () => void; next?: () => void } & { ui: TaskUi }) {
  const { IconButton, useT } = ui;
  const t = useT();
  return <div className="difm-schedule-pagination">
    <span role="status">{label}</span>
    <IconButton label={t('Previous page')} icon="arrow-left-s-line" disabled={!previous} onClick={previous} />
    <IconButton label={t('Next page')} icon="arrow-right-s-line" disabled={!next} onClick={next} />
  </div>;
}

function ScheduleList({ ui, overview, failed, retry, offset, setOffset, ...row }: {
  failed: boolean; retry: () => void;
  recipeTitles?: ScheduleContext['recipeTitles']; overview: ScheduleOverview | undefined; offset: number; setOffset: (offset: number) => void; busy: boolean;
  edit: (schedule: DesktopSchedule) => void; showHistory: (schedule: DesktopSchedule) => void; act: (request: Request) => void;
} & { ui: TaskUi }) {
  const { EmptyState, useFormats } = ui;
  const { t, number } = useFormats();
  if (!overview) return failed ? <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button>
    : <p role="status">{t('Loading schedules…')}</p>;
  const { schedules, total = schedules.length } = overview;
  if (!total) return <EmptyState title={t('No schedules yet.')} hint={t('Choose New schedule, or start from a recipe.')} />;
  return <section className="difm-schedule-list" aria-label={t('Saved schedules')}>
    <div className="difm-schedule-row difm-schedule-columns" aria-hidden="true">
      <span>{t('Name')}</span><span>{t('Repeat')}</span><span className="difm-schedule-next">{t('Next run')}</span><span>{t('Status')}</span><span />
    </div>
    <ul className="difm-schedule-rows">
      {schedules.map((schedule) => <ScheduleRow ui={ui} key={schedule.id} {...row} schedule={schedule}
        edit={() => row.edit(schedule)} showHistory={() => row.showHistory(schedule)} />)}
    </ul>
    <PageArrows ui={ui} label={t('{first}–{last} of {total}', {
      first: number(Math.min(offset + 1, total)), last: number(Math.min(offset + schedulePageSize, total)), total: number(total),
    })}
    previous={offset > 0 ? () => setOffset(offset - schedulePageSize) : undefined}
    next={offset + schedulePageSize < total ? () => setOffset(offset + schedulePageSize) : undefined} />
  </section>;
}

function HistoryRows({ ui, page, open }: { page: NonNullable<ReturnType<typeof useScheduleHistory>['page']>; open: (cursor: number) => void } & { ui: TaskUi }) {
  const { useFormats } = ui;
  const { t, locale } = useFormats();
  if (!page.length) return <p>{t('No runs recorded.')}</p>;
  return <ol className="difm-schedule-rows" aria-label={t('Run history')}>
    {page.map((run) => <li key={run.id}>
      <button type="button" className="difm-schedule-history-row" onClick={() => open(run.cursor)}>
        <span className="difm-schedule-ellipsis" title={`${run.scheduleName} · ${when(locale, { at: run.startedAt })}`}>{run.scheduleName}</span>
        <RunStatus ui={ui} status={run.status} />
      </button>
    </li>)}
  </ol>;
}

function ScheduleHistoryPanel({ ui, useScheduleHistoryHook = useScheduleHistory, bridge, filter, revision, showAll, open }: {
  bridge: SchedulesBridge; filter?: { id: string; name: string }; revision: number; showAll: () => void; open: (cursor: number) => void;
} & { ui: TaskUi; useScheduleHistoryHook?: typeof useScheduleHistory }) {
  const { IconButton, useFormats } = ui;
  const { t, number } = useFormats();
  const [cursors, setCursors] = useState<number[]>([]);
  const { page, error, next } = useScheduleHistoryHook({ bridge, id: filter?.id, revision, before: cursors.at(-1) });
  return <div className="difm-schedule-section">
    {filter && <div className="difm-schedule-filter-heading">
      <strong className="difm-schedule-ellipsis" title={filter.name}>{filter.name}</strong>
      <IconButton label={t('Show all run history')} icon="filter-off-line" onClick={showAll} />
    </div>}
    {error ? <p role="alert">{t(error)}</p> : page ? <HistoryRows ui={ui} page={page} open={open} /> : <p role="status">{t('Loading run history…')}</p>}
    {(next !== undefined || cursors.length > 0) && <PageArrows ui={ui} label={t('Page {page}', { page: number(cursors.length + 1) })}
      previous={cursors.length > 0 ? () => setCursors(cursors.slice(0, -1)) : undefined}
      next={next === undefined ? undefined : () => setCursors([...cursors, next])} />}
  </div>;
}

function BackgroundOptions({ ui, settings, busy, save }: {
  settings: BackgroundPreferences | undefined; busy: boolean; save: (value: BackgroundPreferences) => void;
} & { ui: TaskUi }) {
  const { useT } = ui;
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

function useScheduleWorkspace({ ui, bridge }: { bridge: SchedulesBridge } & { ui: TaskUi }) {
  const { usePageTab } = ui;
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState<{ id: string; name: string }>();
  const page = useSchedulePage({ ui, bridge, offset });
  const { tab, onTabChange } = usePageTab({ route: 'schedules', ids: tabs, fallback: 'history' });
  const total = page.overview?.total;
  useEffect(() => {
    if (total !== undefined && offset > 0 && offset >= total) setOffset(Math.max(0, offset - schedulePageSize));
  }, [total, offset]);
  return { ...page, offset, setOffset, filter, setFilter, tab, onTabChange };
}

function ScheduleSidebar({ ui, bridge, workspace, act }: {
  bridge: SchedulesBridge; workspace: ReturnType<typeof useScheduleWorkspace>; act: (request: Request) => void;
} & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  const { tab, filter, setFilter, revision, context, busy, run } = workspace;
  const open = (cursor: number) => run<{ path: string }>({
    request: { action: 'open-run', cursor }, done: ({ path }) => { openRoute(path); },
  });
  return <aside className="difm-schedule-sidebar" aria-label={t('Schedule details')}>
    <nav className="difm-tab-bar" aria-label={t('Schedule details')}>
      <a href="/schedules?tab=history" aria-current={tab === 'history' ? 'page' : undefined}>{t('Run history')}</a>
      <a href="/schedules?tab=settings" aria-current={tab === 'settings' ? 'page' : undefined}>{t('Settings')}</a>
    </nav>
    {tab === 'history' ? <ScheduleHistoryPanel ui={ui} key={filter?.id ?? 'all'} bridge={bridge} filter={filter} revision={revision}
      showAll={() => setFilter(undefined)} open={open} /> :
      <div className="difm-schedule-section">
        <BackgroundOptions ui={ui} settings={context.background} busy={busy}
          save={({ keepRunning, startAtLogin }) => act({ action: 'background', keepRunning, startAtLogin })} />
        <ChatPins ui={ui} chats={context.chats} busy={busy} pin={(input) => act({ action: 'pin', ...input })} />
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

function useRecipePicker(run: ReturnType<typeof useSchedulePage>['run']) {
  const [entries, setEntries] = useState<RecipeCatalogEntry[]>();
  const close = () => setEntries(undefined);
  return { entries, close,
    open: () => run<RecipeCatalogEntry[]>({ request: { action: 'recipes', includeDisabled: true }, done: setEntries }),
    preview: (recipeId: string, values: import('@difm/contracts').RecipeValues) =>
      run<RecipePreview>({ request: { action: 'previewRecipe', recipeId, values }, done: close }),
  };
}

function WorkspaceRecipePicker({ ui, picker, context, error, busy }: {
  ui: TaskUi; picker: ReturnType<typeof useRecipePicker>; context: ScheduleContext; error: string; busy: boolean;
}) {
  if (!picker.entries) return null;
  return <RecipePicker ui={ui} entries={picker.entries} busy={busy} error={error}
    timeZone={context.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone} close={picker.close} preview={picker.preview} />;
}

function ScheduleWorkspaceError({ ui, error, visible }: { ui: TaskUi; error: string; visible: boolean }) {
  const t = ui.useT();
  return visible && error ? <p role="alert">{t(error)}</p> : null;
}

/** Only a saved prompt schedule runs an engine that can ask for approval. */
function editorApprovals({ ui, bridge, initial, busy }: { ui: TaskUi; bridge: SchedulesBridge; initial?: DesktopSchedule; busy: boolean }) {
  return initial?.job.handler === 'run-prompt' && <ScheduleApprovals ui={ui} bridge={bridge} id={initial.id} disabled={busy} />;
}

function SchedulesWorkspace({ ui, useScheduleWorkspaceHook = useScheduleWorkspace, useRecipePickerHook = useRecipePicker, bridge }: { bridge: SchedulesBridge } & {
  ui: TaskUi; useScheduleWorkspaceHook?: typeof useScheduleWorkspace; useRecipePickerHook?: typeof useRecipePicker;
}) {
  const { IconButton, PageHeading, useFormats } = ui;
  const { t, locale } = useFormats();
  const [editor, setEditor] = useState<DesktopSchedule | 'new'>();
  const workspace = useScheduleWorkspaceHook({ ui, bridge });
  const { overview, context, error, busy, run, offset, setOffset, setFilter, onTabChange } = workspace;
  const picker = useRecipePickerHook(run);
  const initial = editor === 'new' ? undefined : editor;
  const close = () => setEditor(undefined);
  const act = (request: Request) => run({ request });
  const save = (input: DesktopScheduleInput) => run({ request: { action: 'save', id: initial?.id, input }, done: close });

  return <div className="difm-schedules" lang={locale}>
    <PageHeading title={t('Scheduled Jobs')} description={t('Schedules pause when Do It For Me quits.')}
      actions={<><IconButton label={t('From a recipe')} icon="magic-line" aria-disabled={busy} onClick={() => { if (!busy) picker.open(); }} />
        <IconButton label={t('New schedule')} icon="add-line" className="difm-button is-primary"
          disabled={busy} onClick={() => setEditor('new')} /></>} />
    <WorkspaceRecipePicker ui={ui} picker={picker} context={context} error={error} busy={busy} />
    <ScheduleWorkspaceError ui={ui} error={error} visible={!picker.entries && !editor} />
    {editor && <ScheduleEditor ui={ui} key={initial?.id ?? 'new'} initial={initial} context={context} busy={busy} error={error} onSave={save} onClose={close}
      approvals={editorApprovals({ ui, bridge, initial, busy })} />}
    <ScheduleViewTabs ui={ui} watches={false} />
    <div className="difm-schedules-layout">
      <div className="difm-schedule-section">
        <Proposals ui={ui} proposals={overview?.proposals ?? []} context={context} busy={busy} act={act} review={reviewScheduleProposal(run)} />
        <ScheduleList ui={ui} recipeTitles={context.recipeTitles} overview={overview} failed={error !== ''} retry={workspace.retry} offset={offset} setOffset={setOffset} busy={busy} act={act} edit={setEditor}
          showHistory={({ id, name }) => { setFilter({ id, name }); onTabChange('history'); }} />
      </div>
      <ScheduleSidebar ui={ui} bridge={bridge} workspace={workspace} act={act} />
    </div>
  </div>;
}

export default function SchedulesPage({ ui, bridge, eventLinks }: { bridge: SchedulesBridge; eventLinks?: EventLinksUiBridge } & { ui: TaskUi }) {
  const { useNotificationParameter, usePageTab } = ui;
  const { tab } = usePageTab({ route: 'schedules', ids: tabs, fallback: 'history' });
  const cursor = Number(useNotificationParameter({ key: 'run' }));
  if (Number.isSafeInteger(cursor) && cursor > 0 && cursor < Number.MAX_SAFE_INTEGER) {
    return <ScheduleNotificationRun ui={ui} key={cursor} bridge={bridge} cursor={cursor} />;
  }
  if (tab === 'watches') return <WatchesWorkspace ui={ui} bridge={bridge} />;
  return <><SchedulesWorkspace ui={ui} bridge={bridge} />
    {eventLinks && <EventLinksPanel ui={ui} bridge={eventLinks} changes={bridge} />}
  </>;
}

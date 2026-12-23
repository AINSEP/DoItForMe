import { operationError } from '@difm/contracts';
import type { TaskUi } from '../ui.ts';
import { useEffect, useState } from 'react';
import type { FeedWatchSchedule, SchedulesBridge, WatchList } from '@difm/contracts';
import { createWatch, watchIntervals, type NewWatch } from '@difm/contracts';
import { useScheduleHistory } from './history.ts';
import { RunStatus } from './panels.tsx';
import { when } from './timing-text.ts';

const pageSize = 20;

export function ScheduleViewTabs({ ui, watches }: { watches: boolean } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <nav className="difm-tab-bar" aria-label={t('Schedule views')}>
    <a href="#/schedules" aria-current={!watches ? 'page' : undefined}>{t('Schedules')}</a>
    <a href="#/schedules?tab=watches" aria-current={watches ? 'page' : undefined}>{t('Watches')}</a>
  </nav>;
}

function parseForm(form: HTMLFormElement, initial?: FeedWatchSchedule) {
  const data = new FormData(form);
  const value = (key: string) => String(data.get(key) ?? '').trim();
  return createWatch.safeParse({
    url: value('url'), name: value('name') || undefined, everyMinutes: Number(value('everyMinutes')),
    keywords: value('keywords').split(',').map((part) => part.trim()).filter(Boolean),
    fallbackUrls: value('fallbackUrls').split(/\r?\n/u).map((part) => part.trim()).filter(Boolean),
    severity: value('severity'), top: initial?.job.input.top, runNow: data.has('runNow'),
  });
}

function WatchOptions({ ui, initial }: { initial?: FeedWatchSchedule } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  const fallback = initial?.job.input.fallbackUrls ?? [];
  return <details className="difm-schedule-wide difm-watch-options" open={fallback.length > 0}>
      <summary>{t('More options')}</summary>
      <label>{t('Name (optional)')}<input name="name" maxLength={120} defaultValue={initial?.name} /></label>
      <label>{t('Fallback URLs (optional)')}
        <textarea name="fallbackUrls" rows={2} defaultValue={fallback.join('\n')} />
        <small>{t('One URL per line, in the order to try them.')}</small>
      </label>
    </details>;
}

function WatchFields({ ui, initial }: { initial?: FeedWatchSchedule } & { ui: TaskUi }) {
  const { useFormats } = ui;
  const { t, number } = useFormats();
  const source = initial?.job.input;
  return <>
    <label className="difm-schedule-wide">{t('Feed or page URL')}
      <input name="url" type="url" required maxLength={2048} defaultValue={source?.url} data-jini-autofocus="" />
    </label>
    <label>{t('Check every')}
      <select name="everyMinutes" defaultValue={source?.everyMinutes ?? 30}>
        {watchIntervals.map((minutes) => <option key={minutes} value={minutes}>
          {number(minutes < 60 ? minutes : minutes / 60, { style: 'unit', unit: minutes < 60 ? 'minute' : 'hour', unitDisplay: 'long' })}
        </option>)}
      </select>
    </label>
    <label>{t('Notification severity')}
      <select name="severity" defaultValue={initial?.severity === 'high' ? 'urgent' : 'normal'}>
        <option value="normal">{t('Normal')}</option><option value="urgent">{t('Urgent')}</option>
      </select>
    </label>
    <label className="difm-schedule-wide">{t('Keywords (optional)')}
      <input name="keywords" defaultValue={source?.keywords?.join(', ')} />
      <small>{t('Separate with commas. A post can match any keyword.')}</small>
    </label>
    {!initial && <div className="difm-schedule-options">
      <label><input name="runNow" type="checkbox" />{t('Run now and notify me about current posts')}</label>
    </div>}
    <WatchOptions ui={ui} initial={initial} />
  </>;
}

function WatchDialog({ ui, initial, onClose }: { initial?: FeedWatchSchedule; onClose: (runError?: string) => void } & { ui: TaskUi }) {
  const { DialogForm, WorkspaceDialog, invoke, taskError, useT } = ui;
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async ({ runNow, ...input }: NewWatch & { runNow?: boolean }) => {
    setBusy(true);
    setError('');
    try {
      if (initial) {
        await invoke('watch.update', { ...input, id: initial.id });
        onClose();
      } else {
        const result = await invoke('watch.create', { ...input, runNow });
        onClose(result?.runError);
      }
    } catch (error) { setError(operationError({ error, fallback: 'The task operation could not finish.' })); }
    finally { setBusy(false); }
  };

  return <WorkspaceDialog title={t(initial ? 'Edit watch' : 'New watch')} pending={busy} size="medium" onClose={() => onClose()}>
    <DialogForm onSubmit={(event) => {
      event.preventDefault();
      const result = parseForm(event.currentTarget, initial);
      if (result.success) void save(result.data);
      else if (result.error.issues.some(({ path }) => path[0] === 'keywords')) setError('Use up to 12 keywords, each at most 100 characters.');
      else setError('Enter a public HTTP or HTTPS source and up to three valid fallback URLs.');
    }} actions={<button type="submit" className="difm-button is-primary" disabled={busy}>{t(initial ? 'Save changes' : 'Create watch')}</button>}>
      <fieldset className="difm-schedule-form" disabled={busy}>
        <WatchFields ui={ui} initial={initial} />
        {error && <p className="difm-schedule-wide" role="alert">{t(error)}</p>}
      </fieldset>
    </DialogForm>
  </WorkspaceDialog>;
}

function WatchState({ ui, watch }: { watch: FeedWatchSchedule } & { ui: TaskUi }) {
  const { useFormats } = ui;
  const { t, number, locale } = useFormats();
  const { everyMinutes } = watch.job.input;
  const { lastStatus, enabled, nextRunAt } = watch;
  const hours = everyMinutes >= 60;
  const cadence = number(hours ? everyMinutes / 60 : everyMinutes, { style: 'unit', unit: hours ? 'hour' : 'minute', unitDisplay: 'long' });
  const showRunStatus = enabled && lastStatus && !['skipped', 'succeeded'].includes(lastStatus);
  return <div className="difm-watch-state">
    {showRunStatus ? <RunStatus ui={ui} status={lastStatus} /> : <span className="difm-schedule-badge">{t(enabled ? 'Enabled' : 'Paused')}</span>}
    <small title={t('Next run') + ' · ' + when(locale, { at: nextRunAt })}>{t('Every {interval}', { interval: cadence })}</small>
  </div>;
}

function WatchRow({ ui, watch, selected, busy, edit, history, act }: {
  watch: FeedWatchSchedule; selected: boolean; busy: boolean; edit: () => void; history: () => void;
  act: (request: 'run' | 'toggle' | 'delete') => Promise<void>;
} & { ui: TaskUi }) {
  const { IconButton, WorkspaceConfirmation, pageEntity, useT } = ui;
  const t = useT();
  const [deleting, setDeleting] = useState(false);
  const { name, enabled, lastStatus, lastSummary } = watch;
  const { url } = watch.job.input;
  return <li className="difm-watch-row" {...pageEntity({ kind: 'watch', id: watch.id, title: name, revision: watch.lastRunAt }, selected)}>
    <div className="difm-watch-source">
      <strong>{name}</strong>
      <small className="difm-schedule-ellipsis" title={url}>{url}</small>
    </div>
    <WatchState ui={ui} watch={watch} />
    <div className="difm-schedule-actions">
      <IconButton label={t('Run now')} icon="play-line" disabled={busy || lastStatus === 'running'} onClick={() => void act('run')} />
      <IconButton label={t(enabled ? 'Pause' : 'Resume')} icon={enabled ? 'pause-line' : 'play-circle-line'} disabled={busy} onClick={() => void act('toggle')} />
      <IconButton label={t('Edit watch')} icon="edit-line" disabled={busy} onClick={edit} />
      <IconButton label={t('Show watch history')} icon="history-line" onClick={history} />
      <IconButton label={t('Move to Trash')} icon="delete-bin-line" disabled={busy} onClick={() => setDeleting(true)} />
    </div>
    {lastSummary && <p className="difm-watch-result" aria-live="polite">{t(lastSummary)}</p>}
    {deleting && <WorkspaceConfirmation title={t('Move watch to Trash?')} body={t('Move “{name}” and its run history to Trash?', { name })}
      confirmLabel={t('Move to Trash')} onCancel={() => setDeleting(false)} onConfirm={async () => { await act('delete'); setDeleting(false); }} />}
  </li>;
}

function WatchHistory({ ui, useScheduleHistoryHook = useScheduleHistory, watch, bridge, revision, close }: { watch: FeedWatchSchedule; bridge: SchedulesBridge; revision: number; close: () => void } & { ui: TaskUi; useScheduleHistoryHook?: typeof useScheduleHistory }) {
  const { IconButton, useT } = ui;
  const t = useT();
  const { page, error, next } = useScheduleHistoryHook({ ui, bridge, id: watch.id, revision, before: undefined });
  return <aside className="difm-schedule-sidebar" aria-label={t('Watch history')}>
    <div className="difm-schedule-filter-heading"><h2>{t('Watch history')}</h2><IconButton label={t('Close')} icon="close-line" onClick={close} /></div>
    <strong>{watch.name}</strong>
    {error && <p role="alert">{t(error)}</p>}
    {!page && !error && <p role="status">{t('Loading run history…')}</p>}
    {page && !page.length && <p>{t('No runs recorded.')}</p>}
    {page && page.length > 0 && <ol className="difm-schedule-rows">{page.map((run) =>
      <li key={run.id}><a className="difm-watch-history-link" href={`#/schedules?run=${run.cursor}`}>
        <span>{t(run.summary || 'Running')}</span><RunStatus ui={ui} status={run.status} />
      </a></li>)}</ol>}
    {next && <small>{t('Open a run to view its details.')}</small>}
  </aside>;
}

function useWatchWorkspace({ ui, bridge }: { bridge: SchedulesBridge } & { ui: TaskUi }) {
  const { invoke, taskError } = ui;
  const [editor, setEditor] = useState<FeedWatchSchedule | 'new'>();
  const [selection, select] = useState<string>();
  const [snapshot, setSnapshot] = useState<WatchList>();
  const [revision, refresh] = useState(0);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string>();
  useEffect(() => bridge.onChanged({ listener: () => refresh((value) => value + 1) }), [bridge]);
  useEffect(() => {
    let current = true;
    void invoke('watch.list', { offset, limit: pageSize }).then((result) => {
      if (!current) return;
      if (offset && result.total <= offset) setOffset(Math.max(0, offset - pageSize));
      else setSnapshot(result);
    }).catch((error: unknown) => { if (current) setError(operationError({ error, fallback: 'The task operation could not finish.' })); });
    return () => { current = false; };
  }, [revision, offset]);
  const act = async (watch: FeedWatchSchedule, request: 'run' | 'toggle' | 'delete') => {
    const { id } = watch;
    setBusy(id);
    setError('');
    try {
      if (request === 'run') await invoke('watch.run_now', { id });
      else if (request === 'toggle') await invoke('watch.pause', { id, paused: watch.enabled });
      else await invoke('watch.delete', { id });
    } catch (error) { setError(operationError({ error, fallback: 'The task operation could not finish.' })); }
    finally { setBusy(undefined); }
  };
  return { editor, setEditor, selection, select, snapshot, revision, offset, setOffset, error, setError, busy, act };
}

function WatchPagination({ ui, offset, total, setOffset }: { offset: number; total: number; setOffset: (value: number) => void } & { ui: TaskUi }) {
  const { IconButton, useFormats } = ui;
  const { t, number } = useFormats();
  if (total <= pageSize) return null;
  return <div className="difm-schedule-pagination">
    <span role="status">{t('{first}–{last} of {total}', {
      first: number(offset + 1), last: number(Math.min(offset + pageSize, total)), total: number(total),
    })}</span>
    <IconButton label={t('Previous page')} icon="arrow-left-s-line" disabled={offset === 0} onClick={() => setOffset(offset - pageSize)} />
    <IconButton label={t('Next page')} icon="arrow-right-s-line" disabled={offset + pageSize >= total} onClick={() => setOffset(offset + pageSize)} />
  </div>;
}

function WatchListView({ ui, bridge, workspace }: { bridge: SchedulesBridge; workspace: ReturnType<typeof useWatchWorkspace> } & { ui: TaskUi }) {
  const { EmptyState, useT } = ui;
  const t = useT();
  const { snapshot, error, selection, select, revision, editor, busy, act, setEditor, offset, setOffset } = workspace;
  if (!snapshot) return error ? null : <p role="status">{t('Loading watches…')}</p>;
  if (!snapshot.total) return <EmptyState title={t('No watches yet.')} hint={t('Choose New watch to follow a feed or page.')} />;
  const selected = snapshot.watches.find(({ id }) => id === selection);
  const active = editor && editor !== 'new' ? editor.id : selection;
  return <div className={selected ? 'difm-schedules-layout' : undefined}>
    <section className="difm-schedule-list" aria-label={t('Saved watches')}>
      <ul className="difm-schedule-rows">
        {snapshot.watches.map((watch) => <WatchRow ui={ui} key={watch.id} watch={watch}
          selected={watch.id === active} busy={watch.id === busy}
          edit={() => setEditor(watch)} history={() => select(watch.id)} act={(request) => act(watch, request)} />)}
      </ul>
      <WatchPagination ui={ui} total={snapshot.total} offset={offset} setOffset={setOffset} />
    </section>
    {selected && <WatchHistory ui={ui} key={selected.id} watch={selected} bridge={bridge} revision={revision} close={() => select(undefined)} />}
  </div>;
}

export function WatchesWorkspace({ ui, useWatchWorkspaceHook = useWatchWorkspace, bridge }: { bridge: SchedulesBridge } & { ui: TaskUi; useWatchWorkspaceHook?: typeof useWatchWorkspace }) {
  const { Glyph, PageHeading, pageTab, useFormats } = ui;
  const { t, locale } = useFormats();
  const workspace = useWatchWorkspaceHook({ ui, bridge });
  const { editor, setEditor, error, setError } = workspace;
  return <div className="difm-schedules" lang={locale} {...pageTab('watches')}>
    <PageHeading title={t('Schedules')} description={t('Get alerts when watched sources publish new posts.')}
      actions={<button type="button" className="difm-button is-primary" onClick={() => { setError(''); setEditor('new'); }}>
        <Glyph name="add-line" size={16} /> {t('New watch')}
      </button>} />
    <ScheduleViewTabs ui={ui} watches />
    {error && <p role="alert">{t(error)}</p>}
    <WatchListView ui={ui} bridge={bridge} workspace={workspace} />
    {editor && <WatchDialog ui={ui} initial={editor === 'new' ? undefined : editor} onClose={(runError) => {
      setEditor(undefined);
      if (runError) setError(runError);
    }} />}
  </div>;
}

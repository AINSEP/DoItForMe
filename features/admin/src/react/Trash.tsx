import type { AdminUi } from './ports.ts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { trashRetentionOptions, type TrashActor, type TrashAudit, type TrashBridge, type TrashItem, type TrashResult, type TrashRetention, operationError } from '@difm/contracts';
import type { I18nContextValue } from '@jini-ai/ui';
import './trash.css';
type Translate = I18nContextValue['t'];
export interface TrashControls {
  readItems: TrashBridge['list'];
  readRetention: TrashBridge['retention'];
  readAudit: TrashBridge['audit'];
  runRetention: TrashBridge['setRetention'];
  runRestore: TrashBridge['restore'];
  runPurge: TrashBridge['purge'];
  onChanged: TrashBridge['onChanged'];
}

const timestamp = { dateStyle: 'medium', timeStyle: 'short' } as const;
const actorText = ({ actor }: TrashActor) => ({ user: 'You', agent: 'AI run', system: 'Background job' })[actor];
function TrashTime({ ui, value }: { value: number } & { ui: AdminUi }) {
  const { useFormats } = ui;
  const { date } = useFormats();
  return <time dateTime={new Date(value).toISOString()}>{date(value, timestamp)}</time>;
}

export function useTrashData(bridge: TrashControls | undefined) {
  const [data, setData] = useState<{ items: TrashItem[]; retention: TrashRetention }>();
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const sequence = useRef(0);
  const load = useCallback(async () => {
    if (!bridge) return;
    const request = ++sequence.current;
    setRefreshing(true);
    try {
      const [items, retention] = await Promise.all([bridge.readItems(), bridge.readRetention()]);
      if (request === sequence.current) { setData({ items, retention }); setError(''); }
    } catch (problem) {
      if (request === sequence.current) setError(operationError({ error: problem, fallback: 'Could not load Trash.' }));
    } finally {
      if (request === sequence.current) setRefreshing(false);
    }
  }, [bridge]);
  useEffect(() => {
    const refresh = () => { void load(); };
    const off = bridge?.onChanged({ listener: refresh });
    const dayUpdate = setInterval(refresh, 60_000);
    refresh();
    return () => { sequence.current++; off?.(); clearInterval(dayUpdate); };
  }, [bridge, load]);
  return { data, error, refreshing, load };
}

function SelectAll({ ui, all, some, onToggle }: { all: boolean; some: boolean; onToggle: () => void } & { ui: AdminUi }) {
  const { useT } = ui;
  const t = useT();
  const control = useRef<HTMLInputElement>(null);
  useEffect(() => { if (control.current) control.current.indeterminate = some && !all; }, [all, some]);
  return <input ref={control} type="checkbox" aria-label={t('Select all items')} checked={all} onChange={onToggle} />;
}

function TrashTable({ ui, items, ids, toggle, selectAll, openAudit }: {
  items: TrashItem[]; ids: Set<string>; toggle: (id: string) => void; selectAll: () => void; openAudit: (item: TrashItem) => void;
} & { ui: AdminUi }) {
  const { useFormats } = ui;
  const { t, date, number } = useFormats();
  return <div className="difm-trash-table difm-card">
    <table aria-label={t('Trash items')}>
      <thead><tr>
        <th scope="col" data-label={t('Select all items')}><SelectAll ui={ui} all={ids.size === items.length} some={ids.size > 0} onToggle={selectAll} /></th>
        <th scope="col">{t('Title')}</th><th scope="col">{t('Kind')}</th><th scope="col">{t('Deleted at')}</th><th scope="col">{t('Deleted by')}</th><th scope="col">{t('Days left')}</th>
      </tr></thead>
      <tbody>{items.map((item) => <tr key={item.id}>
        <td><input type="checkbox" aria-label={t('Select {title}', { title: item.title })} checked={ids.has(item.id)} onChange={() => toggle(item.id)} /></td>
        <th scope="row"><span>{item.title}</span></th>
        <td data-label={t('Kind')}>{t(item.kind)}</td>
        <td data-label={t('Deleted at')}><TrashTime ui={ui} value={item.deletedAt} /></td>
        <td data-label={t('Deleted by')}><button type="button" className="difm-trash-audit-link" title={t('View deletion audit entry')} onClick={() => openAudit(item)}>{t(actorText(item.deletedBy))}</button></td>
        <td data-label={t('Days left')}>{item.purgeAt === null ? t('Never') : <span title={t('Purge date: {value1}', { value1: date(item.purgeAt, timestamp) })}>{item.daysLeft !== null && number(item.daysLeft)}</span>}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function AuditDialog({ ui, item, bridge, close }: { item: TrashItem; bridge: TrashControls; close: () => void } & { ui: AdminUi }) {
  const { useT, DialogX, Disclosure } = ui;
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const [entry, setEntry] = useState<TrashAudit | null>();
  useEffect(() => {
    let active = true;
    dialog.current?.showModal();
    void bridge.readAudit({ id: item.id }).then((audit) => { if (active) setEntry(audit); })
      .catch((error: unknown) => { if (active && error !== null) setEntry(null); });
    return () => { active = false; };
  }, [bridge, item.id]);
  return <dialog ref={dialog} className="difm-trash-audit" aria-labelledby="trash-audit-title" onCancel={(event) => { event.preventDefault(); close(); }}>
    <DialogX onClose={close} />
    <h2 id="trash-audit-title">{t('Deletion audit')}</h2>
    <p>{item.title}</p>
    {entry === null && <p role="alert">{t('This audit entry is unavailable.')}</p>}
    {entry === undefined && <p role="status">{t('Loading audit entry…')}</p>}
    {entry && <dl>
      <dt>{t('Kind')}</dt><dd>{t(entry.kind)}</dd>
      <dt>{t('Deleted at')}</dt><dd><TrashTime ui={ui} value={entry.deletedAt} /></dd>
      <dt>{t('Deleted by')}</dt><dd>{t(actorText(entry.deletedBy))}</dd>
    </dl>}
    {entry && <Disclosure label={t('Technical details')} className="difm-trash-technical"><dl>
      <dt>{t('Audit ID')}</dt><dd>{entry.id}</dd>
      <dt>{t('Item ID')}</dt><dd>{entry.recordId}</dd>
      {entry.deletedBy.turn && <><dt>{entry.deletedBy.actor === 'agent' ? t('AI run ID') : t('Source')}</dt><dd>{entry.deletedBy.turn}</dd></>}
      {entry.deletedBy.operationId && <><dt>{t('Command operation ID')}</dt><dd>{entry.deletedBy.operationId}</dd></>}
    </dl></Disclosure>}
  </dialog>;
}

type Action = 'restore' | 'purge';
type PurgeReview = { items: TrashItem[]; empty: boolean };

export function useTrashActions(bridge: TrashControls | undefined, items: TrashItem[], load: () => Promise<void>) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ action: Action; count: number }>();
  const [failure, setFailure] = useState('');
  const ids = new Set(items.filter(({ id }) => selected.has(id)).map(({ id }) => id));
  const toggle = (id: string) => {
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    setSelected(ids);
  };
  const selectAll = () => setSelected(ids.size === items.length ? new Set() : new Set(items.map(({ id }) => id)));
  const act = async (action: Action, targets = [...ids]) => {
    if (!bridge || busy || !targets.length) return;
    setStatus(undefined);
    setFailure('');
    setBusy(true);
    try {
      const result: TrashResult = await (action === 'restore' ? bridge.runRestore : bridge.runPurge)({ ids: targets });
      if (result.completed.length) setStatus({ action, count: result.completed.length });
      if (result.failed.length) setFailure(result.failed.map(({ id, message }) => {
        const title = items.find((item) => item.id === id)?.title;
        return title ? `${title} — ${message}` : message;
      }).join('\n'));
      setSelected(new Set(result.failed.map(({ id }) => id)));
    } catch (problem) {
      setFailure(operationError({ error: problem, fallback: 'The Trash action could not be completed.' }));
    } finally { setBusy(false); void load(); }
  };
  return { ids, toggle, selectAll, act, busy, status, failure };
}

function TrashToolbar({ ui, refreshing, load, items, actions }: {
  refreshing: boolean; load: () => Promise<void>; items: TrashItem[]; actions: ReturnType<typeof useTrashActions>;
} & { ui: AdminUi }) {
  const { useFormats, Button, ConfirmDialog } = ui;
  const { t, number } = useFormats();
  const { ids, busy, act } = actions;
  const [review, setReview] = useState<PurgeReview>();
  const disabled = busy || !ids.size;
  const close = () => setReview(undefined);
  return <div className="difm-trash-toolbar">
    <span aria-live="polite">{t('{count} selected', { count: number(ids.size) })}</span>
    <div className="difm-trash-actions">
      <button type="button" className="difm-button" disabled={busy || refreshing} onClick={() => void load()}>{refreshing ? t('Refreshing…') : t('Refresh')}</button>
      <button type="button" className="difm-button" disabled={disabled} onClick={() => void act('restore')}>{t('Restore')}</button>
      <Button variant="secondary" className="difm-button difm-trash-danger" disabled={disabled}
        onPress={() => setReview({ items: items.filter(({ id }) => ids.has(id)), empty: false })}>{t('Delete permanently')}</Button>
      <Button variant="secondary" className="difm-button difm-trash-danger" disabled={busy || !items.length}
        onPress={() => setReview({ items, empty: true })}>{t('Empty Trash')}</Button>
    </div>
    {review && <ConfirmDialog open title={t(review.empty ? 'Empty the Trash?' : 'Delete permanently?')}
      body={<p>{review.items.length === 1 ? t('Permanently delete “{title}”.', { title: review.items[0]!.title })
        : t('Permanently delete these {count} items from Trash.', { count: number(review.items.length) })}</p>}
      confirmLabel={t('Delete permanently')} cancelLabel={t('Cancel')} tone="danger" consequence={t('Cannot be undone.')}
      agentMayConfirm={false} pending={busy} onCancel={close} onConfirm={async () => {
        // Delete the reviewed items even if new items arrive while the dialog is open.
        await act('purge', review.items.map(({ id }) => id));
        close();
      }} />}
  </div>;
}

function retentionDescription(retention: TrashRetention | undefined, t: Translate) {
  if (retention === undefined) return;
  return retention === 'never'
    ? t('New items stay in Trash until you delete them permanently.')
    : t('New items are permanently deleted after {days} days. Each item keeps its original purge date.', { days: retention });
}

function TrashRows({ ui, data, error, actions, selectAudit }: {
  data: ReturnType<typeof useTrashData>['data']; error: string;
  actions: ReturnType<typeof useTrashActions>; selectAudit: (item: TrashItem) => void;
} & { ui: AdminUi }) {
  const { useT, EmptyState } = ui;
  const t = useT();
  if (!data) return error ? null : <p role="status">{t('Loading Trash…')}</p>;
  if (!data.items.length) return <div className="difm-card"><EmptyState title={t('The Trash is empty.')} /></div>;
  return <TrashTable ui={ui} items={data.items} ids={actions.ids} toggle={actions.toggle} selectAll={actions.selectAll} openAudit={selectAudit} />;
}

function actionStatus({ action, count }: { action: Action; count: number }) {
  if (action === 'restore') return count === 1 ? 'Restored {count} item.' : 'Restored {count} items.';
  return count === 1 ? 'Permanently deleted {count} item.' : 'Permanently deleted {count} items.';
}

export function Trash({ ui, bridge, useData, useActions }: { bridge?: TrashControls; useData: typeof useTrashData; useActions: typeof useTrashActions } & { ui: AdminUi }) {
  const { useFormats, PageHeading } = ui;
  const { t, number } = useFormats();
  const { data, error, refreshing, load } = useData(bridge);
  const items = data?.items ?? [];
  const actions = useActions(bridge, items, load);
  const [audit, setAudit] = useState<TrashItem>();
  if (!bridge) return <p role="status">{t('Trash is unavailable.')}</p>;
  const alert = actions.failure || error;
  return <section className="difm-trash">
    <PageHeading title={t('Trash')} description={retentionDescription(data?.retention, t)} />
    <TrashToolbar ui={ui} refreshing={refreshing} load={load} items={items} actions={actions} />
    {alert && <p role="alert" className="difm-trash-error">{t(alert)}</p>}
    {actions.status && <p role="status">{t(actionStatus(actions.status), { count: number(actions.status.count) })}</p>}
    <TrashRows ui={ui} data={data} error={error} actions={actions} selectAudit={setAudit} />
    {audit && <AuditDialog ui={ui} key={audit.id} item={audit} bridge={bridge} close={() => setAudit(undefined)} />}
  </section>;
}

export function TrashSettings({ ui, bridge, useData }: { bridge?: TrashControls; useData: typeof useTrashData } & { ui: AdminUi }) {
  const { useT } = ui;
  const t = useT();
  const { data, error, load } = useData(bridge);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);
  if (!bridge) return <p role="status">{t('Trash retention is unavailable.')}</p>;
  const setRetention = async (value: string) => {
    setBusy(true);
    setSaved(false);
    setSaveError('');
    try {
      await bridge.runRetention({ days: value === 'never' ? value : Number(value) as TrashRetention });
      await load();
      setSaved(true);
    } catch (problem) {
      setSaveError(operationError({ error: problem, fallback: 'Could not save Trash retention.' }));
    } finally { setBusy(false); }
  };
  return <section className="difm-card difm-interface-row">
    <div><h3>{t('Trash retention')}</h3><p>{t('Changes apply to newly deleted items. Existing items keep their purge dates.')}</p>
      {(saveError || error) && <p role="alert">{t(saveError || error)}</p>}
      {saved && <p role="status">{t('Trash retention saved.')}</p>}
    </div>
    <label>{t('Automatically delete after')} <select disabled={busy || !data} value={data?.retention ?? ''} onChange={(event) => void setRetention(event.currentTarget.value)}>
      {!data && <option value="">{t('Loading…')}</option>}
      {trashRetentionOptions.map((days) => <option key={days} value={days}>{days === 'never' ? t('Never') : t('{days} days', { days })}</option>)}
    </select></label>
  </section>;
}

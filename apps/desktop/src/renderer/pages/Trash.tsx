import { useCallback, useEffect, useRef, useState } from 'react';
import { trashRetentionOptions, type TrashActor, type TrashAudit, type TrashBridge, type TrashItem, type TrashResult, type TrashRetention } from '../../contracts/trash.ts';
import { EmptyState, PageHeading } from './PageLayout.tsx';
import { describeError } from '../views/live-data.ts';
import './trash.css';

const dateText = (value: number) => new Date(value).toLocaleString();
const actorText = ({ actor }: TrashActor) => ({ user: 'You', agent: 'AI run', system: 'Background job' })[actor];
const time = (value: number) => <time dateTime={new Date(value).toISOString()}>{dateText(value)}</time>;

function useTrashData(bridge: TrashBridge | undefined) {
  const [data, setData] = useState<{ items: TrashItem[]; retention: TrashRetention }>();
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const sequence = useRef(0);
  const load = useCallback(async () => {
    if (!bridge) return;
    const request = ++sequence.current;
    setRefreshing(true);
    try {
      const [items, retention] = await Promise.all([bridge.list(), bridge.retention()]);
      if (request === sequence.current) { setData({ items, retention }); setError(''); }
    } catch (problem) {
      if (request === sequence.current) setError(describeError(problem, 'Could not load Trash.'));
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

function SelectAll({ all, some, onToggle }: { all: boolean; some: boolean; onToggle: () => void }) {
  const control = useRef<HTMLInputElement>(null);
  useEffect(() => { if (control.current) control.current.indeterminate = some && !all; }, [all, some]);
  return <input ref={control} type="checkbox" aria-label="Select all items" checked={all} onChange={onToggle} />;
}

function TrashTable({ items, ids, toggle, selectAll, openAudit }: {
  items: TrashItem[]; ids: Set<string>; toggle: (id: string) => void; selectAll: () => void; openAudit: (item: TrashItem) => void;
}) {
  return <div className="difm-trash-table difm-card">
    <table aria-label="Trash items">
      <thead><tr>
        <th scope="col"><SelectAll all={ids.size === items.length} some={ids.size > 0} onToggle={selectAll} /></th>
        <th scope="col">Title</th><th scope="col">Kind</th><th scope="col">Deleted at</th><th scope="col">Deleted by</th><th scope="col">Days left</th>
      </tr></thead>
      <tbody>{items.map((item) => <tr key={item.id}>
        <td><input type="checkbox" aria-label={`Select ${item.title}`} checked={ids.has(item.id)} onChange={() => toggle(item.id)} /></td>
        <th scope="row"><span>{item.title}</span><small>{item.slug ?? item.recordId}</small></th>
        <td>{item.kind}</td>
        <td>{time(item.deletedAt)}</td>
        <td><button type="button" className="difm-trash-audit-link" title="View deletion audit entry" onClick={() => openAudit(item)}>{actorText(item.deletedBy)}</button></td>
        <td>{item.purgeAt === null ? 'Never' : <span title={`Purge date: ${dateText(item.purgeAt)}`}>{item.daysLeft}</span>}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function AuditDialog({ item, bridge, close }: { item: TrashItem; bridge: TrashBridge; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [entry, setEntry] = useState<TrashAudit | null>();
  useEffect(() => {
    let active = true;
    dialog.current?.showModal();
    void bridge.audit({ id: item.id }).then((audit) => { if (active) setEntry(audit); })
      .catch(() => { if (active) setEntry(null); });
    return () => { active = false; };
  }, [bridge, item.id]);
  return <dialog ref={dialog} className="difm-trash-audit" aria-labelledby="trash-audit-title" onCancel={(event) => { event.preventDefault(); close(); }}>
    <h2 id="trash-audit-title">Deletion audit</h2>
    <p>{item.title}</p>
    {entry === null && <p role="alert">This audit entry is unavailable.</p>}
    {entry === undefined && <p role="status">Loading audit entry…</p>}
    {entry && <dl>
      <dt>Audit ID</dt><dd>{entry.id}</dd>
      <dt>Item ID</dt><dd>{entry.recordId}</dd>
      <dt>Kind</dt><dd>{entry.kind}</dd>
      <dt>Deleted at</dt><dd>{time(entry.deletedAt)}</dd>
      <dt>Deleted by</dt><dd>{actorText(entry.deletedBy)}</dd>
      {entry.deletedBy.turn && <><dt>{entry.deletedBy.actor === 'agent' ? 'AI run ID' : 'Source'}</dt><dd>{entry.deletedBy.turn}</dd></>}
      {entry.deletedBy.operationId && <><dt>Command operation ID</dt><dd>{entry.deletedBy.operationId}</dd></>}
    </dl>}
    <button type="button" className="difm-button" autoFocus onClick={close}>Close</button>
  </dialog>;
}

type Action = 'restore' | 'purge' | 'empty';

function useTrashActions(bridge: TrashBridge | undefined, items: TrashItem[], load: () => Promise<void>) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [failure, setFailure] = useState('');
  const ids = new Set(items.filter(({ id }) => selected.has(id)).map(({ id }) => id));
  const toggle = (id: string) => {
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    setSelected(ids);
  };
  const selectAll = () => setSelected(ids.size === items.length ? new Set() : new Set(items.map(({ id }) => id)));
  const act = async (action: Action) => {
    if (!bridge) return;
    setStatus('');
    setFailure('');
    setBusy(true);
    try {
      const result: TrashResult = action === 'empty' ? await bridge.empty() : await bridge[action]({ ids: [...ids] });
      const verb = action === 'restore' ? 'Restored' : 'Permanently deleted';
      if (result.completed.length) setStatus(`${verb} ${result.completed.length} ${result.completed.length === 1 ? 'item' : 'items'}.`);
      if (result.failed.length) setFailure(result.failed.map(({ id, message }) => {
        const title = items.find((item) => item.id === id)?.title;
        return title ? `${title} — ${message}` : message;
      }).join('\n'));
      setSelected(new Set(result.failed.map(({ id }) => id)));
    } catch (problem) {
      setFailure(describeError(problem, 'The Trash action could not be completed.'));
    } finally { setBusy(false); void load(); }
  };
  return { ids, toggle, selectAll, act, busy, status, failure };
}

function TrashToolbar({ refreshing, load, count, actions }: {
  refreshing: boolean; load: () => Promise<void>; count: number; actions: ReturnType<typeof useTrashActions>;
}) {
  const { ids, busy, act } = actions;
  const disabled = busy || !ids.size;
  return <div className="difm-trash-toolbar">
    <span aria-live="polite">{ids.size} selected</span>
    <button type="button" className="difm-button" disabled={busy || refreshing} onClick={() => void load()}>{refreshing ? 'Refreshing…' : 'Refresh'}</button>
    <button type="button" className="difm-button" disabled={disabled} onClick={() => void act('restore')}>Restore</button>
    <button type="button" className="difm-button difm-trash-danger" disabled={disabled} onClick={() => void act('purge')}>Delete permanently</button>
    <button type="button" className="difm-button difm-trash-danger" disabled={busy || !count} onClick={() => void act('empty')}>Empty Trash</button>
  </div>;
}

function retentionDescription(retention: TrashRetention | undefined) {
  if (retention === undefined) return;
  return retention === 'never'
    ? 'New items stay in Trash until you delete them permanently.'
    : `New items are permanently deleted after ${retention} days. Each item keeps its original purge date.`;
}

function TrashRows({ data, error, actions, selectAudit }: {
  data: ReturnType<typeof useTrashData>['data']; error: string;
  actions: ReturnType<typeof useTrashActions>; selectAudit: (item: TrashItem) => void;
}) {
  if (!data) return error ? null : <p role="status">Loading Trash…</p>;
  if (!data.items.length) return <div className="difm-card"><EmptyState title="The Trash is empty." /></div>;
  return <TrashTable items={data.items} ids={actions.ids} toggle={actions.toggle} selectAll={actions.selectAll} openAudit={selectAudit} />;
}

export function Trash({ bridge }: { bridge?: TrashBridge }) {
  const { data, error, refreshing, load } = useTrashData(bridge);
  const items = data?.items ?? [];
  const actions = useTrashActions(bridge, items, load);
  const [audit, setAudit] = useState<TrashItem>();
  if (!bridge) return <p role="status">Trash is unavailable.</p>;
  const alert = actions.failure || error;
  return <section className="difm-trash">
    <PageHeading kicker="Administration" title="Trash" description={retentionDescription(data?.retention)} />
    <TrashToolbar refreshing={refreshing} load={load} count={items.length} actions={actions} />
    {alert && <p role="alert" className="difm-trash-error">{alert}</p>}
    {actions.status && <p role="status">{actions.status}</p>}
    <TrashRows data={data} error={error} actions={actions} selectAudit={setAudit} />
    {audit && <AuditDialog key={audit.id} item={audit} bridge={bridge} close={() => setAudit(undefined)} />}
  </section>;
}

export function TrashSettings({ bridge }: { bridge?: TrashBridge }) {
  const { data, error, load } = useTrashData(bridge);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);
  if (!bridge) return <p role="status">Trash retention is unavailable.</p>;
  const setRetention = async (value: string) => {
    setBusy(true);
    setSaved(false);
    setSaveError('');
    try {
      await bridge.setRetention({ days: value === 'never' ? value : Number(value) as TrashRetention });
      await load();
      setSaved(true);
    } catch (problem) {
      setSaveError(describeError(problem, 'Could not save Trash retention.'));
    } finally { setBusy(false); }
  };
  return <section className="difm-card difm-interface-row">
    <div><h3>Trash retention</h3><p>Changes apply to newly deleted items. Existing items keep their purge dates.</p>
      {(saveError || error) && <p role="alert">{saveError || error}</p>}
      {saved && <p role="status">Trash retention saved.</p>}
    </div>
    <label>Automatically delete after <select disabled={busy || !data} value={data?.retention ?? ''} onChange={(event) => void setRetention(event.currentTarget.value)}>
      {!data && <option value="">Loading…</option>}
      {trashRetentionOptions.map((days) => <option key={days} value={days}>{days === 'never' ? 'Never' : `${days} days`}</option>)}
    </select></label>
  </section>;
}

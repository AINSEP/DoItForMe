import { createHash } from 'node:crypto';
import type { CalendarConnection, CalendarCredentials, CalendarSyncProvider, CalendarWrite, RemoteCalendarChange } from '@difm/contracts';
import type { CalendarRefusal, ConnectionStatus } from '@difm/contracts/calendar';
import { fieldsOf, type CalendarStore, type Row } from './store.mts';

type Failure = { operation: string; error: unknown };
export type SyncPorts = {
  provider?: CalendarSyncProvider; connection?: CalendarConnection; store: CalendarStore;
  changed(): void; report(failure: Failure): void; refuse(code: CalendarRefusal['code']): Error;
  remoteDelete(id: string): void;
  conflict(input: { id: string; loser: 'local' | 'remote'; updated: string | number | undefined }): void;
};

const frequency = 5 * 60_000;
const cursorKey = 'syncCursor';
const approvalKey = 'approval';

function queueVersion(rows: Row[]) {
  return createHash('sha256').update(JSON.stringify(rows.map(({ id, updated }) => [id, updated]))).digest('hex');
}

function outbound(row: Row): CalendarWrite {
  const id = row.remote_id!;
  const etag = row.remote_etag ?? undefined;
  if (row.pending === 'delete') return { kind: 'delete', id, etag };
  return { kind: row.pending === 'create' ? 'create' : 'update', id, etag, event: fieldsOf(row), notify: row.notify };
}

function remoteWins(row: Row, change: RemoteCalendarChange) {
  const updated = change.updated ? Date.parse(change.updated) : NaN;
  return Number.isFinite(updated) ? updated >= row.updated : change.event === null;
}

function reconciliation({ store, conflict, remoteDelete }: SyncPorts, provider: CalendarSyncProvider) {
  const accept = (change: RemoteCalendarChange, row?: Row) => {
    if (row && !row.deleted && !change.event) {
      remoteDelete(row.id);
      store.accept(provider.id, change, store.get(row.id));
    } else store.accept(provider.id, change, row);
  };
  return (change: RemoteCalendarChange) => {
    const row = store.remote(provider.id, change.id);
    if (row?.remote_etag && row.remote_etag === change.etag) return;
    if (!row?.pending) { accept(change, row); return; }
    // A reserved insert ID is not evidence that Google ever received the event.
    if (row.pending === 'update' && !row.last_synced && !change.event) {
      store.recreate(row);
      return;
    }
    if (row.purged || (row.deleted && !change.event)) {
      if (change.event) store.mark({ ...row, updated: -1 }, change);
      else store.accept(provider.id, change, row);
      return;
    }
    if (remoteWins(row, change)) {
      conflict({ id: row.id, loser: 'local', updated: row.updated });
      // A remote edit can win over a local deletion. Keep the Trash marker separate from the live record.
      if (row.deleted && change.event) {
        store.accept(provider.id, { ...change, event: null }, row);
        store.accept(provider.id, change);
      } else accept(change, row);
      return;
    }
    conflict({ id: row.id, loser: 'remote', updated: change.updated });
    if (change.event) store.mark({ ...row, updated: -1 }, change);
    else store.recreate(row);
  };
}

async function pull(ports: SyncPorts, provider: CalendarSyncProvider, signal: AbortSignal) {
  const { store } = ports;
  const reconcile = reconciliation(ports, provider);
  let cursor = store.readState(cursorKey) || null;
  let page: string | undefined;
  const pages = new Set<string>();
  const seen = new Set<string>();
  do {
    const result = await provider.pull({ cursor, page }, signal);
    signal.throwIfAborted();
    if ('reset' in result) {
      if (!cursor) throw new Error('The calendar provider rejected a full snapshot.');
      cursor = null;
      page = undefined;
      pages.clear();
      store.writeState(cursorKey, '');
      continue;
    }
    for (const change of result.changes) {
      if (!cursor) seen.add(change.id);
      reconcile(change);
    }
    page = result.page;
    if (page) {
      if (pages.has(page)) throw new Error('The calendar provider repeated a page token.');
      pages.add(page);
      continue;
    }
    if (!result.cursor) throw new Error('The calendar provider omitted its sync token.');
    if (!cursor) {
      for (const row of store.mapped(provider.id)) {
        if (!seen.has(row.remote_id!) && row.pending !== 'create') reconcile({ id: row.remote_id!, event: null });
      }
    }
    store.writeState(cursorKey, result.cursor);
    return;
  } while (true);
}

async function push(ports: SyncPorts, provider: CalendarSyncProvider, signal: AbortSignal, approved?: Map<string, number>) {
  const { store } = ports;
  const reconcile = reconciliation(ports, provider);
  for (const candidate of store.pending()) {
    signal.throwIfAborted();
    const current = store.get(candidate.id);
    if (!current?.pending || current.updated !== candidate.updated) continue;
    if (store.readState(approvalKey) === 'yes' && approved?.get(current.id) !== current.updated) continue;
    const row = current.remote_id ? current : store.reserve(current, provider.id, 'difm' + current.id.replaceAll('-', ''));
    const result = await provider.push(outbound(row), signal);
    signal.throwIfAborted();
    if (result.state === 'changed') reconcile(result.remote);
    else if (row.pending === 'delete') {
      const latest = store.get(row.id);
      if (latest?.updated === row.updated) store.accept(provider.id, result.remote, latest);
      else if (latest) store.recreate(latest);
    } else store.mark(row, result.remote);
  }
}

export function startSync(ports: SyncPorts) {
  const { store, provider, connection, changed, report, refuse } = ports;
  const lifetime = new AbortController();
  let active: Promise<void> | undefined;
  let auth: AbortController | undefined;
  let authWork: Promise<void> | undefined;
  let disconnecting = false;
  // Each approved action binds to the live account session. Reconnecting requires a new review.
  let session = 0;
  let status: 'idle' | 'ready' | 'error' = 'idle';
  let failedSignIn = false;
  let queued = false;

  const linked = () => !disconnecting && connection?.status() === 'connected';
  const run = (approved?: Map<string, number>) => {
    if (!provider || !linked() || lifetime.signal.aborted) return Promise.resolve();
    return active ??= (async () => {
      const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(90_000)]);
      await pull(ports, provider, signal);
      await push(ports, provider, signal, approved);
      status = 'ready';
    })().catch((error: unknown) => {
      if (!lifetime.signal.aborted) { status = 'error'; report({ operation: 'calendar.sync', error }); }
    }).finally(() => { active = undefined; changed(); });
  };
  const kick = () => {
    if (queued || !linked()) return;
    queued = true;
    void Promise.resolve(active).then(() => {
      queued = false;
      return run();
    });
  };
  const timer = setInterval(kick, frequency);
  timer.unref();
  const statusRead = (): ConnectionStatus => {
    const pending = store.pending();
    return {
      google: auth ? 'connecting' : linked() ? 'write' : 'unavailable',
      configured: Boolean(connection && connection.status() !== 'unconfigured'),
      approvalRequired: store.readState(approvalKey) === 'yes', existing: store.existing().length,
      pending: pending.length, revision: session + ':' + queueVersion(pending),
    };
  };
  const connect = ({ uploadExisting, advanced }: { uploadExisting?: boolean; advanced?: CalendarCredentials }) => {
    if (!connection || !provider || (!advanced && connection.status() === 'unconfigured')) throw refuse('CONFIG');
    if (linked()) return { status: 'connected' as const, existing: 0 };
    const existing = store.existing();
    if (existing.length && uploadExisting === undefined) return { status: 'needs-upload-choice' as const, existing: existing.length };
    if (auth) return { status: 'opened' as const, existing: existing.length };
    const resetLink = store.mapped(provider.id).length > 0 || Boolean(store.readState(cursorKey));
    auth = new AbortController();
    const signal = AbortSignal.any([auth.signal, lifetime.signal]);
    failedSignIn = false;
    authWork = connection.connect({ advanced }, signal).then(() => {
      if (signal.aborted) return;
      session++;
      if (resetLink) { store.disconnect(provider.id); store.writeState(cursorKey, ''); }
      if (!uploadExisting) store.onlyLocal(existing);
    }).catch((error: unknown) => {
      if (!signal.aborted) { failedSignIn = true; report({ operation: 'calendar.connect', error }); }
    }).finally(() => { auth = undefined; authWork = undefined; changed(); kick(); });
    changed();
    return { status: 'opened' as const, existing: existing.length };
  };
  const disconnect = async () => {
    if (!connection || !provider || disconnecting) return;
    disconnecting = true;
    try {
      auth?.abort();
      await authWork;
      await active;
      await connection.disconnect(true);
      session++;
      store.disconnect(provider.id);
      store.writeState(cursorKey, '');
      status = 'idle';
      failedSignIn = false;
    } finally { disconnecting = false; changed(); }
  };
  kick();
  return {
    linked, status: statusRead,
    health: () => failedSignIn || status === 'error' ? 'error' as const : linked() ? status : 'idle' as const,
    connect, disconnect, cancelConnect: () => { auth?.abort(); },
    setApproval: (required: boolean) => { store.writeState(approvalKey, required ? 'yes' : 'no'); changed(); kick(); },
    pending: () => store.pending(),
    approve: async (revision: string) => {
      if (!linked()) throw refuse('DISCONNECTED');
      await active;
      const rows = store.pending();
      if (statusRead().revision !== revision) throw refuse('CHANGED');
      await run(new Map(rows.map(({ id, updated }) => [id, updated])));
    },
    kick, run, close: async () => { clearInterval(timer); lifetime.abort(); await authWork; await active; },
  };
}

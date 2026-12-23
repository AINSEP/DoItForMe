import type { AdminUi } from './ports.ts';
import { useEffect, useState } from 'react';
import { backupRetention, type BackupBridge, type BackupIndex, type BackupInterval, type BackupRecord, type BackupRetention, type BackupSchedule, type BackupScheduleUpdate } from '@difm/contracts';
import { CreateBackupDialog, RestoreBackupDialog } from './BackupDialogs.tsx';
import './workspace.css';

export interface BackupControls {
  readIndex: BackupBridge['list'];
  runCreate: BackupBridge['create'];
  runSchedule: BackupBridge['schedule'];
  runDownload: BackupBridge['download'];
  runRestore: BackupBridge['restore'];
  runCancelRestore: BackupBridge['cancelRestore'];
  onChanged: BackupBridge['onChanged'];
}

type Dialog = { type: 'create' } | { type: 'restore'; backup?: BackupRecord };
type Run = (operation: () => Promise<void>, where?: 'modal') => void;

function catalogBackupFailure(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/u, '') : fallback;
}

function useBackupIndex(bridge: BackupControls) {
  const [data, setData] = useState<BackupIndex>();
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const read = () => {
      const id = ++sequence;
      void bridge.readIndex().then((index) => { if (active && id === sequence) setData(index); })
        .catch((error: unknown) => { if (active && id === sequence) setError(catalogBackupFailure(error, 'Could not load workspace backups.')); });
    };
    read();
    const unsubscribe = bridge.onChanged({ listener: read });
    return () => { active = false; unsubscribe(); };
  }, [bridge]);
  const run: Run = (operation, where) => {
    setBusy(true);
    setError('');
    setModalError('');
    void operation().then(() => bridge.readIndex()).then(setData).catch((reason: unknown) => {
      const message = catalogBackupFailure(reason, 'The workspace backup operation failed.');
      (where === 'modal' ? setModalError : setError)(message);
    }).finally(() => setBusy(false));
  };
  return { data, busy, error, modalError, clearModalError: () => setModalError(''), run };
}

function ScheduleForm({ ui, schedule, retention, save, busy }: {
  schedule: BackupSchedule; retention: BackupRetention; save: (input: BackupScheduleUpdate) => void; busy: boolean;
} & { ui: AdminUi }) {
  const { useFormats } = ui;
  const { t, date } = useFormats();
  const [interval, setInterval] = useState(schedule.interval);
  const [daily, setDaily] = useState(retention.daily);
  const [weekly, setWeekly] = useState(retention.weekly);
  const counts = backupRetention.safeParse({ daily, weekly });
  const frequencyChanged = interval !== schedule.interval;
  const retentionChanged = daily !== retention.daily || weekly !== retention.weekly;
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!counts.success || busy) return;
    save({ ...(frequencyChanged && { interval }), ...(retentionChanged && { retention: counts.data }) });
  };
  return <form className="difm-card difm-workspace-fields difm-backup-schedule" onSubmit={submit}>
    <h3>{t('Automatic backups')}</h3>
    <p>{t('Automatic backups exclude saved secrets and run after 3 minutes of inactivity while the app is open. On desktop, they wait for external power.')}</p>
    <p>{t('After a successful automatic backup, we keep the most recent copies up to each limit. Manual backups and older backups without a recorded frequency are kept.')}</p>
    <label className="difm-workspace-field">{t('Frequency')}
      <select value={interval} onChange={(event) => setInterval(event.currentTarget.value as BackupInterval)} disabled={busy}>
        <option value="off">{t('Off')}</option>
        <option value="daily">{t('Daily')}</option>
        <option value="weekly">{t('Weekly')}</option>
      </select>
    </label>
    <label className="difm-workspace-field">{t('Daily backups to keep')}
      <input type="number" required min={1} step={1} value={Number.isNaN(daily) ? '' : daily}
        onChange={(event) => setDaily(event.currentTarget.valueAsNumber)} disabled={busy} />
    </label>
    <label className="difm-workspace-field">{t('Weekly backups to keep')}
      <input type="number" required min={1} step={1} value={Number.isNaN(weekly) ? '' : weekly}
        onChange={(event) => setWeekly(event.currentTarget.valueAsNumber)} disabled={busy} />
    </label>
    {schedule.failed && <p role="status">{t('The last automatic backup failed. It will retry when due.')}</p>}
    {schedule.nextAt && <p className="difm-workspace-meta">{t('Next backup due {date}', { date: date(new Date(schedule.nextAt), { dateStyle: 'medium', timeStyle: 'short' }) })}</p>}
    <button className="difm-button" type="submit" disabled={busy || !counts.success || !(frequencyChanged || retentionChanged)}>{t('Save backup settings')}</button>
  </form>;
}

function BackupList({ ui, backups, pending, busy, restore, download }: {
  backups: BackupRecord[]; pending: boolean; busy: boolean; restore: (backup: BackupRecord) => void; download: (backup: BackupRecord) => void;
} & { ui: AdminUi }) {
  const { useFormats } = ui;
  const { t, date, number } = useFormats();
  return <div className="difm-workspace-list">
    {!backups.length && <p>{t('No workspace backups yet.')}</p>}
    {backups.map((backup) => <article className="difm-card difm-workspace-list-row" key={backup.id}>
      <div>
        <strong><time dateTime={backup.createdAt}>{date(new Date(backup.createdAt), { dateStyle: 'medium', timeStyle: 'short' })}</time></strong>
        <small>{t(backup.encrypted ? 'Encrypted, includes saved secrets' : 'Saved secrets excluded')}
          {' · '}{number(backup.bytes / 1024 ** 2, { maximumFractionDigits: 1 })} {t('MiB')}</small>
      </div>
      <div className="difm-mcp-actions">
        <button className="difm-button" type="button" disabled={busy} onClick={() => download(backup)}>{t('Download')}</button>
        <button className="difm-button" type="button" disabled={busy || pending} onClick={() => restore(backup)}>{t('Restore…')}</button>
      </div>
    </article>)}
  </div>;
}

function BackupModal({ ui, bridge, dialog, busy, error, close, run }: {
  bridge: BackupControls; dialog?: Dialog; busy: boolean; error: string; close: () => void; run: Run;
} & { ui: AdminUi }) {
  if (!dialog) return null;
  return dialog.type === 'create'
    ? <CreateBackupDialog ui={ui} busy={busy} error={error} close={close}
        create={(input) => run(async () => { await bridge.runCreate(input); close(); }, 'modal')} />
    : <RestoreBackupDialog ui={ui} busy={busy} error={error} close={close} backup={dialog.backup}
        restore={(input) => run(async () => { if (await bridge.runRestore(input)) close(); }, 'modal')} />;
}

function PendingRestore({ ui, pending, failed, busy, cancel }: { pending: boolean; failed?: boolean; busy: boolean; cancel: () => void } & { ui: AdminUi }) {
  const { useT } = ui;
  const t = useT();
  if (!pending) return null;
  return <div className="difm-card difm-workspace-list-row">
    <p role="status">{t(failed
      ? 'The restore could not be applied. The previous workspace is active. Cancel the staged restore before trying again.'
      : 'Restore verified and staged. Close Do It For Me and start it again to apply the restore. In browser mode, restart the local host.')}</p>
    <button className="difm-button" type="button" disabled={busy} onClick={cancel}>{t('Cancel staged restore')}</button>
  </div>;
}

function BackupIndexStatus({ ui, loaded, busy, error, retry }: { loaded: boolean; busy: boolean; error: string; retry: () => void } & { ui: AdminUi }) {
  const { useT } = ui;
  const t = useT();
  return <>
    {error && <p role="alert">{t(error)}</p>}
    {!loaded && error && <button className="difm-button difm-backup-retry" type="button" disabled={busy} onClick={retry}>{t('Retry')}</button>}
    {!loaded && !error && <p role="status">{t('Loading workspace backups…')}</p>}
  </>;
}

function BackupSettings({ ui, bridge, useIndex = useBackupIndex }: { bridge: BackupControls; useIndex?: typeof useBackupIndex } & { ui: AdminUi }) {
  const { useT } = ui;
  const t = useT();
  const { data, error, modalError, clearModalError, busy, run } = useIndex(bridge);
  const [dialog, setDialog] = useState<Dialog>();
  const close = () => { clearModalError(); setDialog(undefined); };
  const pending = data?.pendingRestore ?? false;
  return <section className="difm-workspace-fields">
    <div className="jini-section-head">
      <div><h3>{t('Workspace backups')}</h3><p>{t('Create a copy of this workspace or restore a previous backup.')}</p></div>
      <div className="difm-mcp-actions">
        <button className="difm-button is-primary" type="button" disabled={busy} onClick={() => setDialog({ type: 'create' })}>{t('Create backup…')}</button>
        <button className="difm-button" type="button" disabled={busy || pending} onClick={() => setDialog({ type: 'restore' })}>{t('Restore from file…')}</button>
      </div>
    </div>
    <BackupIndexStatus ui={ui} loaded={data !== undefined} busy={busy} error={error} retry={() => run(async () => {})} />
    <PendingRestore ui={ui} pending={pending} failed={data?.restoreFailed} busy={busy} cancel={() => run(bridge.runCancelRestore)} />
    {data && <>
      <ScheduleForm ui={ui} key={`${data.schedule.interval}:${data.retention.daily}:${data.retention.weekly}`}
        schedule={data.schedule} retention={data.retention} busy={busy} save={(input) => run(() => bridge.runSchedule(input))} />
      <BackupList ui={ui} backups={data.backups} pending={pending} busy={busy}
        download={({ id }) => run(async () => { await bridge.runDownload({ id }); })}
        restore={(backup) => setDialog({ type: 'restore', backup })} />
    </>}
    <BackupModal ui={ui} bridge={bridge} dialog={dialog} busy={busy} error={modalError} close={close} run={run} />
  </section>;
}

export function WorkspaceSettings({ ui, backups, openSetup }: { backups?: BackupControls; openSetup?: () => void } & { ui: AdminUi }) {
  const { useT } = ui;
  const t = useT();
  return <div className="difm-workspace-fields">
    {openSetup && <section className="difm-card difm-workspace-list-row">
      <div><h3>{t('Workspace setup')}</h3><p>{t('Check engines and revisit the guided setup.')}</p></div>
      <button className="difm-button" type="button" onClick={openSetup}>{t('Run setup wizard')}</button>
    </section>}
    {backups && <BackupSettings ui={ui} bridge={backups} />}
  </div>;
}

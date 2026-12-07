import { QueuePagination } from '../../../features/tasks-run/renderer/index.ts';
import { useFormats } from '../../i18n/index.ts';
import { usePluginText } from '../../i18n/plugin-text.ts';
import { useRef, useState } from 'react';
import type { ListedTaskType, TasksBridge } from '../../../contracts/tasks.ts';
import { maxTrackerBytes, trackerSource, type TrackerPreview } from '../../../contracts/tracker.ts';
import { displayStatus } from './TaskBoard.tsx';
import { useTaskAction } from '../../shared/task-query.ts';

function TrackerPreviewRows({ preview, type }: { preview: TrackerPreview; type: ListedTaskType }) {
  const { t, number } = useFormats();
  const [page, setPage] = useState(0);
  const limit = 25;
  const typeText = usePluginText(type.i18n);
  return <div><div className="difm-task-table difm-task-table-dense difm-import-table"><table>
    <thead><tr><th scope="col">{t('Title')}</th><th scope="col">{t('Tracker status')}</th><th scope="col">{t('Import as')}</th></tr></thead>
    <tbody>{preview.rows.slice(page * limit, (page + 1) * limit).map((row) => <tr key={row.line}>
      <td title={row.title}>{row.title}</td><td title={row.trackerStatus}>{row.trackerStatus}</td>
      <td>{row.duplicate ? t('Already tracked') : typeText(displayStatus({ status: row.status, type }))}</td>
    </tr>)}</tbody>
  </table></div>
    <QueuePagination label={t('Page {page}', { page: number(page + 1) })}
      previous={page > 0} next={(page + 1) * limit < preview.rows.length}
      onPrevious={() => setPage(page - 1)} onNext={() => setPage(page + 1)} />
  </div>;
}

export function TrackerImport({ bridge, type }: { bridge: TasksBridge; type: ListedTaskType }) {
  const { t, number } = useFormats();
  const pluginText = usePluginText(type.i18n);
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<TrackerPreview>();
  const [summary, setSummary] = useState<{ imported: number; duplicates: number }>();
  const { run, error, busy } = useTaskAction();
  const count = preview?.rows.filter((row) => !row.duplicate).length ?? 0;
  const filePicked = ({ file }: { file: File }) => {
    setPreview(undefined);
    setSummary(undefined);
    run({ work: async () => {
      if (!file.size || file.size > maxTrackerBytes) throw new Error('Choose a Markdown or CSV tracker up to 1 MiB.');
      setPreview(await bridge.previewTracker({ typeId: type.id, ...trackerSource(file.name, file.type, await file.text()) }));
    } });
  };
  const confirm = () => run({ work: async () => {
    if (!preview) return;
    const { imported, duplicates } = await bridge.confirmTracker({ token: preview.token });
    setSummary({ imported, duplicates });
    setPreview(undefined);
  } });
  return <div className="difm-import">
    <button type="button" className="difm-button" disabled={busy} onClick={() => fileInput.current?.click()}>{t('Import Markdown or CSV')}</button>
    <input ref={fileInput} type="file" accept=".md,.markdown,.csv,text/markdown,text/csv" hidden onChange={(event) => {
      const [file] = event.currentTarget.files ?? [];
      event.currentTarget.value = '';
      if (file) filePicked({ file });
    }} />
    {summary && <p role="status">
      {t(summary.imported === 1 ? 'Imported {count} task.' : 'Imported {count} tasks.', { count: number(summary.imported) })}
      {summary.duplicates > 0 && <> {t('{count} already tracked.', { count: number(summary.duplicates) })}</>}
    </p>}
    {error && <p role="alert">{pluginText(error)}</p>}
    {preview && <section className="difm-card difm-task-section">
      <h2>{t('Review tracker import')}</h2>
      <p>{t('{imported} to import · {tracked} already tracked · {ignored} unreadable or incomplete', {
        imported: number(count), tracked: number(preview.rows.length - count), ignored: number(preview.ignored),
      })}</p>
      <TrackerPreviewRows key={preview.token} preview={preview} type={type} />
      <div className="difm-page-actions">
        <button type="button" className="difm-button is-primary" disabled={busy || !count} onClick={confirm}>{t('Confirm import')}</button>
        <button type="button" className="difm-button" disabled={busy} onClick={() => setPreview(undefined)}>{t('Cancel')}</button>
      </div>
    </section>}
  </div>;
}

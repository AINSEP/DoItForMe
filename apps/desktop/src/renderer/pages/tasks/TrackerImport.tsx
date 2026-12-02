import { useFormats } from '../../i18n/index.ts';
import { usePluginText } from '../../i18n/plugin-text.ts';
import { useT } from '@jini-ai/ui';
import { useRef, useState } from 'react';
import type { ListedTaskType, TasksBridge } from '../../../contracts/tasks.ts';
import { maxTrackerBytes, type TrackerPreview } from '../../../contracts/tracker.ts';
import { displayStatus } from './TaskBoard.tsx';
import { useTaskAction } from './task-query.ts';

function TrackerPreviewRows({ preview, type }: { preview: TrackerPreview; type: ListedTaskType }) {
  const t = useT();
  const typeText = usePluginText(type.i18n);
  return <div className="difm-task-table difm-import-table"><table>
    <thead><tr><th scope="col">{t('Title')}</th><th scope="col">{t('Tracker status')}</th><th scope="col">{t('Import as')}</th></tr></thead>
    <tbody>{preview.rows.map((row) => <tr key={row.line}>
      <td>{row.title}</td><td>{row.trackerStatus}</td>
      <td>{row.duplicate ? t('Already tracked') : typeText(displayStatus({ status: row.status, type }))}</td>
    </tr>)}</tbody>
  </table></div>;
}

export function TrackerImport({ bridge, type }: { bridge: TasksBridge; type: ListedTaskType }) {
  const { t, number } = useFormats();
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<TrackerPreview>();
  const [summary, setSummary] = useState<{ imported: number; duplicates: number }>();
  const { run, error, busy } = useTaskAction();
  const count = preview?.rows.filter((row) => !row.duplicate).length ?? 0;
  const filePicked = ({ file }: { file: File }) => {
    setPreview(undefined);
    setSummary(undefined);
    run({ work: async () => {
      if (!file.size || file.size > maxTrackerBytes) throw new Error('Choose a markdown tracker up to 1 MiB.');
      setPreview(await bridge.previewTracker({ typeId: type.id, markdown: await file.text() }));
    } });
  };
  const confirm = () => run({ work: async () => {
    if (!preview) return;
    const { imported, duplicates } = await bridge.confirmTracker({ token: preview.token });
    setSummary({ imported, duplicates });
    setPreview(undefined);
  } });
  return <div className="difm-import">
    <button type="button" className="difm-button" disabled={busy} onClick={() => fileInput.current?.click()}>{t('Import from markdown tracker')}</button>
    <input ref={fileInput} type="file" accept=".md,.markdown,text/markdown" hidden onChange={(event) => {
      const [file] = event.currentTarget.files ?? [];
      event.currentTarget.value = '';
      if (file) filePicked({ file });
    }} />
    {summary && <p role="status">
      {t(summary.imported === 1 ? 'Imported {count} task.' : 'Imported {count} tasks.', { count: number(summary.imported) })}
      {summary.duplicates > 0 && <> {t('{count} already tracked.', { count: number(summary.duplicates) })}</>}
    </p>}
    {error && <p role="alert">{t(error)}</p>}
    {preview && <section className="difm-card difm-task-section">
      <h2>{t('Review tracker import')}</h2>
      <p>{t('{imported} to import · {tracked} already tracked · {ignored} unreadable or incomplete', {
        imported: number(count), tracked: number(preview.rows.length - count), ignored: number(preview.ignored),
      })}</p>
      <TrackerPreviewRows preview={preview} type={type} />
      <div className="difm-page-actions">
        <button type="button" className="difm-button is-primary" disabled={busy || !count} onClick={confirm}>{t('Confirm import')}</button>
        <button type="button" className="difm-button" disabled={busy} onClick={() => setPreview(undefined)}>{t('Cancel')}</button>
      </div>
    </section>}
  </div>;
}

import { useRef, useState } from 'react';
import type { ListedTaskType, TasksBridge } from '../../../contracts/tasks.ts';
import { maxTrackerBytes, type TrackerPreview } from '../../../contracts/tracker.ts';
import { displayStatus } from './TaskBoard.tsx';
import { useTaskAction } from './task-query.ts';

function TrackerPreviewRows({ preview, type }: { preview: TrackerPreview; type: ListedTaskType }) {
  return <div className="difm-task-table difm-import-table"><table>
    <thead><tr><th scope="col">Company</th><th scope="col">Role</th><th scope="col">Tracker status</th><th scope="col">Import as</th></tr></thead>
    <tbody>{preview.rows.map((row) => <tr key={row.line}>
      <td>{row.company}</td><td>{row.role}</td><td>{row.trackerStatus}</td>
      <td>{row.duplicate ? 'Already tracked' : displayStatus({ status: row.status, type })}</td>
    </tr>)}</tbody>
  </table></div>;
}

export function TrackerImport({ bridge, type }: { bridge: TasksBridge; type: ListedTaskType }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<TrackerPreview>();
  const [summary, setSummary] = useState('');
  const { run, error, busy } = useTaskAction();
  const count = preview?.rows.filter((row) => !row.duplicate).length ?? 0;
  const filePicked = ({ file }: { file: File }) => {
    setPreview(undefined);
    setSummary('');
    run({ work: async () => {
      if (!file.size || file.size > maxTrackerBytes) throw new Error('Choose a markdown tracker up to 1 MiB.');
      setPreview(await bridge.previewTracker({ markdown: await file.text() }));
    } });
  };
  const confirm = () => run({ work: async () => {
    if (!preview) return;
    const { imported, duplicates } = await bridge.confirmTracker({ token: preview.token });
    setSummary(`Imported ${imported} ${imported === 1 ? 'task' : 'tasks'}.${duplicates ? ` ${duplicates} already tracked.` : ''}`);
    setPreview(undefined);
  } });
  return <div className="difm-import">
    <button type="button" className="difm-button" disabled={busy} onClick={() => fileInput.current?.click()}>Import from markdown tracker</button>
    <input ref={fileInput} type="file" accept=".md,.markdown,text/markdown" hidden onChange={(event) => {
      const [file] = event.currentTarget.files ?? [];
      event.currentTarget.value = '';
      if (file) filePicked({ file });
    }} />
    {summary && <p role="status">{summary}</p>}
    {error && <p role="alert">{error}</p>}
    {preview && <section className="difm-card difm-task-section">
      <h2>Review tracker import</h2>
      <p>{count} to import · {preview.rows.length - count} already tracked · {preview.ignored} unreadable or incomplete</p>
      <TrackerPreviewRows preview={preview} type={type} />
      <div className="difm-page-actions">
        <button type="button" className="difm-button is-primary" disabled={busy || !count} onClick={confirm}>Confirm import</button>
        <button type="button" className="difm-button" disabled={busy} onClick={() => setPreview(undefined)}>Cancel</button>
      </div>
    </section>}
  </div>;
}

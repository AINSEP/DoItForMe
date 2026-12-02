import { diagnostic } from '../../i18n/diagnostics.ts';
import { useI18n, useT } from '@jini-ai/ui';
import { pluginTranslator, usePluginText } from '../../i18n/plugin-text.ts';
import { useState, type FormEvent } from 'react';
import { taskStatuses, type ListedTaskType, type Task, type TaskStatus, type TasksBridge } from '../../../contracts/tasks.ts';
import { displayStatus } from './TaskBoard.tsx';
import { useTaskAction } from './task-query.ts';

type EditorProps = { bridge: TasksBridge; types: readonly ListedTaskType[]; task?: Task | undefined; onClose: () => void; onSave: (id: string) => void };

function readForm({ form, type, status }: { form: FormData; type: ListedTaskType; status: TaskStatus }) {
  const text = (key: string) => String(form.get(key) ?? '').trim();
  return {
    title: text('title'), status, sourceUrl: text('url') || null,
    ...(form.has('reason') ? { reason: text('reason') } : {}),
    ...(form.has('evidence') ? { evidence: text('evidence') } : {}),
    fields: Object.fromEntries(type.fields.map(({ key }) => [key, text(`field-${key}`)])),
  };
}

function CustomField({ field, task, type }: { field: ListedTaskType['fields'][number]; task: Task | undefined; type: ListedTaskType }) {
  const t = usePluginText(type.i18n);
  const { key, label, required, multiline } = field;
  const attributes = { name: `field-${key}`, maxLength: 4000, required, defaultValue: task?.fields[key] };
  return <label className={multiline ? 'difm-task-wide' : undefined}>
    {t(label)}{multiline ? <textarea {...attributes} rows={6} /> : <input {...attributes} />}
  </label>;
}

function TaskEditorFields({ type, task, status, onStatus }: {
  type: ListedTaskType; task: Task | undefined; status: TaskStatus; onStatus: (status: TaskStatus) => void;
}) {
  const t = useT();
  const typeText = usePluginText(type.i18n);
  return <>
    <label>{t('Title')}<input name="title" required maxLength={120} defaultValue={task?.title} /></label>
    <label>{t('Status')}<select value={status} onChange={(event) => onStatus(event.target.value as TaskStatus)}>
      {taskStatuses.map((status) => <option key={status} value={status}>{typeText(displayStatus({ status, type }))}</option>)}
    </select></label>
    <label>{t('Source URL')}<input name="url" type="url" maxLength={4000} defaultValue={task?.sourceUrl ?? ''} /></label>
    {type.fields.map((field) => <CustomField key={field.key} field={field} task={task} type={type} />)}
    {status === 'skipped' && <label className="difm-task-wide">{t('Reason for skipping')}
      <textarea name="reason" required maxLength={16000} rows={3} defaultValue={task?.reason ?? ''} />
    </label>}
    {status === 'submitted' && <label className="difm-task-wide">{t('Submission confirmation')}
      <textarea name="evidence" required maxLength={16000} rows={3} defaultValue={task?.evidence ?? ''}
        placeholder={t('Confirmation URL, reference number, or screenshot reference')} />
    </label>}
  </>;
}

export function TaskEditor({ bridge, types, task, onClose, onSave }: EditorProps) {
  const t = useT();
  const [typeId, setType] = useState(task?.typeId ?? types[0]?.id);
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'new');
  const type = types.find(({ id }) => id === typeId);
  if (!type) return <section className="difm-card difm-task-section">
    <p>{t('No task type is available for creation.')}</p>
    <button type="button" className="difm-button" onClick={onClose}>{t('Back to tasks')}</button>
  </section>;
  return <TaskEditorForm bridge={bridge} types={types} task={task} type={type} status={status}
    onType={setType} onStatus={setStatus} onClose={onClose} onSave={onSave} />;
}

function TaskEditorForm({ bridge, types, task, type, status, onType, onStatus, onClose, onSave }: Omit<EditorProps, 'task'> & {
  task: Task | undefined; type: ListedTaskType; status: TaskStatus; onType: (id: string) => void; onStatus: (status: TaskStatus) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const { error, busy, run } = useTaskAction();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = readForm({ form: new FormData(event.currentTarget), type, status });
    run({ work: async () => {
      const saved = task ? await bridge.update({ id: task.id, ...input }) : await bridge.create({ ...input, typeId: type.id });
      onSave(saved.id);
    } });
  };
  return <section className="difm-card difm-task-section">
    <h2>{task ? t('Edit task') : t('New task')}</h2>
    <form className="difm-task-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        {!task && types.length > 1 && <label>{t('Type')}<select value={type.id} onChange={(event) => onType(event.target.value)}>
          {types.map((type) => <option key={type.id} value={type.id}>{pluginTranslator(type.i18n, i18n)(type.name)}</option>)}
        </select></label>}
        <TaskEditorFields type={type} task={task} status={status} onStatus={onStatus} />
      </fieldset>
      {error && <p role="alert">{diagnostic(error, t)}</p>}
      <div className="difm-page-actions">
        <button type="submit" className="difm-button is-primary" disabled={busy}>{task ? t('Save changes') : t('Create task')}</button>
        <button type="button" className="difm-button" disabled={busy} onClick={onClose}>{t('Cancel')}</button>
      </div>
    </form>
  </section>;
}

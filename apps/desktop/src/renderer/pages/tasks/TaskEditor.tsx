import { agentControl } from '../../page-publication.ts';
import { PriorityField } from '../../../features/first-call/renderer/index.ts';
import { diagnostic } from '../../i18n/diagnostics.ts';
import { useI18n, useT } from '@jini-ai/ui';
import { pluginTranslator, usePluginText } from '../../i18n/plugin-text.ts';
import { useState, type FormEvent } from 'react';
import { Disclosure } from '../../components/Disclosure.tsx';
import { DialogForm, WorkspaceDialog } from '../../shared/WorkspaceDialog.tsx';
import { taskStatuses, todoTypeId, type ListedTaskType, type Task, type TaskStatus, type TasksBridge } from '../../../contracts/tasks.ts';
import { displayStatus } from './TaskBoard.tsx';
import { useTaskAction } from '../../shared/task-query.ts';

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
  if (type.id === todoTypeId && key === 'priority') return <PriorityField name="field-priority" value={task?.fields.priority} />;
  const attributes = { name: `field-${key}`, maxLength: 4000, required, defaultValue: task?.fields[key] };
  return <label className={multiline ? 'difm-task-wide' : undefined}>
    {t(label)}{multiline ? <textarea {...attributes} rows={6} /> : <input {...attributes} {...(type.id === todoTypeId && key === 'due-date' ? agentControl('task-due-date', t(label)) : {})} />}
  </label>;
}

function StatusEvidence({ status, task }: { status: TaskStatus; task: Task | undefined }) {
  const t = useT();
  if (status === 'skipped') return <label className="difm-task-wide">{t('Reason for skipping')}
    <textarea name="reason" required maxLength={16000} rows={3} defaultValue={task?.reason ?? ''} />
  </label>;
  if (status === 'submitted') return <label className="difm-task-wide">{t('Submission confirmation')}
    <textarea name="evidence" required maxLength={16000} rows={3} defaultValue={task?.evidence ?? ''}
      placeholder={t('Confirmation URL, reference number, or screenshot reference')} />
  </label>;
  return null;
}

const essentialFieldKeys = new Set(['priority', 'due-date']);

function TaskEditorFields({ type, task, status, onStatus }: {
  type: ListedTaskType; task: Task | undefined; status: TaskStatus; onStatus: (status: TaskStatus) => void;
}) {
  const t = useT();
  const typeText = usePluginText(type.i18n);
  const essential = type.fields.filter(({ key, required }) => required || essentialFieldKeys.has(key));
  const more = type.fields.filter((field) => !essential.includes(field));
  const filled = more.some(({ key }) => task?.fields[key]) || Boolean(task?.sourceUrl);
  return <>
    <label className="difm-task-wide">{t('Title')}<input name="title" required maxLength={120} data-jini-autofocus defaultValue={task?.title} /></label>
    {essential.map((field) => <CustomField key={field.key} field={field} task={task} type={type} />)}
    <Disclosure defaultOpen={filled || status !== 'new'}>
      <label>{t('Status')}<select value={status} onChange={(event) => onStatus(event.target.value as TaskStatus)}>
        {taskStatuses.map((status) => <option key={status} value={status}>{typeText(displayStatus({ status, type }))}</option>)}
      </select></label>
      <label>{t('Source URL')}<input name="url" type="url" maxLength={4000} defaultValue={task?.sourceUrl ?? ''} /></label>
      {more.map((field) => <CustomField key={field.key} field={field} task={task} type={type} />)}
      <StatusEvidence status={status} task={task} />
    </Disclosure>
  </>;
}

export function TaskEditor({ bridge, types, task, onClose, onSave }: EditorProps) {
  const t = useT();
  const [typeId, setType] = useState(task?.typeId ?? types[0]?.id);
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'new');
  const type = types.find(({ id }) => id === typeId);
  if (!type) return <WorkspaceDialog title={t('New task')} onClose={onClose} iconClose>
    <div className="difm-dialog-layout"><div className="difm-dialog-body" role="status">{t('No task type is available for creation.')}</div></div>
  </WorkspaceDialog>;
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
  return <WorkspaceDialog title={t(task ? 'Edit task' : 'New task')} pending={busy} onClose={onClose} iconClose>
    <DialogForm onSubmit={submit} actions={<>
      {task && <button type="button" {...agentControl('task-edit-cancel', t('Cancel'))} onClick={onClose}>{t('Cancel')}</button>}
      <button type="submit" className="difm-button is-primary" disabled={busy}>{t(task ? 'Save changes' : 'Create task')}</button>
    </>}>
      <fieldset className="difm-task-form" disabled={busy}>
        {!task && types.length > 1 && <label>{t('Type')}<select value={type.id} onChange={(event) => onType(event.target.value)}>
          {types.map((type) => <option key={type.id} value={type.id}>{pluginTranslator(type.i18n, i18n)(type.name)}</option>)}
        </select></label>}
        <TaskEditorFields type={type} task={task} status={status} onStatus={onStatus} />
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </DialogForm>
  </WorkspaceDialog>;
}

import type { TaskUi } from '../ui.ts';
import { useState, type FormEvent, type ReactNode } from 'react';
import { taskStatuses, todoTypeId, type ListedTaskType, type Task, type TaskDependency, type TaskStatus, type TasksBridge } from '@difm/contracts';
import { TaskDependencies } from './TaskDependencies.tsx';
import { displayStatus } from './TaskBoard.tsx';
import { dueDay, dueTime } from '../../core/query.ts';

type EditorProps = { bridge: TasksBridge; types: readonly ListedTaskType[]; task?: Task | undefined; onClose: () => void; onSave: (id: string) => void;
  /** Opens the editor with this field in view and focused instead of the title. */
  focusField?: string | undefined };

function readForm({ form, type, status }: { form: FormData; type: ListedTaskType; status: TaskStatus }) {
  const text = (key: string) => String(form.get(key) ?? '').trim();
  return {
    title: text('title'), status, sourceUrl: text('url') || null,
    ...(form.has('reason') ? { reason: text('reason') } : {}),
    ...(form.has('evidence') ? { evidence: text('evidence') } : {}),
    fields: Object.fromEntries(type.fields.map(({ key }) => [key, text(`field-${key}`)])),
  };
}

function taskChanges(original: Task, values: ReturnType<typeof readForm>) {
  const { fields, ...details } = values;
  const changed = Object.entries(fields).filter(([key, value]) => value !== (original.fields[key] ?? ''));
  const edits = Object.entries(details).filter(([key, value]) => value !== original[key as keyof typeof details]);
  return { id: original.id, ...Object.fromEntries(edits), fields: Object.fromEntries(changed) };
}

function fieldAttributes({ key, required }: ListedTaskType['fields'][number], task: Task | undefined, focused?: boolean) {
  return { name: `field-${key}`, maxLength: 4000, required, defaultValue: task?.fields[key], ...(focused && { 'data-jini-autofocus': '' }) };
}

function CustomField({ ui, field, task, type, focused }: { field: ListedTaskType['fields'][number]; task: Task | undefined; type: ListedTaskType; focused?: boolean } & { ui: TaskUi }) {
  const { PriorityField, usePluginText } = ui;
  const t = usePluginText(type.i18n);
  const { key, label, required, multiline } = field;
  if (type.id === todoTypeId && key === 'priority') return <PriorityField name="field-priority" value={task?.fields.priority} />;
  if (type.id === todoTypeId && key === 'due-date') return <TaskDueDate ui={ui} initial={task?.fields[key]} label={t(label)} required={required} />;
  const attributes = fieldAttributes(field, task, focused);
  return <label className={multiline ? 'difm-task-wide' : undefined}>
    {t(label)}{multiline ? <textarea {...attributes} rows={6} /> : <input {...attributes} />}
  </label>;
}

/** A stored date the way other dates read. Other text is shown as it is. */
function shownDue(value: string, locale: string | undefined) {
  if (dueDay.safeParse(value).success) return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
  if (!dueTime.safeParse(value).success) return value;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function TaskDueDate({ ui, initial = '', label, required }: { ui: TaskUi; initial?: string; label: string; required?: boolean }) {
  const { DatePicker, agentControl, useI18n } = ui;
  const { t, locale } = useI18n();
  const [value, setValue] = useState(initial);
  // The field holds the stored text while it has focus, so typing edits exactly what is saved.
  const [editing, setEditing] = useState(false);
  const date = /^\d{4}-\d{2}-\d{2}/u.exec(value)?.[0] ?? '';
  const typed = value.trim();
  // A task saved with other text can still be edited; only a changed value has to be a real date.
  const wrong = value !== initial && typed !== '' && !dueDay.safeParse(typed).success && !dueTime.safeParse(typed).success;
  const problem = wrong ? t('Use a date like 2030-05-14, or a date and time like 2030-05-14T09:00-04:00.') : '';
  return <div className="difm-date-field">
    <label>{label}<input value={editing ? value : shownDue(value, locale)} onChange={(event) => setValue(event.currentTarget.value)} required={required}
      onFocus={() => setEditing(true)} onBlur={() => setEditing(false)} ref={(input) => input?.setCustomValidity(problem)}
      maxLength={4000} placeholder={t('YYYY-MM-DD')} {...agentControl('task-due-date', label)} /></label>
    <input type="hidden" name="field-due-date" value={value} />
    <DatePicker date={date} onSelect={(next) => {
      // Preserve a due time and offset when the user changes only the day in the calendar.
      setValue(next && dueTime.safeParse(typed).success ? next + typed.slice(10) : next);
    }} />
  </div>;
}

function StatusEvidence({ ui, status, task }: { status: TaskStatus; task: Task | undefined } & { ui: TaskUi }) {
  const { useT } = ui;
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

function TaskEditorFields({ ui, type, task, status, onStatus, dependenciesField, focusField }: {
  type: ListedTaskType; task: Task | undefined; status: TaskStatus; onStatus: (status: TaskStatus) => void; dependenciesField: ReactNode; focusField?: string | undefined;
} & { ui: TaskUi }) {
  const { Disclosure, usePluginText, useT } = ui;
  const t = useT();
  const typeText = usePluginText(type.i18n);
  const essential = type.fields.filter(({ key, required }) => required || essentialFieldKeys.has(key));
  const more = type.fields.filter((field) => !essential.includes(field));
  const filled = more.some(({ key }) => key === focusField || task?.fields[key]) || Boolean(task?.sourceUrl);
  return <>
    <label className="difm-task-wide">{t('Title')}<input name="title" required maxLength={120} data-jini-autofocus={focusField ? undefined : true} defaultValue={task?.title} /></label>
    {essential.map((field) => <CustomField ui={ui} key={field.key} field={field} task={task} type={type} />)}
    {dependenciesField}
    <Disclosure defaultOpen={filled || status !== 'new'}>
      <label>{t('Status')}<select value={status} onChange={(event) => onStatus(event.target.value as TaskStatus)}>
        {taskStatuses.map((status) => <option key={status} value={status}>{typeText(displayStatus({ status, type }))}</option>)}
      </select></label>
      <label>{t('Source URL')}<input name="url" type="url" maxLength={4000} defaultValue={task?.sourceUrl ?? ''} /></label>
      {more.map((field) => <CustomField ui={ui} key={field.key} field={field} task={task} type={type} focused={field.key === focusField} />)}
      <StatusEvidence ui={ui} status={status} task={task} />
    </Disclosure>
  </>;
}

export function TaskEditor({ ui, bridge, types, task, focusField, onClose, onSave }: EditorProps & { ui: TaskUi }) {
  const { WorkspaceDialog, useT } = ui;
  const t = useT();
  // A live refresh can replace the detail record while the form still holds the original values.
  const [original] = useState(task);
  const [typeId, setType] = useState(task?.typeId ?? types[0]?.id);
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'new');
  const type = types.find(({ id }) => id === typeId);
  if (!type) return <WorkspaceDialog title={t('New task')} onClose={onClose} iconClose>
    <div className="difm-dialog-layout"><div className="difm-dialog-body" role="status">{t('No task type is available for creation.')}</div></div>
  </WorkspaceDialog>;
  return <TaskEditorForm ui={ui} bridge={bridge} types={types} task={original} focusField={focusField} type={type} status={status}
    onType={setType} onStatus={setStatus} onClose={onClose} onSave={onSave} />;
}

function EditorDependencies({ ui, bridge, task, dependencies, onChange, busy }: {
  ui: TaskUi; bridge: TasksBridge; task: Task | undefined; dependencies: TaskDependency[] | undefined;
  onChange: (dependencies: TaskDependency[]) => void; busy: boolean;
}) {
  return <TaskDependencies ui={ui} bridge={bridge} taskId={task?.id}
    value={dependencies ?? task?.waitsFor ?? []} onChange={onChange} disabled={busy} />;
}

function editorLabels(ui: TaskUi, type: ListedTaskType, editing: boolean, i18n: ReturnType<TaskUi['useI18n']>) {
  const { t } = i18n;
  if (type.id === todoTypeId) return { title: t(editing ? 'Edit task' : 'New task'), saveLabel: t(editing ? 'Save changes' : 'Create task') };
  const item = ui.pluginTranslator(type.i18n, i18n)(type.name);
  return { title: t(editing ? 'Edit {item}' : 'New {item}', { item }), saveLabel: editing ? t('Save changes') : t('Create {item}', { item }) };
}

function TaskEditorForm({ ui, bridge, types, task, type, status, focusField, onType, onStatus, onClose, onSave }: Omit<EditorProps, 'task'> & {
  task: Task | undefined; type: ListedTaskType; status: TaskStatus; onType: (id: string) => void; onStatus: (status: TaskStatus) => void;
} & { ui: TaskUi }) {
  const { DialogForm, WorkspaceDialog, agentControl, pluginTranslator, useI18n, useTaskAction } = ui;
  const i18n = useI18n();
  const { t } = i18n;
  const { title, saveLabel } = editorLabels(ui, type, Boolean(task), i18n);
  const { error, busy, run } = useTaskAction();
  const [dependencies, setDependencies] = useState<TaskDependency[]>();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = readForm({ form: new FormData(event.currentTarget), type, status });
    const dependencyIds = dependencies?.map(({ id }) => id);
    run({ work: async () => {
      const saved = task
        ? await ui.invoke('task.update', { ...taskChanges(task, values), dependencyIds })
        : await ui.invoke('task.create', { ...values, typeId: type.id, dependencyIds });
      onSave(saved.id);
    } });
  };
  return <WorkspaceDialog title={title} pending={busy} onClose={onClose} iconClose>
    <DialogForm onSubmit={submit} actions={<>
      {task && <button type="button" {...agentControl('task-edit-cancel', t('Cancel'))} onClick={onClose}>{t('Cancel')}</button>}
      <button type="submit" className="difm-button is-primary" disabled={busy}>{saveLabel}</button>
    </>}>
      <fieldset className="difm-task-form" disabled={busy}>
        {!task && types.length > 1 && <label>{t('Type')}<select value={type.id} onChange={(event) => onType(event.target.value)}>
          {types.map((type) => <option key={type.id} value={type.id}>{pluginTranslator(type.i18n, i18n)(type.name)}</option>)}
        </select></label>}
        <TaskEditorFields ui={ui} type={type} task={task} status={status} onStatus={onStatus} focusField={focusField}
          dependenciesField={<EditorDependencies {...{ ui, bridge, task, dependencies, busy }} onChange={setDependencies} />} />
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </DialogForm>
  </WorkspaceDialog>;
}

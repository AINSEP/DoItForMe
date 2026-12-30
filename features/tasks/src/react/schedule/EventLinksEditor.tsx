import type { EventLinkConfig, EventLinkTarget } from '../../core/event-links/settings.ts';
import { eventLinkCopy as copy } from '../../core/tasks-i18n.ts';
import type { TaskUi } from '../ui.ts';
import { useState } from 'react';

function optionalText(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function formConfig(data: FormData): EventLinkConfig {
  const details = optionalText(data, 'details');
  const priority = optionalText(data, 'priority') as EventLinkConfig['priority'];
  const labels = optionalText(data, 'labels')?.split(',').map((label) => label.trim()).filter(Boolean);
  return {
    name: String(data.get('name')), targetId: String(data.get('targetId')),
    profile: data.get('profile') === 'github' ? 'github' : 'standard',
    priority, labels,
    fields: { title: String(data.get('title')), fallbackTitle: String(data.get('fallback')), details },
  };
}

export function EventLinksEditor({ ui, targets, save, close }: {
  ui: TaskUi; targets: EventLinkTarget[]; save: (input: EventLinkConfig) => void; close: () => void;
}) {
  const { WorkspaceDialog, DialogForm, useT } = ui;
  const t = useT();
  const [targetId, setTarget] = useState(targets[0]?.id ?? '');
  const target = targets.find(({ id }) => id === targetId);
  return <WorkspaceDialog title={t(copy.create)} onClose={close} iconClose>
    <DialogForm onSubmit={(event) => { event.preventDefault(); save(formConfig(new FormData(event.currentTarget))); }}
      actions={<button className="difm-button is-primary" type="submit" disabled={!targetId}>{t(copy.create)}</button>}>
      <div className="difm-schedule-form">
        <label>{t(copy.name)}<input name="name" required maxLength={120} data-jini-autofocus /></label>
        <label>{t(copy.target)}<select name="targetId" required value={targetId} onChange={(event) => setTarget(event.currentTarget.value)}>
          {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>{t(copy.profile)}<select name="profile">
          <option value="standard">{t(copy.standard)}</option><option value="github">{t(copy.github)}</option>
        </select></label>
        <label>{t(copy.titleField)}<input name="title" required maxLength={120} defaultValue="title" /></label>
        <label>{t(copy.detailsField)}<input name="details" maxLength={120} /></label>
        <label>{t(copy.fallback)}<input name="fallback" required maxLength={120} /></label>
        {target?.priority && <label>{t(copy.priority)}<select name="priority" required={target.priorityRequired}>
          <option value="">{t(copy.none)}</option><option value="low">{t(copy.low)}</option>
          <option value="normal">{t(copy.normal)}</option><option value="high">{t(copy.high)}</option>
        </select></label>}
        <label>{t(copy.labels)}<input name="labels" maxLength={500} /></label>
      </div>
    </DialogForm>
  </WorkspaceDialog>;
}

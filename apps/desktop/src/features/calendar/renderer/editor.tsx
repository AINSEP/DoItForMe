import { agentControl } from '../../../renderer/page-publication.ts';
import { useT } from '@jini-ai/ui';
import { useState } from 'react';
import { DialogForm, WorkspaceDialog } from '../../../renderer/components/WorkspaceDialog.tsx';
import { createEvent, type CalendarActions, type GoogleEvent, type Span } from '../contracts/index.ts';

type EventInput = CalendarActions['create'][0];
export type EventDraft = Span & { event?: GoogleEvent; allDay: boolean };

function fieldValue(value: string) {
  return value.length === 10 ? value : value.slice(0, 19);
}

export function CalendarEditor({ draft, close, save }: { draft: EventDraft; close: () => void; save: (input: EventInput) => void }) {
  const t = useT();
  const [error, setError] = useState(false);
  const [allDay, setAllDay] = useState(draft.allDay);
  const [title, setTitle] = useState(draft.event?.title ?? '');
  const [start, setStart] = useState(fieldValue(draft.start));
  const [end, setEnd] = useState(fieldValue(draft.end));
  return <WorkspaceDialog title={t(draft.event ? 'Edit event' : 'New event')} size="small" onClose={close}>
    <DialogForm actions={<><button type="button" {...agentControl('calendar-event-cancel', t('Cancel'))} onClick={close}>{t('Cancel')}</button><button type="submit">{t('Review changes')}</button></>}
      onSubmit={(event) => {
        event.preventDefault();
        const args = {
          title, start: allDay ? start : new Date(start).toJSON(), end: allDay ? end : new Date(end).toJSON(),
          sendUpdates: new FormData(event.currentTarget).get('sendUpdates'),
        };
        const parsed = createEvent.safeParse(args);
        if (!parsed.success) { setError(true); return; }
        close();
        save(parsed.data);
      }}>
      <div className="difm-calendar-form">
        <label>{t('Title')}<input {...agentControl('calendar-event-title', t('Title'))} required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <label className="difm-calendar-checkbox"><input type="checkbox" {...agentControl('calendar-event-all-day', t('All day'))} checked={allDay} onChange={(event) => {
          const next = event.target.checked;
          setAllDay(next);
          setStart(next ? start.slice(0, 10) : start + 'T09:00');
          setEnd(next ? end.slice(0, 10) : end + 'T09:00');
        }} />{t('All day')}</label>
        <div className="difm-calendar-form-dates">
          <label>{t('Start')}<input required type={allDay ? 'date' : 'datetime-local'} {...agentControl('calendar-event-start', t('Start'))} value={start} onChange={(event) => setStart(event.target.value)} /></label>
          <label>{t(allDay ? 'End date (exclusive)' : 'End')}<input required type={allDay ? 'date' : 'datetime-local'} {...agentControl('calendar-event-end', t('End'))} value={end} onChange={(event) => setEnd(event.target.value)} /></label>
        </div>
        <label>{t('Notify guests')}<select {...agentControl('calendar-event-notify', t('Notify guests'))} name="sendUpdates" defaultValue="none">
          <option value="none">{t('No notifications')}</option>
          <option value="all">{t('All guests')}</option>
          <option value="externalOnly">{t('External guests only')}</option>
        </select></label>
        {error && <p role="alert">{t('Enter a title and an end after the start.')}</p>}
      </div>
    </DialogForm>
  </WorkspaceDialog>;
}

export function MoveTaskDialog({ date, close, move }: { date: string; close: () => void; move: (date: string) => void }) {
  const t = useT();
  return <WorkspaceDialog title={t('Move task due date')} size="small" onClose={close}>
    <DialogForm actions={<><button type="button" onClick={close}>{t('Cancel')}</button><button type="submit">{t('Save')}</button></>}
      onSubmit={(event) => {
        event.preventDefault();
        const next = new FormData(event.currentTarget).get('date');
        if (typeof next === 'string') { close(); move(next); }
      }}>
      <label className="difm-calendar-form">{t('Due date')}<input type="date" name="date" required defaultValue={date} /></label>
    </DialogForm>
  </WorkspaceDialog>;
}

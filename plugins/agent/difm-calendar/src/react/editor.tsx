import { useRef, useState } from 'react';
import { createEvent, span } from '../core/schemas.mts';
import type { CalendarActions, LocalEvent, Span } from '@difm/contracts/calendar';
import type { CalendarUi } from '../../../../../apps/desktop/src/renderer/composition/calendar-ui.ts';

type EventInput = CalendarActions['create'][0];
export type EventDraft = Span & { event?: LocalEvent; allDay: boolean };

function fieldValue(value: string) {
  return value.length === 10 ? value : value.slice(0, 19);
}

export function CalendarEditor({ ui, draft, close, save, remove, busy }: {
  ui: CalendarUi; draft: EventDraft; close: () => void; save: (input: EventInput) => Promise<boolean>; remove?: () => Promise<boolean>; busy: boolean;
}) {
  const { useT, agentControl } = ui;
  const t = useT();
  const [error, setError] = useState(false);
  const [allDay, setAllDay] = useState(draft.allDay);
  const [start, setStart] = useState(fieldValue(draft.start));
  const [end, setEnd] = useState(fieldValue(draft.end));
  // Date inputs discard the clock. Keep it per draft, including whether a next-day
  // end was real or just the exclusive boundary for a same-day appointment.
  const timed = useRef({ start: 'T09:00', end: 'T10:00', overnight: false });
  function toggleAllDay(next: boolean) {
    const day = start.slice(0, 10);
    const last = end.slice(0, 10);
    const nextDay = day && new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
    setAllDay(next);
    if (next) {
      timed.current = {
        start: start.slice(10) || timed.current.start,
        end: end.slice(10) || timed.current.end,
        overnight: last > day,
      };
      setStart(day);
      setEnd(last && last <= day ? nextDay : last);
    } else {
      const endDay = last === nextDay && !timed.current.overnight ? day : last;
      setStart(day && day + timed.current.start);
      setEnd(endDay && endDay + timed.current.end);
    }
  }
  return <section className="difm-calendar-details" aria-label={t(draft.event ? 'Edit event' : 'New event')}>
    <h2>{t(draft.event ? 'Edit event' : 'New event')}</h2>
    <form className="difm-calendar-form" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const args = {
        title: form.get('title'), location: form.get('location'), notes: form.get('notes'),
        start: allDay ? start : new Date(start).toJSON(), end: allDay ? end : new Date(end).toJSON(),
        timeZone: form.get('timeZone'),
      };
      const parsed = createEvent.safeParse(args);
      if (!parsed.success || !span.safeParse(args).success) { setError(true); return; }
      void save(parsed.data).then((ok) => { if (ok) close(); });
    }}>
      <label>{t('Title')}<input name="title" {...agentControl('calendar-event-title', t('Title'))} required maxLength={160} defaultValue={draft.event?.title} /></label>
      <label className="difm-calendar-checkbox"><input type="checkbox" {...agentControl('calendar-event-all-day', t('All day'))} checked={allDay}
        onChange={(event) => toggleAllDay(event.target.checked)} />{t('All day')}</label>
      <div className="difm-calendar-form-dates">
        <label>{t('Start')}<input required type={allDay ? 'date' : 'datetime-local'} {...agentControl('calendar-event-start', t('Start'))} value={start} onChange={(event) => setStart(event.target.value)} /></label>
        <label>{t(allDay ? 'End date (exclusive)' : 'End')}<input required type={allDay ? 'date' : 'datetime-local'} {...agentControl('calendar-event-end', t('End'))} value={end} onChange={(event) => setEnd(event.target.value)} /></label>
      </div>
      <label>{t('Time zone')}<input name="timeZone" required maxLength={80} defaultValue={draft.event?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone} /></label>
      <label>{t('Location')}<input name="location" maxLength={1024} defaultValue={draft.event?.location} /></label>
      <label>{t('Notes')}<textarea name="notes" maxLength={8192} defaultValue={draft.event?.notes} /></label>
      {error && <p role="alert">{t('Enter a title and an end after the start.')}</p>}
      <div className="difm-calendar-actions">
        <button type="button" {...agentControl('calendar-event-cancel', t('Cancel'))} onClick={close}>{t('Cancel')}</button>
        {remove && <button type="button" disabled={busy} onClick={() => { void remove().then((ok) => { if (ok) close(); }); }}>{t('Move to Trash')}</button>}
        <button type="submit" disabled={busy}>{t('Save')}</button>
      </div>
    </form>
  </section>;
}

export function MoveTaskDialog({ ui, date, close, move }: { ui: CalendarUi; date: string; close: () => void; move: (date: string) => void }) {
  const { useT, DialogForm, WorkspaceDialog } = ui;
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

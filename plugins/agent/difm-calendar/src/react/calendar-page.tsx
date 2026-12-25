import type { CalendarPagePorts, CalendarUi } from '../../../../../apps/desktop/src/renderer/composition/calendar-ui.ts';
import type FullCalendar from '@fullcalendar/react';
import type { EventChangeArg } from '@fullcalendar/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readCalendarHash } from '../core/schemas.mts';
import type { CalendarEntry } from '@difm/contracts/calendar';
import { CalendarEditor, MoveTaskDialog, type EventDraft } from './editor.tsx';
import { CalendarGrid } from './grid.tsx';
import { CalendarSidePanel } from './side-panel.tsx';
import { useCalendarState } from './state.ts';
import { noViewHistory, recordView, stepBack, type ShownView } from './view-history.ts';
import './calendar.css';

type CalendarState = ReturnType<typeof useCalendarState>;

function CalendarHeader({ ui, state, create }: { ui: CalendarUi; state: CalendarState; create: () => void }) {
  const t = ui.useT();
  const { context, data, notice, refreshing, saving, refresh } = state;
  return <>
    <header className="difm-calendar-header">
      <div>
        <h1 id="calendar-title">{t('Calendar')}</h1>
      </div>
      <div className="difm-calendar-actions">
        <ui.IconButton label={t('Refresh calendar')} icon="refresh-line" disabled={refreshing || !context?.range}
          onClick={() => { void refresh(); }} />
        <ui.IconButton label={t('New event')} {...ui.agentControl('calendar-new-event', t('New event'))} icon="add-line" disabled={!data.canCreate || saving}
          onClick={create} />
      </div>
    </header>
    {notice && <p className="difm-calendar-notice" role={notice.error ? 'alert' : 'status'}>{t(notice.text)}</p>}
    {refreshing && <p className="difm-calendar-notice" role="status">{t('Refreshing calendar…')}</p>}
  </>;
}

function useCalendarEditing(ports: CalendarPagePorts, { data, save, saving, clearNotice }: CalendarState) {
  const { bridge, ui } = ports;
  const calendar = useRef<FullCalendar>(null);
  const [draft, setDraft] = useState<EventDraft>();
  const [task, setTask] = useState<Extract<CalendarEntry, { source: 'task' }>>();
  // Clear the previous operation only when opening a draft so a failed save stays visible.
  const openDraft = (next: EventDraft) => {
    clearNotice();
    setDraft(next);
  };
  const edit = (entry: CalendarEntry) => {
    if (entry.source === 'task') setTask(entry);
    if (entry.source === 'event') {
      const api = calendar.current?.getApi();
      const start = entry.allDay ? entry.start : api?.formatIso(entry.start) ?? entry.start;
      const end = entry.allDay ? entry.end : api?.formatIso(entry.end) ?? entry.end;
      openDraft({ start, end, allDay: entry.allDay, event: entry });
    }
  };
  const move = (id: string, date: string) => save(() => bridge.request({ action: 'moveTask', input: { id, date } }));

  const shift = ({ event, oldEvent, revert }: EventChangeArg) => {
    const entry = data.entries.find(({ id }) => id === event.id);
    const { startStr: start, endStr: end } = event;
    revert();
    if (!entry || !start || saving) return;
    if (entry.source === 'task' && oldEvent.startStr !== start) { void move(entry.taskId, start); return; }
    if (entry.source === 'event' && end) {
      void save(() => bridge.request({ action: 'update', input: { start: start.replace(/T(\d\d:\d\d)(?=Z|[+-])/u, 'T$1:00'), end: end.replace(/T(\d\d:\d\d)(?=Z|[+-])/u, 'T$1:00'), eventId: entry.eventId, etag: entry.etag } }));
    }
  };
  const create = () => {
    const api = calendar.current?.getApi();
    if (api) api.select({ start: api.formatIso(api.getDate()).slice(0, 10), allDay: true });
  };
  const event = draft?.event;
  const editor = draft && <CalendarEditor ui={ui} key={draft.event?.eventId ?? draft.start} draft={draft} busy={saving}
    close={() => setDraft(undefined)} save={(input) => event
      ? save(() => bridge.request({ action: 'update', input: { ...input, eventId: event.eventId, etag: event.etag } }))
      : save(() => bridge.request({ action: 'create', input }))}
    remove={event ? () => save(() => bridge.request({ action: 'delete', input: { eventId: event.eventId, etag: event.etag } })) : undefined} />;
  const dialog = task && <MoveTaskDialog ui={ui} date={task.start.slice(0, 10)} close={() => setTask(undefined)} move={(date) => { void move(task.taskId, date); }} />;
  return { calendar, openDraft, edit, shift, create, editor, dialog };
}

/** Held above the grid, which is drawn afresh when a link opens another date. */
function useViewHistory() {
  const [history, setHistory] = useState(noViewHistory);
  const record = useCallback((shown: ShownView) => setHistory((now) => recordView(now, shown)), []);
  const back = useCallback(() => setHistory(stepBack), []);
  return { previous: history.past.at(-1), record, back };
}

function eventSelection(ui: CalendarUi, entry?: CalendarEntry) {
  if (!entry) return {};
  const title = entry.title.slice(0, 240);
  if (entry.source === 'event') return ui.pageEntity({ kind: 'calendar-event', id: entry.eventId, revision: entry.etag, title }, true);
  const record = entry.source === 'task' ? { kind: 'task' as const, id: entry.taskId }
    : { kind: 'schedule' as const, id: entry.scheduleId };
  return ui.pageEntity({ ...record, revision: null, title }, true);
}

export default function CalendarPage(ports: CalendarPagePorts) {
  const { bridge, ui } = ports;
  const state = useCalendarState(ports);
  const { context, data: raw, saving, runRead, reportError } = state;
  const visibility = context?.visibility;
  const data = useMemo(() => ({
    ...raw, entries: raw.entries.filter((entry) => visibility?.[entry.source]),
  }), [raw, visibility]);
  const editing = useCalendarEditing(ports, state);
  const viewHistory = useViewHistory();
  const hash = ui.usePageHash();
  const linked = readCalendarHash(hash);
  const linkedId = linked?.id;
  useEffect(() => {
    if (linkedId) void bridge.request({ action: 'select', input: { id: linkedId } }).catch(reportError);
  }, [bridge, linkedId, reportError]);
  const select = (id: string | null) => { void bridge.request({ action: 'select', input: { id } }).catch(reportError); };
  // An explicit link can open details without enabling that entire source.
  const entry = raw.entries.find(({ id }) => id === context?.selected);
  return <section className="difm-calendar" aria-labelledby="calendar-title" {...ui.pageTab(context?.tab ?? 'events')} {...eventSelection(ui, entry)}>
    <CalendarHeader ui={ui} state={state} create={editing.create} />
    <div className="difm-calendar-layout">
      {context && <CalendarGrid ui={ui} key={linked?.date ?? 'calendar'} linkedDate={linked?.date} viewHistory={viewHistory} calendar={editing.calendar} bridge={bridge} context={context} data={data} saving={saving}
        reportError={reportError} runRead={runRead} createDraft={editing.openDraft} select={select} shift={editing.shift} />}
      <CalendarSidePanel ui={ui} editor={editing.editor} data={data} tab={editing.editor ? 'events' : context?.tab ?? 'events'} entry={entry} select={select} edit={editing.edit}
        tabTo={(tab) => { void bridge.request({ action: 'tab', input: { tab } }).catch(reportError); }}
        visibility={visibility} setVisibility={(change) => { void bridge.request({ action: 'visibility', input: change }).catch(reportError); }} />
    </div>
    {editing.dialog}
  </section>;
}

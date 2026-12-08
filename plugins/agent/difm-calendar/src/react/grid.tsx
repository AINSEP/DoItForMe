import FullCalendar from '@fullcalendar/react';
import type { CalendarApi, CustomButtonInput, EventApi, EventChangeArg, EventInput } from '@fullcalendar/core';
import es from '@fullcalendar/core/locales/es';
import dayGrid from '@fullcalendar/daygrid';
import timeGrid from '@fullcalendar/timegrid';
import interaction from '@fullcalendar/interaction';
import list from '@fullcalendar/list';
import type { CalendarUi } from '../../../../../apps/desktop/src/renderer/composition/calendar-ui.ts';
import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import type { CalendarBridge, CalendarContext, CalendarEntry, CalendarRead, Navigation, View } from '@difm/contracts/calendar';
import type { EventDraft } from './editor.tsx';
import { recurrenceLabel, sourceType } from './side-panel.tsx';

const timedClickMs = 30 * 60_000;
const plugins = [dayGrid, timeGrid, interaction, list];
const views = { month: 'dayGridMonth', week: 'timeGridWeek', day: 'timeGridDay', list: 'listWeek' } as const;
const names = { month: 'Month', week: 'Week', day: 'Day', list: 'List' } as const;

function toFullCalendar(entry: CalendarEntry, writable: boolean): EventInput {
  return {
    id: entry.id, title: entry.title, start: entry.start, allDay: entry.allDay,
    startEditable: entry.source === 'task' ? entry.allDay : entry.source === 'event' && writable,
    durationEditable: entry.source === 'event' && writable,
    ...(entry.source === 'event' && { end: entry.end }),
    classNames: ['difm-calendar-source-' + entry.source],
  };
}

function getRange(api: CalendarApi) {
  const view = (Object.keys(views) as View[]).find((key) => views[key] === api.view.type) ?? 'month';
  return {
    view, date: api.formatIso(api.getDate()).slice(0, 10),
    bounds: { start: api.formatIso(api.view.activeStart), end: api.formatIso(api.view.activeEnd),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
  };
}

type GridPorts = {
  calendar: RefObject<FullCalendar | null>; grid: RefObject<HTMLDivElement | null>; bridge: CalendarBridge; context: CalendarContext;
  reportError: (error: unknown) => void; runRead: (read: () => Promise<CalendarRead>) => Promise<void>;
};

function useCalendarNavigation({ calendar, grid, bridge, context, reportError, runRead }: GridPorts) {
  const currentKey = useRef('');
  const token = useRef<string | undefined>(undefined);
  const applying = useRef(false);
  const handled = useRef<string | undefined>(undefined);
  const showRange = useCallback((api: CalendarApi) => {
    const range = getRange(api);
    const key = JSON.stringify(range);
    if (currentKey.current === key && !token.current) return;
    currentKey.current = key;
    const ack = token.current;
    token.current = undefined;
    void runRead(() => bridge.request({ action: 'range', input: { ...range, ...(ack && { token: ack }) } }));
  }, [bridge, runRead]);

  useEffect(() => {
    const api = calendar.current?.getApi();
    const next = context?.navigation;
    if (!api || !next || handled.current === next.token) return;
    handled.current = next.token;
    applying.current = true;
    try {
      api.batchRendering(() => {
        if (next.view) api.changeView(views[next.view]);
        if (next.date) api.gotoDate(next.date);
        if (next.direction) api[next.direction]();
      });
    } finally { applying.current = false; }
    token.current = next.token;
    showRange(api);
  }, [context?.navigation, showRange]);

  useEffect(() => {
    for (const view of Object.keys(views)) {
      grid.current?.querySelector('.fc-' + view + 'View-button')?.setAttribute('aria-pressed', String((context?.range?.view ?? 'month') === view));
    }
  }, [context.range?.view, grid]);

  const navigate = useCallback((input: Navigation) => {
    void bridge.request({ action: 'navigate', input }).catch(reportError);
  }, [bridge, reportError]);
  return { navigate, rangeChanged: (api: CalendarApi) => { if (!applying.current) showRange(api); } };
}

export function CalendarGrid({ ui, data, saving, createDraft, select, shift, linkedDate, ...ports }: Omit<GridPorts, 'grid'> & {
  ui: CalendarUi; data: CalendarRead; saving: boolean; createDraft: (draft: EventDraft) => void; select: (id: string) => void;
  shift: (arg: EventChangeArg) => void; linkedDate?: string;
}) {
  const { t, locale } = ui.useI18n();
  const { calendar, context } = ports;
  const grid = useRef<HTMLDivElement>(null);
  const { navigate, rangeChanged } = useCalendarNavigation({ ...ports, grid });
  const { canCreate, canUpdate } = data;
  const buttons = useMemo<Record<string, CustomButtonInput>>(() => ({
    backRange: { icon: 'chevron-left', hint: t('Previous period'), click: () => navigate({ direction: 'prev' }) },
    nextRange: { icon: 'chevron-right', hint: t('Next period'), click: () => navigate({ direction: 'next' }) },
    todayRange: { text: t('Today'), hint: t('Go to today'), click: () => navigate({ direction: 'today' }) },
    ...Object.fromEntries((Object.keys(views) as View[]).map((view) => [view + 'View', {
      text: t(names[view]), hint: t(names[view]), click: () => navigate({ view }),
    }])),
  }), [t, navigate]);

  const entries = useMemo(() => data.entries.map((item) => toFullCalendar(item, canUpdate)), [data.entries, canUpdate]);
  const repeats = useMemo(() => new Map(data.entries.map((entry) => [entry.id, recurrenceLabel(entry)])), [data.entries]);
  const sourceFor = (event: EventApi) => sourceType[event.id.split(':')[0] as keyof typeof sourceType];
  return <div className="difm-calendar-grid" ref={grid}>
    <FullCalendar ref={calendar} plugins={plugins} locales={[es]} locale={locale === 'es' ? 'es' : 'en'}
      initialView={views[linkedDate ? 'day' : context.range?.view ?? 'month']} initialDate={linkedDate ?? context.range?.date}
      headerToolbar={{ start: 'title', center: 'backRange,nextRange todayRange', end: 'monthView,weekView,dayView,listView' }}
      customButtons={buttons} height="auto" dayMaxEvents={3} nowIndicator eventInteractive
      events={entries}
      datesSet={({ view }) => rangeChanged(view.calendar)}
      dateClick={({ view, date, dateStr, allDay }) => {
        if (!canCreate || saving) return;
        // A bare select() spans one day; a timed click should span a half hour slot like a drag does.
        view.calendar.select(allDay ? { start: dateStr, allDay } : { start: date, end: new Date(date.getTime() + timedClickMs), allDay });
      }}
      selectable selectMirror selectAllow={() => canCreate && !saving}
      select={(selection) => {
        if (canCreate && !saving) createDraft({ start: selection.startStr, end: selection.endStr, allDay: selection.allDay });
        selection.view.calendar.unselect();
      }}
      eventClick={({ event }) => select(event.id)}
      eventDidMount={({ event, el }) => {
        const name = t('{source}: {title}', { source: t(sourceFor(event)), title: event.title });
        const repeat = repeats.get(event.id);
        const label = repeat ? t('{event} · {recurrence}', { event: name, recurrence: t(repeat) }) : name;
        el.setAttribute('aria-label', label);
        el.title = label;
      }}
      eventAllow={(drop, event) => !saving && (!event?.id.startsWith('task:') || drop.allDay)}
      eventDrop={shift} eventResize={shift} />
  </div>;
}

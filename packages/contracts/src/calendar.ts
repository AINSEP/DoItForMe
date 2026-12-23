import type { CalendarEventFields } from './calendar-provider.ts';

export const calendarChannel = 'difm:calendar:request';
export const calendarChanged = 'difm:calendar:changed';
export const calendarHash = (date: string, id: string) => '#/calendar?' + new URLSearchParams({ date, event: id });

export type View = 'month' | 'week' | 'day' | 'list';
export type Span = { start: string; end: string };
export type Bounds = Span & { timeZone?: string };
export type Navigation = { direction?: 'prev' | 'next' | 'today'; view?: View; date?: string };
export type VisibleRange = { view: View; date: string; bounds: Bounds };
export type PanelTab = 'events' | 'sources';
export type LocalEvent = CalendarEventFields & {
  eventId: string; etag: string;
};
export type ScheduleEntry = { id: string; source: 'schedule'; title: string; scheduleId: string; start: string }
  & ({ allDay: false } | { allDay: true; recurrence: 'hourly' | 'dense' });
export type CalendarEntry =
  | { id: string; source: 'task'; title: string; start: string; allDay: boolean; taskId: string }
  | ScheduleEntry
  | (LocalEvent & { id: string; source: 'event' });
/** What the person and the assistant need to know about events saved by an earlier app version. */
export type CalendarCarryOver = { refused: { title: string; reason: string }[]; olderVersionChanged: boolean };
export type CalendarRead = {
  bounds: Bounds | null; entries: CalendarEntry[];
  canCreate: boolean; canUpdate: boolean; carryOver?: CalendarCarryOver;
};
export type CalendarSource = CalendarEntry['source'];
export type SourceVisibilityChange = { source: CalendarSource; visible: boolean };
export type CalendarContext = {
  visibility: Record<CalendarSource, boolean>;
  range: VisibleRange | null; selected: string | null; tab: PanelTab;
  navigation: (Navigation & { token: string }) | null;
};

export const calendarTimeRefusals = {
  TIME_GAP: { message: 'That local time does not exist in the selected time zone.', action: 'Choose a time before or after the clock change.' },
  TIME_AMBIGUOUS: { message: 'That local time is ambiguous. Supply a timestamp with an explicit offset.', action: 'Ask whether to use the earlier or later occurrence.' },
  INVALID_SPAN: { message: 'The Calendar end must follow the start and use the same time format.', action: 'Check both endpoints. Supply both when changing between timed and all-day.' },
} as const;

export class CalendarRefusal extends Error {
  readonly code: 'NOT_FOUND' | 'CHANGED' | keyof typeof calendarTimeRefusals;
  constructor(code: CalendarRefusal['code']) {
    super(code in calendarTimeRefusals ? calendarTimeRefusals[code as keyof typeof calendarTimeRefusals].message : code);
    this.name = 'CalendarRefusal';
    this.code = code;
  }
}

type EventTarget = { eventId: string; etag: string };
type EventEdit = Partial<Pick<CalendarEventFields, 'notes' | 'location' | 'timeZone'>>;
type ReadInput = Bounds | { bounds?: Bounds };

export type CalendarActions = {
  open: [{ view?: View; date?: string; id?: string }, void];
  navigate: [Navigation, void];
  range: [VisibleRange & { token?: string }, CalendarRead];
  context: [undefined, CalendarContext];
  read: [ReadInput, CalendarRead];
  refresh: [ReadInput, CalendarRead];
  select: [{ id: string | null }, void];
  tab: [{ tab: PanelTab }, void];
  visibility: [SourceVisibilityChange, void];
  create: [Pick<Span, 'start'> & Partial<Pick<Span, 'end'>> & EventEdit & { title: string }, LocalEvent];
  update: [EventTarget & EventEdit & Partial<Span> & { title?: string }, LocalEvent];
  delete: [EventTarget, { trashId: string }];
  moveTask: [{ id: string; date: string }, unknown];
};
export type CalendarRequest = { [K in keyof CalendarActions]: { action: K; input: CalendarActions[K][0] } }[keyof CalendarActions];
export interface CalendarBridge {
  request: <K extends keyof CalendarActions>(request: { action: K; input: CalendarActions[K][0] }) => Promise<CalendarActions[K][1]>;
  onChanged: (input: { listener: () => void }) => () => void;
}

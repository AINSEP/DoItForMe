import type { CalendarCredentials, CalendarEventFields } from './calendar-provider.ts';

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
  eventId: string; etag: string; syncState: 'not-synced' | 'pending' | 'synced'; googleConnected: boolean;
};
export type ScheduleEntry = { id: string; source: 'schedule'; title: string; scheduleId: string; start: string }
  & ({ allDay: false } | { allDay: true; recurrence: 'hourly' | 'dense' });
export type CalendarEntry =
  | { id: string; source: 'task'; title: string; start: string; allDay: boolean; taskId: string }
  | ScheduleEntry
  | (LocalEvent & { id: string; source: 'event' });
export type ConnectionStatus = {
  google: 'unavailable' | 'connecting' | 'write'; configured: boolean; approvalRequired: boolean;
  existing: number; pending: number; revision: string;
};
export type CalendarRead = ConnectionStatus & {
  bounds: Bounds | null; entries: CalendarEntry[];
  sync: 'idle' | 'ready' | 'error'; canCreate: boolean; canUpdate: boolean;
};
export type CalendarContext = {
  range: VisibleRange | null; selected: string | null; tab: PanelTab;
  navigation: (Navigation & { token: string }) | null;
};

export class CalendarRefusal extends Error {
  readonly code: 'CONFIG' | 'DISCONNECTED' | 'NOT_FOUND' | 'CHANGED';
  constructor(code: CalendarRefusal['code']) { super(code); this.name = 'CalendarRefusal'; this.code = code; }
}

type EventTarget = { eventId: string; etag: string };
type EventEdit = Partial<Pick<CalendarEventFields, 'notes' | 'location' | 'timeZone'>> & {
  sendUpdates?: 'none' | 'all' | 'externalOnly';
};
type ConnectInput = { uploadExisting?: boolean };
type ConnectResult = { status: 'opened' | 'connected' | 'needs-upload-choice'; existing: number };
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
  create: [Span & EventEdit & { title: string }, LocalEvent];
  update: [EventTarget & EventEdit & Partial<Span> & { title?: string }, LocalEvent];
  delete: [EventTarget, { trashId: string }];
  connect: [ConnectInput, ConnectResult];
  connectAdvanced: [ConnectInput & CalendarCredentials, ConnectResult];
  disconnect: [undefined, null];
  cancelConnect: [undefined, null];
  setApproval: [{ required: boolean }, null];
  approveSync: [{ revision: string }, null];
  status: [undefined, ConnectionStatus];
  moveTask: [{ id: string; date: string }, unknown];
};
export type CalendarRequest = { [K in keyof CalendarActions]: { action: K; input: CalendarActions[K][0] } }[keyof CalendarActions];
export interface CalendarBridge {
  request: <K extends keyof CalendarActions>(request: { action: K; input: CalendarActions[K][0] }) => Promise<CalendarActions[K][1]>;
  onChanged: (input: { listener: () => void }) => () => void;
}

// Only small locale catalogs are eager. Calendar keeps its page and FullCalendar behind the lazy loader.
const calendar = import.meta.glob<Readonly<Record<string, string>>>('../../../../../plugins/agent/difm-calendar/src/react/calendar-i18n.ts', { eager: true, import: 'calendarEs' });
const meetings = import.meta.glob<Readonly<Record<string, string>>>('../../../../../plugins/agent/meetings/src/react/meeting-i18n.ts', { eager: true, import: 'meetingEs' });

export const calendarEs = calendar['../../../../../plugins/agent/difm-calendar/src/react/calendar-i18n.ts'];
export const meetingEs = meetings['../../../../../plugins/agent/meetings/src/react/meeting-i18n.ts'];

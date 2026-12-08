import type { CalendarPageModule } from './calendar-ui.ts';

const pages = import.meta.glob<CalendarPageModule>('../../../../../plugins/agent/difm-calendar/src/react/calendar-page.tsx');
export const loadCalendarPage = Object.values(pages)[0];

import type { CalendarPageModule } from '../../../renderer/composition/calendar-ui.ts';
const pages = import.meta.glob<CalendarPageModule>('../../../../../../plugins/agent/difm-calendar/src/react/calendar-page.tsx');
export const loadCalendarPage = pages['../../../../../../plugins/agent/difm-calendar/src/react/calendar-page.tsx'];

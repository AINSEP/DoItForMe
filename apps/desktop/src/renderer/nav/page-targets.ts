import { openRoute } from '@difm/contracts/route-location';
import type { AdminNavItem } from '@jini-ai/core/contracts/site/nav';
import { reportRendererFailure } from '@difm/chat/react';
import { DIFM_PANELS } from '@difm/contracts';
import type { CalendarBridge } from '@difm/contracts/calendar';
import { customPanelId, viewsPanelId } from '../views/routes.ts';

const builtInIds = new Set([...DIFM_PANELS.map(({ id }) => id), viewsPanelId, customPanelId]);

/** Built-in page names are translated; saved views, task types and plugin pages keep their own. */
export function itemLabel(item: AdminNavItem, t: (key: string) => string) {
  return builtInIds.has(item.id) ? t(item.label) : item.label;
}

/** Calendar opens through its own request so it lands where the calendar last was. */
export function openCalendarPage(calendar: CalendarBridge) {
  void calendar.request({ action: 'open', input: {} }).catch((error: unknown) => {
    reportRendererFailure(error, 'Open the calendar');
    openRoute('/calendar');
  });
}

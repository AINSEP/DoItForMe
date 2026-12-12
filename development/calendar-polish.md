# Calendar polish verification

At 1280 × 950 with Chat docked, Chromium displayed the three sample titles in full and the Events rows without individual borders. Month titles wrap up to three lines. The existing tooltip carries the full title.

A simulated refresh decline cleared on New event. Switching All day on and off preserved 14:25 and 16:45. A synthetic chat stream opened Calendar and delivered the rest of the reply in the dock. These checks used throwaway data and Playwright with system Chromium because the bundled browser download returned HTTP 403.

| Check | Before | After |
| --- | --- | --- |
| Month titles | [Before](screenshots/calendar-polish/month-before.png) | [After](screenshots/calendar-polish/month-after.png) |
| Events rows | [Before](screenshots/calendar-polish/events-before.png) | [After](screenshots/calendar-polish/events-after.png) |
| Decline | [Before](screenshots/calendar-polish/notice-before.png) | [After](screenshots/calendar-polish/notice-after.png) |
| All day | [Before](screenshots/calendar-polish/times-before.png) | [After](screenshots/calendar-polish/times-after.png) |
| Chat | [Before](screenshots/calendar-polish/chat-before.png) | [After](screenshots/calendar-polish/chat-after.png) |

The targeted calendar-editor and chat-transport files passed all seven tests. The quick lint and type checks passed. No live engine, real approval flow, packaged desktop or full suite was exercised.

Source review confirmed that New and Edit already render in CalendarSidePanel and TaskDetails already uses translated Back, Edit and Trash icon buttons. No new actions or copy were needed. The existing calendar.select, calendar.create, calendar.update and calendar.open commands cover the affected interactions.

# Google Calendar plugin handoff

Built on `local/calendar-plugin` from `89286f3` for use cases #4, #23, #59, and #71. The bundled plugin includes `find-a-meeting-time` and `plan-my-day` and uses the Weather stdio pattern with the host-managed OAuth proxy used by Higgsfield.

| Tool | Behavior |
| --- | --- |
| `calendar.list_events` | Lists events overlapping a requested window, expands recurring instances, and returns row data, ETags, and a page token. |
| `calendar.free_busy` | Checks availability on up to ten calendars. Computes common free windows using absolute times and displays them in the requested IANA zone. Withholds common windows if a calendar's availability is unknown. |
| `calendar.propose_event` | Builds a local draft before sign-in, with a stable event ID for the create request. |
| `calendar.create_event` | Creates a reviewed draft after a write grant and native confirmation. The notification choice is explicit. |
| `calendar.update_event` | Patches the title, description, location, or times after a write grant and native confirmation. The current ETag protects against intervening changes. |

A generic bundled-plugin OAuth declaration can use a pre-registered client. The existing credential cards save its client ID and client secret in the app vault. The host handles browser sign-in, PKCE, token storage and refresh, and passes only the access token to the Calendar stdio proxy. Google endpoints, scopes, and Calendar API calls live in the plugin. [Google desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app) · [Calendar API scopes](https://developers.google.com/workspace/calendar/api/auth)

## Owner hand-check

`npm run gates` passed locally, including desktop type checking, plugin bundling, and production builds.

Use a separate local profile and a disposable Google calendar. Live sign-in, refresh, provider responses, chat rendering, and native approval remain unverified.

1. Enable the Google Calendar API in a Google Cloud project, configure its consent screen, and create a **Desktop app** OAuth client. Add the test account to the OAuth consent screen's test users if the project requires it. Enable the bundled plugin, ask it to open the two setup cards, and enter the client ID and secret directly into those cards. Open **Connect Google Calendar** and complete browser sign-in. Confirm Integrations offers read grants for list, availability, and draft, and write grants for create and update. Check that reconnect and refresh work and that chat and logs contain no client secret, access token, or refresh token. [Google desktop OAuth setup](https://developers.google.com/identity/protocols/oauth2/native-app)
2. Ask for a day plan with a recurring instance, an all-day item, and enough events to require a second page. Check the dates, ordering, locations, generic table and empty-day result. Ask for a meeting with overlapping events across two calendars and a window spanning a daylight saving change. Check the displayed offsets, meeting duration, and that an inaccessible calendar leaves shared availability unknown.
3. Draft a meeting before connecting and confirm the draft appears without a calendar change. Then grant writes. Cancel one create and one update confirmation and inspect the disposable calendar for unchanged data. Approve a new create and then a separate reschedule. Verify the calendar, event times, guest notification choice, and one confirmation per attempted mutation. Simulate a stale ETag by editing the event outside Do It For Me before submitting its earlier ETag, and verify that the plugin reports a conflict without overwriting the edit.

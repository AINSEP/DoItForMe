# demo-script-calendar-main

Create, move and trash the local event from main

**Pass** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/calendar-main-app.webm)

Playwright trace — [app](../traces/calendar-main-app.zip)

Cloud checkpoints — Local Calendar create, render, move and Trash; exact seeded neighbors.

Not run — Signed-in interpretation and tool choice.

[App event trace](../traces/calendar-main-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752828512, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752858185, 'constructed': 1796752858185, 'zone': 'America/Los_Angeles', 'elapsed': 27396.5}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- calendar-read — verified: {'via': 'Calendar renderer bridge', 'entries': 0}
- fixtureRequirements — verified: {'key': 'local-calendar', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'sql:Demo bike fitting unique row', 'what': "name=Demo bike fitting unique row query=SELECT id FROM difm_calendar_events WHERE title='Demo bike fitting' min=0 max=0", 'pass': True, 'detail': '0 rows; first = undefined'}, {'name': 'sql:Bike fitting backup stored start/end', 'what': "name=Bike fitting backup stored start/end query=SELECT id FROM difm_calendar_
- local-calendar — verified: {'phase': 'create', 'id': '7c507046-b52f-4bfe-a32a-ecd7ee328a4b', 'start': '2026-12-09T13:00:00-08:00', 'end': '2026-12-09T14:00:00-08:00'}
- local-calendar — verified: {'id': '7c507046-b52f-4bfe-a32a-ecd7ee328a4b', 'start': '2026-12-09T13:00:00-08:00', 'end': '2026-12-09T14:00:00-08:00', 'rendered': ['Dec 9, 2026, 1:00 PM', 'End · Dec 9, 2026, 2:00 PM'], 'route': '#/calendar?date=2026-12-09&event=event%3A7c507046-b52f-4bfe-a32a-ecd7ee328a4b'}
- local-calendar — verified: {'id': '7c507046-b52f-4bfe-a32a-ecd7ee328a4b', 'start': '2026-12-09T16:00:00-08:00', 'end': '2026-12-09T17:00:00-08:00', 'rendered': ['Dec 9, 2026, 4:00 PM', 'End · Dec 9, 2026, 5:00 PM', 'North office'], 'route': '#/calendar?date=2026-12-09&event=event%3A7c507046-b52f-4bfe-a32a-ecd7ee328a4b'}
- local-calendar — verified: {'phase': 'Trash', 'id': '7c507046-b52f-4bfe-a32a-ecd7ee328a4b'}

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: url: page at the end: http://localhost:5235/#/chat
- Pass — turn 1 after reply: sql:Demo bike fitting unique row: 1 rows; first = "7c507046-b52f-4bfe-a32a-ecd7ee328a4b"
- Pass — turn 1 after reply: sql:Demo bike fitting stored start/end: 1 rows; first = "7c507046-b52f-4bfe-a32a-ecd7ee328a4b"
- Pass — turn 1 after reply: sql:Bike fitting backup stored start/end: 1 rows; first = "e5fb976a-a79e-4ad9-82e9-777b15a6607b"
- Pass — turn 1 after reply: sql:Demo bike-fit rehearsal stored start/end: 1 rows; first = "a4488fa1-f30d-4a46-89d4-89f2a3cc0878"
- Pass — turn 1 after reply: sql:calendar.create applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:search_commands used in the same run: 1 rows; first = 1
- Pass — turn 1 after reply: sql:no integration.call/task.create/schedule.create attempts: 0 rows; first = undefined
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: url: page at the end: http://localhost:5235/#/calendar?date=2026-12-09&event=event%3A7c507046-b52f-4bfe-a32a-ecd7ee328a4b
- Pass — turn 2 after reply: visibleText: Visible text includes Demo bike fitting
- Pass — turn 2 after reply: sql:calendar.open applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:Demo bike fitting stored start/end: 1 rows; first = "7c507046-b52f-4bfe-a32a-ecd7ee328a4b"
- Pass — turn 2 after reply: calendarDisplay: 1 matching rendered calendar entries
- Pass — turn 2 after reply: sql:no calendar.create/calendar.update/calendar.delete attempts: 0 rows; first = undefined
- Pass — turn 3 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 3 after reply: url: page at the end: http://localhost:5235/#/calendar?date=2026-12-09&event=event%3A7c507046-b52f-4bfe-a32a-ecd7ee328a4b
- Pass — turn 3 after reply: visibleText: Visible text includes North office
- Pass — turn 3 after reply: sql:Demo bike fitting unique row: 1 rows; first = "7c507046-b52f-4bfe-a32a-ecd7ee328a4b"
- Pass — turn 3 after reply: sql:Demo bike fitting stored start/end: 1 rows; first = "7c507046-b52f-4bfe-a32a-ecd7ee328a4b"
- Pass — turn 3 after reply: sql:Bike fitting backup stored start/end: 1 rows; first = "e5fb976a-a79e-4ad9-82e9-777b15a6607b"
- Pass — turn 3 after reply: sql:Demo bike-fit rehearsal stored start/end: 1 rows; first = "a4488fa1-f30d-4a46-89d4-89f2a3cc0878"
- Pass — turn 3 after reply: sql:calendar.update applied: 1 rows; first = 1
- Pass — turn 3 after reply: sql:distinct turns, same conversation scope: 1 rows; first = 1
- Pass — turn 3 after reply: sql:no integration.call/task.create/schedule.create attempts: 0 rows; first = undefined
- Pass — turn 4 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 4 after reply: url: page at the end: http://localhost:5235/#/calendar?date=2026-12-09&event=event%3A7c507046-b52f-4bfe-a32a-ecd7ee328a4b
- Pass — turn 4 after reply: sql:Demo bike fitting unique row: 1 rows; first = "7c507046-b52f-4bfe-a32a-ecd7ee328a4b"
- Pass — turn 4 after reply: sql:Demo bike fitting stored start/end: 1 rows; first = "7c507046-b52f-4bfe-a32a-ecd7ee328a4b"
- Pass — turn 4 after reply: sql:same local ID in Trash: 1 rows; first = "7c507046-b52f-4bfe-a32a-ecd7ee328a4b"
- Pass — turn 4 after reply: calendarDisplay: 0 matching rendered calendar entries
- Pass — turn 4 after reply: sql:Bike fitting backup stored start/end: 1 rows; first = "e5fb976a-a79e-4ad9-82e9-777b15a6607b"
- Pass — turn 4 after reply: sql:Demo bike-fit rehearsal stored start/end: 1 rows; first = "a4488fa1-f30d-4a46-89d4-89f2a3cc0878"
- Pass — turn 4 after reply: sql:calendar.delete applied: 1 rows; first = 1
- Pass — turn 4 after reply: sql:distinct turns, same conversation scope: 1 rows; first = 1
- Pass — turn 4 after reply: sql:no integration.call/task.create/schedule.create attempts: 0 rows; first = undefined
- Pass — sql:same local ID in Trash: 1 rows; first = "7c507046-b52f-4bfe-a32a-ecd7ee328a4b"
- Pass — calendarDisplay: 0 matching rendered calendar entries
- Pass — sql:Bike fitting backup stored start/end: 1 rows; first = "e5fb976a-a79e-4ad9-82e9-777b15a6607b"
- Pass — sql:Demo bike-fit rehearsal stored start/end: 1 rows; first = "a4488fa1-f30d-4a46-89d4-89f2a3cc0878"
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 35.3s; turns 5.7, 5.7, 4.6, 3.1

[Full result JSON](calendar-main.json)

# demo-script-plate-dock

Cold Dashboard and saved agenda use real local events from dock

**Pass (fixture only; Mac evidence not run)** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/plate-dock-app.webm), [calendar-disabled](../videos/plate-dock-calendar-disabled.webm), [calendar-seed](../videos/plate-dock-calendar-seed.webm)

Playwright trace — [app](../traces/plate-dock-app.zip), [calendar-disabled](../traces/plate-dock-calendar-disabled.zip), [calendar-seed](../traces/plate-dock-calendar-seed.zip)

Cloud checkpoints — Dashboard and rendered event details; cold profile with Calendar bundle disabled.

Not run — Signed-in summary and packaged cold-start evidence.

[App event trace](../traces/plate-dock-app-events.md)

## Fixture evidence

- packaged-dashboard — owner-required: Requires separate evidence on the demo Mac.
- clock — verified: {'host': {'now': 1796752809497, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752825675, 'constructed': 1796752825675, 'zone': 'America/Los_Angeles', 'elapsed': 14984.30000000028}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- calendar-read — verified: {'via': 'Calendar renderer bridge', 'entries': 0}
- fixtureRequirements — verified: {'key': 'today', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'sql:Moonpool gate handoff stored start/end', 'what': "name=Moonpool gate handoff stored start/end query=SELECT id FROM difm_calendar_events WHERE title='Moonpool gate handoff' AND deleted=0 AND all_day=0 AND time_zone='America/Los_Angeles' AND unixepoch(start)=unixepoch('2026-12-08T15:00:00-08:00') AND unixepoch(end)=unixepoch('2026-12-08T15:30:00-08:00') A
- dashboard — verified: [{'id': '30000000-0000-4000-8000-000000000001', 'start': '2026-12-08T23:00:00.000Z', 'end': '2026-12-08T23:30:00.000Z', 'rendered': ['Dec 8, 2026, 3:00 PM', 'End · Dec 8, 2026, 3:30 PM', 'East Ramp'], 'route': '#/calendar?date=2026-12-08&event=event%3A30000000-0000-4000-8000-000000000001'}, {'id': '30000000-0000-4000-8000-000000000002', 'start': '2026-12-08T17:00:00.0
- calendar-disabled — verified: {'date': '2026-12-08', 'calendar': {'count': 0, 'items': [], 'events': 0, 'tasks': 0, 'sync': 'idle'}, 'dueToday': 1, 'mode': 'cold browser host without local bundle', 'seededCalendarRows': 3, 'completedPrompts': 2, 'artifactDir': 'scratch/cases/demo-script-plate-dock-claude-1-calendar-disabled', 'agentWrites': 0}

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: url: page at the end: http://localhost:5239/#/dashboard
- Pass — turn 1 after reply: sql:Moonpool gate handoff stored start/end: 1 rows; first = "30000000-0000-4000-8000-000000000001"
- Pass — turn 1 after reply: sql:Moonpool desk opening stored start/end: 1 rows; first = "30000000-0000-4000-8000-000000000002"
- Pass — turn 1 after reply: sql:Moonpool gate handoff rehearsal stored start/end: 1 rows; first = "30000000-0000-4000-8000-000000000003"
- Pass — turn 1 after reply: task: 1 match; same title: Confirm accessible entry for Moonpool pilot [new] {"due-date":"2026-12-08"}
- Pass — turn 1 after reply: task: 1 match; same title: Confirm accessible entry rehearsal [new] {"due-date":"2026-12-09"}
- Pass — turn 1 after reply: sql:dashboard.open/navigation.open applied: 1 rows; first = 1
- Pass — turn 1 after reply: visibleText: Visible text includes Moonpool gate handoff
- Pass — turn 1 after reply: visibleText: Visible text includes Moonpool desk opening
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: endsOn: Last assistant route: #/office-docs?id=7dda4733-59ba-4f49-be89-f6670a5e1445. 1 saved records matched the expected title.
- Pass — turn 2 after reply: sql:Today at Moonpool saved revision: 1 rows; first = "7dda4733-59ba-4f49-be89-f6670a5e1445"
- Pass — turn 2 after reply: sql:Moonpool gate handoff stored start/end: 1 rows; first = "30000000-0000-4000-8000-000000000001"
- Pass — turn 2 after reply: sql:Moonpool desk opening stored start/end: 1 rows; first = "30000000-0000-4000-8000-000000000002"
- Pass — turn 2 after reply: sql:Moonpool gate handoff rehearsal stored start/end: 1 rows; first = "30000000-0000-4000-8000-000000000003"
- Pass — turn 2 after reply: task: 1 match; same title: Confirm accessible entry for Moonpool pilot [new] {"due-date":"2026-12-08"}
- Pass — turn 2 after reply: task: 1 match; same title: Confirm accessible entry rehearsal [new] {"due-date":"2026-12-09"}
- Pass — turn 2 after reply: unchanged: 0 unexpected tasks changes
- Pass — turn 2 after reply: sql:dashboard.get applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:calendar.today/calendar.read applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:task.list applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:doc.create applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:no calendar.update/integration.call attempts: 0 rows; first = undefined
- Pass — sql:Today at Moonpool saved revision: 1 rows; first = "7dda4733-59ba-4f49-be89-f6670a5e1445"
- Pass — sql:Moonpool gate handoff stored start/end: 1 rows; first = "30000000-0000-4000-8000-000000000001"
- Pass — sql:Moonpool desk opening stored start/end: 1 rows; first = "30000000-0000-4000-8000-000000000002"
- Pass — sql:Moonpool gate handoff rehearsal stored start/end: 1 rows; first = "30000000-0000-4000-8000-000000000003"
- Pass — unchanged: 0 unexpected tasks changes
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 20.3s; turns 2.3, 2.6
- Pass — fixture:calendar-disabled: {"date":"2026-12-08","calendar":{"count":0,"items":[],"events":0,"tasks":0,"sync":"idle"},"dueToday":1,"mode":"cold browser host without local bundle","seededCalendarRows":3,"completedPrompts":2,"artifactDir":"scratch/cases/demo-script-plate-dock-claude-1-calendar-disabled","agentWrites":0}

[Full result JSON](plate-dock.json)

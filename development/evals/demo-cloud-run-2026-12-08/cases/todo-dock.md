# demo-script-todo-dock

Create and complete the same high-priority To-do from dock

**Pass** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/todo-dock-app.webm)

Playwright trace — [app](../traces/todo-dock-app.zip)

Cloud checkpoints — Exact To-do ID from create through completion and narrow-window reopen.

Not run — Signed-in interpretation and selection.

[App event trace](../traces/todo-dock-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752834289, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752866478, 'constructed': 1796752866478, 'zone': 'America/Los_Angeles', 'elapsed': 30601.599999999977}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'todo', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'capture:adapters', 'what': 'kind=tasks name=adapters min=2', 'pass': True, 'detail': 'Captured 2 tasks records'}, {'name': 'task', 'what': 'title=Bring the demo adapter exists=false', 'pass': True, 'detail': '0 match; same title: none'}]
- todo-reload — verified: {'id': 'b90c347c-41c2-4ff3-80ab-8c920e2815bb', 'route': '#/tasks?task=b90c347c-41c2-4ff3-80ab-8c920e2815bb', 'width': 810, 'status': 'done', 'fields': {'priority': 'high', 'due-date': '2026-12-09'}}

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: url: page at the end: http://localhost:5238/#/tasks
- Pass — turn 1 after reply: task: 1 match; same title: Bring the demo adapter [new] {"priority":"high","due-date":"2026-12-09"}
- Pass — turn 1 after reply: unchanged: 0 unexpected tasks changes
- Pass — turn 1 after reply: sql:task.create applied: 1 rows; first = 1
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: url: page at the end: http://localhost:5238/#/tasks
- Pass — turn 2 after reply: task: 1 match; same title: Bring the demo adapter [done] {"priority":"high","due-date":"2026-12-09"}
- Pass — turn 2 after reply: unchanged: 0 unexpected tasks changes
- Pass — turn 2 after reply: sql:task.update applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:distinct turns, same conversation scope: 1 rows; first = 1
- Pass — turn 2 after reply: sql:completion updated the row made in the first turn: 1 rows; first = "b90c347c-41c2-4ff3-80ab-8c920e2815bb"
- Pass — turn 3 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 3 after reply: endsOn: Last assistant route: #/tasks?task=b90c347c-41c2-4ff3-80ab-8c920e2815bb. 1 saved records matched the expected title.
- Pass — turn 3 after reply: task: 1 match; same title: Bring the demo adapter [done] {"priority":"high","due-date":"2026-12-09"}
- Pass — turn 3 after reply: unchanged: 0 unexpected tasks changes
- Pass — turn 3 after reply: sql:task.open applied: 1 rows; first = 1
- Pass — turn 3 after reply: sql:no task.update/task.create attempts: 0 rows; first = undefined
- Pass — task: 1 match; same title: Bring the demo adapter [done] {"priority":"high","due-date":"2026-12-09"}
- Pass — unchanged: 0 unexpected tasks changes
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 25.4s; turns 7.1, 3.8, 1.8
- Pass — fixture:todo-reload: {"id":"b90c347c-41c2-4ff3-80ab-8c920e2815bb","route":"#/tasks?task=b90c347c-41c2-4ff3-80ab-8c920e2815bb","width":810,"status":"done","fields":{"priority":"high","due-date":"2026-12-09"}}

[Full result JSON](todo-dock.json)

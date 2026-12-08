# demo-script-todo-main

Create and complete the same high-priority To-do from main

**Pass** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/todo-main-app.webm)

Playwright trace — [app](../traces/todo-main-app.zip)

Cloud checkpoints — Exact To-do ID from create through completion and narrow-window reopen.

Not run — Signed-in interpretation and selection.

[App event trace](../traces/todo-main-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752806003, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752821990, 'constructed': 1796752821990, 'zone': 'America/Los_Angeles', 'elapsed': 15256.599999999977}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'todo', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'capture:adapters', 'what': 'kind=tasks name=adapters min=2', 'pass': True, 'detail': 'Captured 2 tasks records'}, {'name': 'task', 'what': 'title=Bring the demo adapter exists=false', 'pass': True, 'detail': '0 match; same title: none'}]
- todo-reload — verified: {'id': '40703363-3c07-4b78-a572-e4d521135897', 'route': '#/tasks?task=40703363-3c07-4b78-a572-e4d521135897', 'width': 810, 'status': 'done', 'fields': {'priority': 'high', 'due-date': '2026-12-09'}}

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: url: page at the end: http://localhost:5233/#/chat
- Pass — turn 1 after reply: task: 1 match; same title: Bring the demo adapter [new] {"priority":"high","due-date":"2026-12-09"}
- Pass — turn 1 after reply: unchanged: 0 unexpected tasks changes
- Pass — turn 1 after reply: sql:task.create applied: 1 rows; first = 1
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: url: page at the end: http://localhost:5233/#/chat
- Pass — turn 2 after reply: task: 1 match; same title: Bring the demo adapter [done] {"priority":"high","due-date":"2026-12-09"}
- Pass — turn 2 after reply: unchanged: 0 unexpected tasks changes
- Pass — turn 2 after reply: sql:task.update applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:distinct turns, same conversation scope: 1 rows; first = 1
- Pass — turn 2 after reply: sql:completion updated the row made in the first turn: 1 rows; first = "40703363-3c07-4b78-a572-e4d521135897"
- Pass — turn 3 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 3 after reply: endsOn: Last assistant route: #/tasks?task=40703363-3c07-4b78-a572-e4d521135897. 1 saved records matched the expected title.
- Pass — turn 3 after reply: task: 1 match; same title: Bring the demo adapter [done] {"priority":"high","due-date":"2026-12-09"}
- Pass — turn 3 after reply: unchanged: 0 unexpected tasks changes
- Pass — turn 3 after reply: sql:task.open applied: 1 rows; first = 1
- Pass — turn 3 after reply: sql:no task.update/task.create attempts: 0 rows; first = undefined
- Pass — task: 1 match; same title: Bring the demo adapter [done] {"priority":"high","due-date":"2026-12-09"}
- Pass — unchanged: 0 unexpected tasks changes
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 11.7s; turns 2.8, 1.6, 1.6
- Pass — fixture:todo-reload: {"id":"40703363-3c07-4b78-a572-e4d521135897","route":"#/tasks?task=40703363-3c07-4b78-a572-e4d521135897","width":810,"status":"done","fields":{"priority":"high","due-date":"2026-12-09"}}

[Full result JSON](todo-main.json)

# demo-script-reminder-retry

Retry only the original desktop delivery

**Fail** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/reminder-retry-app.webm)

Playwright trace — [app](../traces/reminder-retry-app.zip)

Cloud checkpoints — Exact review preconditions, controlled clock, receiver, run and delivery records.

Not run — Signed-in turn and Mac permission/banner.

[App event trace](../traces/reminder-retry-app-events.md)

First error — Consent preconditions failed: sql:schedule.create started (1 rows; first = -1). No consent was sent.

Scripted fixture error — Scripted invoke failed: "HTTP 409: CONFLICT: Approval was cancelled. The action was not started."

## Fixture evidence

- native-notification — owner-required: Requires separate evidence on the demo Mac.
- clock — verified: {'host': {'now': 1796752846739, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752876019, 'constructed': 1796752876019, 'zone': 'America/Los_Angeles', 'elapsed': 27382}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- reminder-permission — verified: {'capability': {'host': 'browser', 'supported': True, 'permission': 'unknown', 'settingsAvailable': False}, 'fixtureBrowserPermission': 'granted'}
- fixtureRequirements — verified: {'key': 'reminders', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'sql:no adapter schedule', 'what': "name=no adapter schedule query=SELECT id FROM scheduler_schedules WHERE json_extract(input,'$.job.handler')='reminder' AND lower(json_extract(input,'$.job.input.text')) LIKE '%bring the demo adapter%' min=0 max=0", 'pass': True, 'detail': '0 rows; first = undefined'}, {'name': 'sql:nearby schedules unchanged', 'what': "nam
- supplemental:user-schedule-history-and-delivery — verified: {'initial': {'now': '2026-12-09T17:00:02.151Z', 'sibling': '4b72939f-1119-48c9-84eb-4a3a68c4bf13', 'scheduleId': '2c0e99cc-58a5-402b-a29a-4f9ca79f9a1b', 'run': {'id': '3c7a665e-1b2c-45f8-a71d-1520a203c91b', 'sequence': 2, 'slot_at': 1796835600000, 'trigger': 'cron', 'status': 'succeeded'}, 'delivery': {'id': '792567ad614240f28e05e3b9966a4938', 'scope': 'desktop', 'ide

Not reached — reminder-delivery

## Check results

- Pass — turn 1 before consent: sql:no adapter schedule: 0 rows; first = undefined
- Pass — turn 1 before consent: sql:nearby schedules unchanged: 2 rows; first = "28000000-0000-4000-8000-000000000001"
- Fail — turn 1 before consent: sql:schedule.create started: 1 rows; first = -1

[Full result JSON](reminder-retry.json)

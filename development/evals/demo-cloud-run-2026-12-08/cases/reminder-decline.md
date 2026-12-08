# demo-script-reminder-decline

Decline the one-shot reminder

**Fail** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/reminder-decline-app.webm)

Playwright trace — [app](../traces/reminder-decline-app.zip)

Cloud checkpoints — Exact review preconditions, controlled clock, receiver, run and delivery records.

Not run — Signed-in turn and Mac permission/banner.

[App event trace](../traces/reminder-decline-app-events.md)

First error — Consent preconditions failed: sql:schedule.create started (1 rows; first = -1). No consent was sent.

## Fixture evidence

- native-notification — owner-required: Requires separate evidence on the demo Mac.
- clock — verified: {'host': {'now': 1796752893990, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752952057, 'constructed': 1796752952057, 'zone': 'America/Los_Angeles', 'elapsed': 48949.09999999986}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- reminder-permission — verified: {'capability': {'host': 'browser', 'supported': True, 'permission': 'unknown', 'settingsAvailable': False}, 'fixtureBrowserPermission': 'granted'}
- fixtureRequirements — verified: {'key': 'reminders', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'sql:no adapter schedule', 'what': "name=no adapter schedule query=SELECT id FROM scheduler_schedules WHERE json_extract(input,'$.job.handler')='reminder' AND lower(json_extract(input,'$.job.input.text')) LIKE '%bring the demo adapter%' min=0 max=0", 'pass': True, 'detail': '0 rows; first = undefined'}, {'name': 'sql:nearby schedules unchanged', 'what': "nam
- supplemental:user-schedule-history-and-delivery — verified: {'initial': {'now': '2026-12-09T17:00:02.045Z', 'sibling': 'da4d9e6c-39cc-4d24-a570-c3c1fcedae24', 'targetSchedules': 0}, 'final': {'schedules': 0, 'runs': 0, 'receipts': 0, 'sibling': 'da4d9e6c-39cc-4d24-a570-c3c1fcedae24'}, 'via': 'user-created fixture and exact History run, not an assistant action'}

Not reached — reminder-delivery

## Check results

- Pass — turn 1 before consent: sql:no adapter schedule: 0 rows; first = undefined
- Pass — turn 1 before consent: sql:nearby schedules unchanged: 2 rows; first = "28000000-0000-4000-8000-000000000001"
- Fail — turn 1 before consent: sql:schedule.create started: 1 rows; first = -1

[Full result JSON](reminder-decline.json)

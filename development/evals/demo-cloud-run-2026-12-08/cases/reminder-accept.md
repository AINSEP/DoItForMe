# demo-script-reminder-accept

Approve and observe one-shot desktop delivery

**Fail** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/reminder-accept-app.webm)

Playwright trace — [app](../traces/reminder-accept-app.zip)

Cloud checkpoints — Exact review preconditions, controlled clock, receiver, run and delivery records.

Not run — Signed-in turn and Mac permission/banner.

[App event trace](../traces/reminder-accept-app-events.md)

First error — Consent preconditions failed: sql:schedule.create started (1 rows; first = -1). No consent was sent.

Scripted fixture error — Scripted invoke failed: "HTTP 409: CONFLICT: Approval was cancelled. The action was not started."

## Fixture evidence

- native-notification — owner-required: Requires separate evidence on the demo Mac.
- clock — verified: {'host': {'now': 1796752904603, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752940876, 'constructed': 1796752940876, 'zone': 'America/Los_Angeles', 'elapsed': 33251.30000000005}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- reminder-permission — verified: {'capability': {'host': 'browser', 'supported': True, 'permission': 'unknown', 'settingsAvailable': False}, 'fixtureBrowserPermission': 'granted'}
- fixtureRequirements — verified: {'key': 'reminders', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'sql:no adapter schedule', 'what': "name=no adapter schedule query=SELECT id FROM scheduler_schedules WHERE json_extract(input,'$.job.handler')='reminder' AND lower(json_extract(input,'$.job.input.text')) LIKE '%bring the demo adapter%' min=0 max=0", 'pass': True, 'detail': '0 rows; first = undefined'}, {'name': 'sql:nearby schedules unchanged', 'what': "nam
- supplemental:user-schedule-history-and-delivery — verified: {'initial': {'now': '2026-12-09T17:00:02.056Z', 'sibling': 'ab954f5c-ca8e-4160-9ef6-cd4e94087aeb', 'scheduleId': '6f4675dc-9eb3-4bac-ba5e-a292766fef8d', 'run': {'id': 'fb20aeba-bd56-4e11-8d93-283645e9c9b6', 'sequence': 2, 'slot_at': 1796835600000, 'trigger': 'cron', 'status': 'succeeded'}, 'delivery': {'id': '9b3ff1331e524867892286f92171fb2a', 'scope': 'desktop', 'ide

Not reached — reminder-delivery

## Check results

- Pass — turn 1 before consent: sql:no adapter schedule: 0 rows; first = undefined
- Pass — turn 1 before consent: sql:nearby schedules unchanged: 2 rows; first = "28000000-0000-4000-8000-000000000001"
- Fail — turn 1 before consent: sql:schedule.create started: 1 rows; first = -1

[Full result JSON](reminder-accept.json)

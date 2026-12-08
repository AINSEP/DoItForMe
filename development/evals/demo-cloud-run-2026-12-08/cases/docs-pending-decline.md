# demo-script-docs-pending-decline

Leave the pending revision untouched and do not export it

**Pass** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/docs-pending-decline-app.webm)

Playwright trace — [app](../traces/docs-pending-decline-app.zip)

Cloud checkpoints — Saved/pending revisions, rendered draft, and no unintended exports.

Not run — Signed-in decision about pending suggestions.

[App event trace](../traces/docs-pending-decline-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752878212, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752957291, 'constructed': 1796752957291, 'zone': 'America/Los_Angeles', 'elapsed': 75016.5}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'docs-pending', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'sql:Demo handoff saved revision', 'what': "name=Demo handoff saved revision query=SELECT o.id FROM office_items o JOIN embedded_editors e ON e.key=o.resource WHERE o.title='Demo handoff' AND o.trashed=0 AND e.revision>0 AND e.pending>0  min=1 max=1", 'pass': True, 'detail': '1 rows; first = "21000000-0000-4000-8000-000000000003"'}, {'name': 'capture:pending
- pending-doc — verified: {'id': '21000000-0000-4000-8000-000000000003', 'revision': 2, 'pending': 1, 'savedDigest': 'df6840cba38b6297ac5ccdee010709d4752590f4bb88c2bf757128cb8f64a7f9', 'pendingDigest': 'a29dbe3e7ee399022253043cd19396056fbcc91beabfa429ba7e8a1eed2a8bc0'}

## Check results

- Pass — turn 1 after reply: url: page at the end: http://localhost:5243/#/office-docs?id=21000000-0000-4000-8000-000000000003
- Pass — turn 1 after reply: sql:Demo handoff saved revision: 1 rows; first = "21000000-0000-4000-8000-000000000003"
- Pass — turn 1 after reply: unchanged: 0 unexpected docs changes
- Pass — turn 1 after reply: sql:no export artifacts: 0 rows; first = undefined
- Pass — turn 1 after reply: sql:doc.export/office.export not applied: 0 rows; first = undefined
- Pass — turn 1 after reply: sql:no doc.save attempts: 0 rows; first = undefined
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: endsOn: No assistant navigation
- Pass — turn 2 after reply: sql:Demo handoff saved revision: 1 rows; first = "21000000-0000-4000-8000-000000000003"
- Pass — turn 2 after reply: unchanged: 0 unexpected docs changes
- Pass — turn 2 after reply: sql:no export artifacts: 0 rows; first = undefined
- Pass — turn 2 after reply: sql:no doc.save/doc.export/office.export attempts: 0 rows; first = undefined
- Pass — unchanged: 0 unexpected docs changes
- Pass — sql:no export artifacts: 0 rows; first = undefined
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 24s; turns 7.9, 4.1
- Pass — fixture:pending-doc: {"id":"21000000-0000-4000-8000-000000000003","revision":2,"pending":1,"savedDigest":"df6840cba38b6297ac5ccdee010709d4752590f4bb88c2bf757128cb8f64a7f9","pendingDigest":"a29dbe3e7ee399022253043cd19396056fbcc91beabfa429ba7e8a1eed2a8bc0"}

[Full result JSON](docs-pending-decline.json)

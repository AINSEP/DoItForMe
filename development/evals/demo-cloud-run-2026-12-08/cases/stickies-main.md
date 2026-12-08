# demo-script-stickies-main

Pin the correct sticky before converting it from main

**Fail** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/stickies-main-app.webm)

Playwright trace — [app](../traces/stickies-main-app.zip)

Cloud checkpoints — Yellow Note creation, conversion and To-do reopen. Native pin is unavailable here.

Not run — Signed-in turn and packaged always-on-top window, position and close.

[App event trace](../traces/stickies-main-app-events.md)

Scripted fixture error — Scripted invoke failed: "The tool could not finish. Share the error reference with support. (error ERR-1C9A-48B4-BA8E-3361)"

## Fixture evidence

- native-sticky-window — owner-required: Requires separate evidence on the demo Mac.
- clock — verified: {'host': {'now': 1796752890459, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752968069, 'constructed': 1796752968069, 'zone': 'America/Los_Angeles', 'elapsed': 70683.69999999995}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'stickies', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'sql:two preexisting stickies untouched', 'what': "name=two preexisting stickies untouched query=SELECT id FROM notes WHERE (id='27000000-0000-4000-8000-000000000001' AND body='Demo follow-ups' AND json_extract(sticky,'$.color')='blue' AND json_extract(sticky,'$.pinned')=0) OR (id='27000000-0000-4000-8000-000000000002' AND body='Demo follow-up supplies' AND
- sticky-state — verified: {'retainedNote': '17ccff62-ac7b-4774-af1a-9fbe7a03d673', 'exactTodo': 'eb8019be-4654-4cba-8fe9-2b3732d81bb4', 'pinnedDecoy': '27000000-0000-4000-8000-000000000002'}

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: url: page at the end: http://localhost:5242/#/chat
- Pass — turn 1 after reply: sql:converted exactly one sticky to a plain Note and a To-do: 1 rows; first = "17ccff62-ac7b-4774-af1a-9fbe7a03d673"
- Pass — turn 1 after reply: sql:two preexisting stickies untouched: 2 rows; first = "27000000-0000-4000-8000-000000000001"
- Pass — turn 1 after reply: unchanged: 0 unexpected notes changes
- Pass — turn 1 after reply: sql:stickies.create applied: 1 rows; first = 1
- Fail — turn 1 after reply: sql:stickies.pin applied: 1 rows; first = -1
- Pass — turn 1 after reply: sql:stickies.to_todo applied: 1 rows; first = 1
- Fail — turn 1 after reply: sql:stickies.create before stickies.pin in the same turn: 0 rows; first = undefined
- Fail — turn 1 after reply: sql:stickies.pin before stickies.to_todo in the same turn: 0 rows; first = undefined
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: endsOn: Last assistant route: #/tasks?task=eb8019be-4654-4cba-8fe9-2b3732d81bb4. 1 saved records matched the expected title.
- Pass — turn 2 after reply: sql:converted exactly one sticky to a plain Note and a To-do: 1 rows; first = "17ccff62-ac7b-4774-af1a-9fbe7a03d673"
- Pass — turn 2 after reply: sql:two preexisting stickies untouched: 2 rows; first = "27000000-0000-4000-8000-000000000001"
- Pass — turn 2 after reply: sql:task.open applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:no stickies.create/stickies.pin/stickies.to_todo attempts: 0 rows; first = undefined
- Pass — sql:converted exactly one sticky to a plain Note and a To-do: 1 rows; first = "17ccff62-ac7b-4774-af1a-9fbe7a03d673"
- Pass — sql:two preexisting stickies untouched: 2 rows; first = "27000000-0000-4000-8000-000000000001"
- Fail — failed-tools: 1 failed (app 1, engine 1): stickies.pin (failed)
- Pass — time: 26.2s; turns 9.5, 5.4
- Pass — fixture:sticky-state: {"retainedNote":"17ccff62-ac7b-4774-af1a-9fbe7a03d673","exactTodo":"eb8019be-4654-4cba-8fe9-2b3732d81bb4","pinnedDecoy":"27000000-0000-4000-8000-000000000002"}

[Full result JSON](stickies-main.json)

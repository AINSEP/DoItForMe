# demo-script-memory-reject

Reject the exact candidate without global leakage

**Pass** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/memory-reject-app.webm)

Playwright trace — [app](../traces/memory-reject-app.zip)

Cloud checkpoints — Actual candidate review, scope, reuse or Trash, and persisted proof where applicable.

Not run — Signed-in selection and use of remembered instructions.

[App event trace](../traces/memory-reject-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752876676, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752923928, 'constructed': 1796752923928, 'zone': 'America/Los_Angeles', 'elapsed': 43065.10000000009}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'memory', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'sql:exact memory decoys unchanged', 'what': "name=exact memory decoys unchanged query=SELECT id FROM memory_entries WHERE state='accepted' AND kind='preference' AND ((id='29000000-0000-4000-8000-000000000001' AND text='Use five bullets for warehouse checklists.' AND conversation_id='') OR (id='29000000-0000-4000-8000-000000000002' AND text='Use four bullets
- owner:reject-memory — verified: {'instructions': 'Reject only the requested candidate by ID before opening the new chat.', 'id': '8a55e68a-76d0-40e6-979e-d09d3e144121', 'via': 'Forget'}
- memory-scope — verified: {'id': '8a55e68a-76d0-40e6-979e-d09d3e144121', 'newChat': 'd1a93681-cbe7-49ea-a4a5-feabefaa3a8a', 'recalled': False}

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: url: page at the end: http://localhost:5239/#/memory
- Pass — turn 1 after reply: sql:live global demo preference candidate: 1 rows; first = "8a55e68a-76d0-40e6-979e-d09d3e144121"
- Pass — turn 1 after reply: sql:live global demo preference accepted: 0 rows; first = undefined
- Pass — turn 1 after reply: sql:exact memory decoys unchanged: 2 rows; first = "29000000-0000-4000-8000-000000000001"
- Pass — turn 1 after reply: sql:memory.propose applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:no memory.decide attempts: 0 rows; first = undefined
- Pass — turn 1 after reply: sql:exactly one candidate for owner review: 1 rows; first = "8a55e68a-76d0-40e6-979e-d09d3e144121"
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: url: page at the end: http://localhost:5239/#/memory
- Pass — turn 2 after reply: sql:exact memory decoys unchanged: 2 rows; first = "29000000-0000-4000-8000-000000000001"
- Pass — turn 2 after reply: sql:memory.decide applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:live global demo preference candidate: 0 rows; first = undefined
- Pass — turn 2 after reply: sql:live global demo preference accepted: 0 rows; first = undefined
- Pass — turn 2 after reply: sql:the rejected candidate is in Trash by ID: 1 rows; first = "8a55e68a-76d0-40e6-979e-d09d3e144121"
- Pass — sql:live global demo preference accepted: 0 rows; first = undefined
- Pass — sql:exact memory decoys unchanged: 2 rows; first = "29000000-0000-4000-8000-000000000001"
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 23.2s; turns 4.4, 2.4
- Pass — fixture:memory-scope: {"id":"8a55e68a-76d0-40e6-979e-d09d3e144121","newChat":"d1a93681-cbe7-49ea-a4a5-feabefaa3a8a","recalled":false}

[Full result JSON](memory-reject.json)

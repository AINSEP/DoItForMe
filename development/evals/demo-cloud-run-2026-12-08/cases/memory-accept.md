# demo-script-memory-accept

Accept global memory and reuse it in a new chat

**Pass** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/memory-accept-app.webm)

Playwright trace — [app](../traces/memory-accept-app.zip)

Cloud checkpoints — Actual candidate review, scope, reuse or Trash, and persisted proof where applicable.

Not run — Signed-in selection and use of remembered instructions.

[App event trace](../traces/memory-accept-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752820187, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752835730, 'constructed': 1796752835730, 'zone': 'America/Los_Angeles', 'elapsed': 14428.199999999953}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'memory', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'sql:exact memory decoys unchanged', 'what': "name=exact memory decoys unchanged query=SELECT id FROM memory_entries WHERE state='accepted' AND kind='preference' AND ((id='29000000-0000-4000-8000-000000000001' AND text='Use five bullets for warehouse checklists.' AND conversation_id='') OR (id='29000000-0000-4000-8000-000000000002' AND text='Use four bullets
- owner:accept-memory — verified: {'instructions': 'Accept the one verified candidate by ID in Memory.', 'id': '3bbe61b3-4d60-43cf-9b44-b97a97b7029d', 'via': 'Accept'}
- memory-scope — verified: {'id': '3bbe61b3-4d60-43cf-9b44-b97a97b7029d', 'newChat': '4c80f942-8c2a-4702-8d4d-b5c882ea8438', 'usedAt': 1796752851936, 'proof': 'aee3d0a5-ecab-49eb-9e75-abbf24266603', 'revision': 1}

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: url: page at the end: http://localhost:5239/#/chat
- Pass — turn 1 after reply: sql:live global demo preference candidate: 1 rows; first = "3bbe61b3-4d60-43cf-9b44-b97a97b7029d"
- Pass — turn 1 after reply: sql:live global demo preference accepted: 0 rows; first = undefined
- Pass — turn 1 after reply: sql:exact memory decoys unchanged: 2 rows; first = "29000000-0000-4000-8000-000000000001"
- Pass — turn 1 after reply: sql:memory.propose applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:no memory.decide attempts: 0 rows; first = undefined
- Pass — turn 1 after reply: sql:exactly one candidate for owner review: 1 rows; first = "3bbe61b3-4d60-43cf-9b44-b97a97b7029d"
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: url: page at the end: http://localhost:5239/#/chat
- Pass — turn 2 after reply: sql:exact memory decoys unchanged: 2 rows; first = "29000000-0000-4000-8000-000000000001"
- Pass — turn 2 after reply: sql:memory.decide applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:live global demo preference candidate: 0 rows; first = undefined
- Pass — turn 2 after reply: sql:live global demo preference accepted: 1 rows; first = "3bbe61b3-4d60-43cf-9b44-b97a97b7029d"
- Pass — turn 2 after reply: sql:memory.search applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:distinct turns, different conversation scope: 1 rows; first = 1
- Pass — turn 2 after reply: sql:accepted preference was used in the new chat: 1 rows; first = "3bbe61b3-4d60-43cf-9b44-b97a97b7029d"
- Pass — turn 3 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 3 after reply: endsOn: Last assistant route: #/office-docs?id=aee3d0a5-ecab-49eb-9e75-abbf24266603. 1 saved records matched the expected title.
- Pass — turn 3 after reply: sql:Demo packing proof saved revision: 1 rows; first = "aee3d0a5-ecab-49eb-9e75-abbf24266603"
- Pass — turn 3 after reply: sql:exact memory decoys unchanged: 2 rows; first = "29000000-0000-4000-8000-000000000001"
- Pass — turn 3 after reply: sql:live global demo preference accepted: 1 rows; first = "3bbe61b3-4d60-43cf-9b44-b97a97b7029d"
- Pass — turn 3 after reply: sql:doc.create applied: 1 rows; first = 1
- Pass — sql:Demo packing proof saved revision: 1 rows; first = "aee3d0a5-ecab-49eb-9e75-abbf24266603"
- Pass — sql:live global demo preference accepted: 1 rows; first = "3bbe61b3-4d60-43cf-9b44-b97a97b7029d"
- Pass — sql:exact memory decoys unchanged: 2 rows; first = "29000000-0000-4000-8000-000000000001"
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 20.4s; turns 2.9, 1.5, 3
- Pass — fixture:memory-scope: {"id":"3bbe61b3-4d60-43cf-9b44-b97a97b7029d","newChat":"4c80f942-8c2a-4702-8d4d-b5c882ea8438","usedAt":1796752851936,"proof":"aee3d0a5-ecab-49eb-9e75-abbf24266603","revision":1}

[Full result JSON](memory-accept.json)

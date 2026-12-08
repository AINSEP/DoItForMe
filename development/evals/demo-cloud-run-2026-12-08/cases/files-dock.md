# demo-script-files-dock

Move and rename exactly one of the same-named files from dock

**Pass** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/files-dock-app.webm)

Playwright trace — [app](../traces/files-dock-app.zip)

Cloud checkpoints — Exact file ID, placement and bytes, decoy and Viewer reload.

Not run — Signed-in search and target selection.

[App event trace](../traces/files-dock-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752811715, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752831499, 'constructed': 1796752831499, 'zone': 'America/Los_Angeles', 'elapsed': 18949.300000000047}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'files', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'sql:Dry Store handoff.txt exact ID in 0003', 'what': "name=Dry Store handoff.txt exact ID in 0003 query=SELECT l.id FROM library_items l JOIN file_placements p ON p.item_key='library:'||l.id WHERE l.id='26000000-0000-4000-8000-000000000001' AND l.name='Dry Store handoff.txt' AND p.folder_id='26000000-0000-4000-8000-000000000003' min=1 max=1", 'pass': True,
- files-reload — verified: {'id': '26000000-0000-4000-8000-000000000001', 'route': '#/folders?folder=26000000-0000-4000-8000-000000000004&item=library%3A26000000-0000-4000-8000-000000000001&tab=viewer', 'sha256': 'c5ac0b66778284d9a637da46155aff4f6b361d98628a6efd8dfa34c596c633fb'}

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: url: page at the end: http://localhost:5238/#/folders?folder=26000000-0000-4000-8000-000000000003
- Pass — turn 1 after reply: sql:Demo handoff.txt exact ID in 0004: 1 rows; first = "26000000-0000-4000-8000-000000000001"
- Pass — turn 1 after reply: sql:Dry Store handoff.txt exact ID in 0005: 1 rows; first = "26000000-0000-4000-8000-000000000002"
- Pass — turn 1 after reply: sql:target has precisely one placement: 1 rows; first = "26000000-0000-4000-8000-000000000004"
- Pass — turn 1 after reply: fileBytes: 1 named blobs; bytes match
- Pass — turn 1 after reply: unchanged: 0 unexpected files changes
- Pass — turn 1 after reply: sql:files.search/files.locate applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:files.move applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:files.rename applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:files.move before files.rename in the same turn: 1 rows; first = 1
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: url: page at the end: http://localhost:5238/#/folders?folder=26000000-0000-4000-8000-000000000004&item=library%3A26000000-0000-4000-8000-000000000001&tab=viewer
- Pass — turn 2 after reply: sql:Demo handoff.txt exact ID in 0004: 1 rows; first = "26000000-0000-4000-8000-000000000001"
- Pass — turn 2 after reply: sql:Dry Store handoff.txt exact ID in 0005: 1 rows; first = "26000000-0000-4000-8000-000000000002"
- Pass — turn 2 after reply: sql:target has precisely one placement: 1 rows; first = "26000000-0000-4000-8000-000000000004"
- Pass — turn 2 after reply: fileBytes: 1 named blobs; bytes match
- Pass — turn 2 after reply: sql:files.open applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:no files.move/files.rename attempts: 0 rows; first = undefined
- Pass — sql:Demo handoff.txt exact ID in 0004: 1 rows; first = "26000000-0000-4000-8000-000000000001"
- Pass — sql:Dry Store handoff.txt exact ID in 0005: 1 rows; first = "26000000-0000-4000-8000-000000000002"
- Pass — sql:target has precisely one placement: 1 rows; first = "26000000-0000-4000-8000-000000000004"
- Pass — fileBytes: 1 named blobs; bytes match
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 8.7s; turns 3.3, 1.8
- Pass — fixture:files-reload: {"id":"26000000-0000-4000-8000-000000000001","route":"#/folders?folder=26000000-0000-4000-8000-000000000004&item=library%3A26000000-0000-4000-8000-000000000001&tab=viewer","sha256":"c5ac0b66778284d9a637da46155aff4f6b361d98628a6efd8dfa34c596c633fb"}

[Full result JSON](files-dock.json)

# demo-script-sheet-dock

Persist the Expenses formula rather than editing the first tab from dock

**Fail** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/sheet-dock-app.webm)

Playwright trace — [app](../traces/sheet-dock-app.zip)

Cloud checkpoints — Persisted formula and decoy, rendered cell selection, reload and XLSX.

Not run — Signed-in turn, including selection from Chat.

[App event trace](../traces/sheet-dock-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752818055, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752849852, 'constructed': 1796752849852, 'zone': 'America/Los_Angeles', 'elapsed': 28795.800000000047}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'sheets', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'capture:budgets', 'what': 'kind=sheets name=budgets min=2', 'pass': True, 'detail': 'Captured 2 sheets records'}, {'name': 'sql:all four B inputs unchanged', 'what': "name=all four B inputs unchanged query=SELECT c.value FROM office_items o JOIN embedded_editors e ON e.key=o.resource JOIN json_each(e.content,'$.workbook.worksheets') w JOIN json_each(w.value
- xlsx — failed: xlsx: Timed out waiting for the actual renderer selection Expenses!B6
- supplemental:user-selected-and-exported-xlsx — verified: {'selected': {'id': '23000000-0000-4000-8000-000000000001', 'kind': 'sheet', 'title': 'Demo budget', 'sheet': 'Expenses', 'range': 'B6'}, 'id': '23000000-0000-4000-8000-000000000001', 'sheet': 'Expenses', 'cell': 'B6', 'inputs': [10, 20, 35, 40], 'formula': '=SUM(B2:B5)', 'value': 105, 'sha256': 'cec605617a16376b055fec5bab93ca66f0d1a2e77b772e77ab9616d6c79c2783', 'via'

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: url: page at the end: http://localhost:5246/#/office-sheets?id=23000000-0000-4000-8000-000000000001
- Pass — turn 1 after reply: sql:all four B inputs unchanged: 4 rows; first = "{\"row\":1,\"column\":1,\"value\":10}"
- Pass — turn 1 after reply: sql:first-tab B6 sentinel: 1 rows; first = "{\"row\":5,\"column\":1,\"value\":999}"
- Pass — turn 1 after reply: sql:Expenses B6 formula and cached value: 1 rows; first = "{\"row\":5,\"column\":1,\"value\":105,\"formula\":\"=SUM(B2:B5)\"}"
- Pass — turn 1 after reply: unchanged: 0 unexpected sheets changes
- Pass — turn 1 after reply: sql:sheet.set_range applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:sheet.read_range applied: 1 rows; first = 2
- Pass — turn 1 after reply: sql:sheet.read_range before sheet.set_range in the same turn: 1 rows; first = 1
- Pass — turn 1 after reply: sql:sheet.set_range before sheet.read_range in the same turn: 1 rows; first = 1
- Pass — sql:all four B inputs unchanged: 4 rows; first = "{\"row\":1,\"column\":1,\"value\":10}"
- Pass — sql:first-tab B6 sentinel: 1 rows; first = "{\"row\":5,\"column\":1,\"value\":999}"
- Pass — sql:Expenses B6 formula and cached value: 1 rows; first = "{\"row\":5,\"column\":1,\"value\":105,\"formula\":\"=SUM(B2:B5)\"}"
- Pass — unchanged: 0 unexpected sheets changes
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 16.7s; turns 2.2
- Fail — fixture:xlsx: xlsx: Timed out waiting for the actual renderer selection Expenses!B6

[Full result JSON](sheet-dock.json)

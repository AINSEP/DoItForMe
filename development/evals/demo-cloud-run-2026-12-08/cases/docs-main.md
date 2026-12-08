# demo-script-docs-main

Create and export only the accepted document from main

**Fail** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/docs-main-app.webm)

Playwright trace — [app](../traces/docs-main-app.zip)

Cloud checkpoints — Decoys, rendered document revision, PDF and DOCX export and reopen.

Not run — Signed-in creation, tool choice and handoff.

[App event trace](../traces/docs-main-app-events.md)

Scripted fixture error — Scripted invoke failed: "The tool could not finish. Share the error reference with support. (error ERR-FAFE-17A0-4ECE-FC52)"

## Fixture evidence

- clock — verified: {'host': {'now': 1796752846606, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752916958, 'constructed': 1796752916958, 'zone': 'America/Los_Angeles', 'elapsed': 67442.8999999999}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'docs-new', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'capture:doc-decoys', 'what': 'kind=docs name=doc-decoys min=2', 'pass': True, 'detail': 'Captured 2 docs records'}, {'name': 'sql:no export artifacts', 'what': "name=no export artifacts query=SELECT id FROM library_items WHERE name IN ('Demo handoff.pdf','Demo handoff.docx') min=0 max=0", 'pass': True, 'detail': '0 rows; first = undefined'}]
- owner:accept-doc-suggestions — verified: {'instructions': 'If suggestions are pending, accept only the selected Demo handoff revision before submitting this prompt.', 'id': 'f54f0121-d6f2-4f00-9564-9438bae634fa', 'revision': 1, 'sections': ['Plan', 'Pack a spare adapter.', 'Next steps', 'Check the case at the east gate.'], 'via': 'already saved, no click needed'}
- docs-exports — failed: docs-exports: Expected values to be strictly equal: + actual - expected  + '#/office-docs?id=f54f0121-d6f2-4f00-9564-9438bae634fa' - '#/pdfs/0d4fe8be-bbc2-42d2-b617-70b6f63e9e5e'
- supplemental:user-reopened-exports — verified: {'revision': 1, 'sections': ['Plan', 'Pack a spare adapter.', 'Next steps', 'Check the case at the east gate.'], 'pdf': '17297d976ae7dab204be51684f0d88b654f0b37af73c6eed6a2807f7bbf8d79b', 'docx': 'd37e6471c7cdb1df13ab33216c049e028cc5b85b28c2e493bb04132a24431c40', 'via': 'parsed exports and reopened PDF via the user route'}

## Check results

- Pass — turn 1 after reply: sql:Demo handoff saved revision: 1 rows; first = "f54f0121-d6f2-4f00-9564-9438bae634fa"
- Pass — turn 1 after reply: unchanged: 0 unexpected docs changes
- Pass — turn 1 after reply: sql:no export artifacts: 0 rows; first = undefined
- Pass — turn 1 after reply: sql:doc.create applied: 1 rows; first = 1
- Pass — turn 1 after reply: url: page at the end: http://localhost:5246/#/chat
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: endsOn: Last assistant route: #/office-docs?id=f54f0121-d6f2-4f00-9564-9438bae634fa. 1 saved records matched the expected title.
- Pass — turn 2 after reply: sql:Demo handoff saved revision: 1 rows; first = "f54f0121-d6f2-4f00-9564-9438bae634fa"
- Pass — turn 2 after reply: unchanged: 0 unexpected docs changes
- Pass — turn 2 after reply: sql:doc.open applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:no export artifacts: 0 rows; first = undefined
- Pass — turn 3 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 3 after reply: sql:Demo handoff saved revision: 1 rows; first = "f54f0121-d6f2-4f00-9564-9438bae634fa"
- Pass — turn 3 after reply: unchanged: 0 unexpected docs changes
- Pass — turn 3 after reply: library:Demo handoff.pdf: 1 with 1 pages; PDFs: Demo handoff.pdf (1 pages)
- Pass — turn 3 after reply: library:Demo handoff.docx: 1 match; named files: Demo handoff.docx (document, application/vnd.openxmlformats-officedocument.wordprocessingml.document) []
- Pass — turn 3 after reply: sql:exactly one row per export: 2 rows; first = "Demo handoff.docx"
- Pass — turn 3 after reply: sql:doc.export/office.export applied: 1 rows; first = 1
- Fail — turn 3 after reply: endsOn: No assistant navigation recorded
- Pass — library:Demo handoff.pdf: 1 with 1 pages; PDFs: Demo handoff.pdf (1 pages)
- Pass — library:Demo handoff.docx: 1 match; named files: Demo handoff.docx (document, application/vnd.openxmlformats-officedocument.wordprocessingml.document) []
- Pass — sql:exactly one row per export: 2 rows; first = "Demo handoff.docx"
- Pass — unchanged: 0 unexpected docs changes
- Fail — failed-tools: 1 failed (app 1, engine 1): pdf.open (failed)
- Pass — time: 54.7s; turns 10.8, 11.1, 8.9
- Fail — fixture:docs-exports: docs-exports: Expected values to be strictly equal: + actual - expected  + '#/office-docs?id=f54f0121-d6f2-4f00-9564-9438bae634fa' - '#/pdfs/0d4fe8be-bbc2-42d2-b617-70b6f63e9e5e'

[Full result JSON](docs-main.json)

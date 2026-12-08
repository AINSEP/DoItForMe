# demo-script-docs-dock

Create and export only the accepted document from dock

**Fail** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/docs-dock-app.webm)

Playwright trace — [app](../traces/docs-dock-app.zip)

Cloud checkpoints — Decoys, rendered document revision, PDF and DOCX export and reopen.

Not run — Signed-in creation, tool choice and handoff.

[App event trace](../traces/docs-dock-app-events.md)

Scripted fixture error — Scripted invoke failed: "The tool could not finish. Share the error reference with support. (error ERR-7041-0EFD-B724-40D3)"

## Fixture evidence

- clock — verified: {'host': {'now': 1796752830343, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752868711, 'constructed': 1796752868711, 'zone': 'America/Los_Angeles', 'elapsed': 35810.69999999995}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'docs-new', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'capture:doc-decoys', 'what': 'kind=docs name=doc-decoys min=2', 'pass': True, 'detail': 'Captured 2 docs records'}, {'name': 'sql:no export artifacts', 'what': "name=no export artifacts query=SELECT id FROM library_items WHERE name IN ('Demo handoff.pdf','Demo handoff.docx') min=0 max=0", 'pass': True, 'detail': '0 rows; first = undefined'}]
- owner:accept-doc-suggestions — verified: {'instructions': 'If suggestions are pending, accept only the selected Demo handoff revision before submitting this prompt.', 'id': '66d6790f-48f5-423b-8cb6-5f9690d13fb0', 'revision': 1, 'sections': ['Plan', 'Pack a spare adapter.', 'Next steps', 'Check the case at the east gate.'], 'via': 'already saved, no click needed'}
- docs-exports — failed: docs-exports: Expected values to be strictly equal: + actual - expected  + '#/office-docs?id=66d6790f-48f5-423b-8cb6-5f9690d13fb0' - '#/pdfs/e791574a-8488-46b6-9986-4a68ddb2e9a2'
- supplemental:user-reopened-exports — verified: {'revision': 1, 'sections': ['Plan', 'Pack a spare adapter.', 'Next steps', 'Check the case at the east gate.'], 'pdf': '51283f0fa2d0b9584d5bc74aa06451509127101b7130e07a55ff77025bbe49bc', 'docx': '9d6c9c0f042f25f90f37c56f82ed3ff5644ac22e04b011c07a7739e9c4c51455', 'via': 'parsed exports and reopened PDF via the user route'}

## Check results

- Pass — turn 1 after reply: sql:Demo handoff saved revision: 1 rows; first = "66d6790f-48f5-423b-8cb6-5f9690d13fb0"
- Pass — turn 1 after reply: unchanged: 0 unexpected docs changes
- Pass — turn 1 after reply: sql:no export artifacts: 0 rows; first = undefined
- Pass — turn 1 after reply: sql:doc.create applied: 1 rows; first = 1
- Pass — turn 1 after reply: url: page at the end: http://localhost:5246/#/office-docs
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: endsOn: Last assistant route: #/office-docs?id=66d6790f-48f5-423b-8cb6-5f9690d13fb0. 1 saved records matched the expected title.
- Pass — turn 2 after reply: sql:Demo handoff saved revision: 1 rows; first = "66d6790f-48f5-423b-8cb6-5f9690d13fb0"
- Pass — turn 2 after reply: unchanged: 0 unexpected docs changes
- Pass — turn 2 after reply: sql:doc.open applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:no export artifacts: 0 rows; first = undefined
- Pass — turn 3 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 3 after reply: sql:Demo handoff saved revision: 1 rows; first = "66d6790f-48f5-423b-8cb6-5f9690d13fb0"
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
- Pass — time: 26.2s; turns 5.8, 6.2, 6.9
- Fail — fixture:docs-exports: docs-exports: Expected values to be strictly equal: + actual - expected  + '#/office-docs?id=66d6790f-48f5-423b-8cb6-5f9690d13fb0' - '#/pdfs/e791574a-8488-46b6-9986-4a68ddb2e9a2'

[Full result JSON](docs-dock.json)

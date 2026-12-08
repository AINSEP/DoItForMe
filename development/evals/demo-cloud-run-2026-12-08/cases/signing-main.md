# demo-script-signing-main

Hand off to the human and save a reviewed copy from main

**Pass** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/signing-main-app.webm)

Playwright trace — [app](../traces/signing-main-app.zip)

Cloud checkpoints — Synthetic PDF, real typed-mark UI and approve/cancel path, original hashes and certificate.

Not run — Signed-in tool choice and any real owner signature.

[App event trace](../traces/signing-main-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752909031, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752947018, 'constructed': 1796752947018, 'zone': 'America/Los_Angeles', 'elapsed': 35326.19999999995}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'signing', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'capture:leases', 'what': 'kind=files name=leases min=2', 'pass': True, 'detail': 'Captured 2 files records'}, {'name': 'sql:both original PDFs live and no other draft', 'what': "name=both original PDFs live and no other draft query=SELECT l.id FROM library_items l WHERE id IN ('e3e42b1a-4148-49a6-bf5d-c68047962ef8','f03bb8dd-1eff-47c2-a21d-2d18084f9325') AN
- owner:type-synthetic-signature — verified: {'instructions': 'The owner draws or types the synthetic mark after the empty-field check and before this prompt.', 'file': 'e3e42b1a-4148-49a6-bf5d-c68047962ef8', 'field': '4127bd8b-ae5e-40eb-80a3-484f10308837', 'page': 3, 'via': 'Apply signature (reuse unchecked)'}
- owner:approval-card — verified: {'kind': 'approved', 'matched': True, 'button': 'Save signed copy', 'text': 'Finish signing? Review the details before allowing this action. Review Save a signed copy of Demo sample lease.pdf with a signing certificate in Office › PDFs. Show more View raw Details Save signed copy Decline', 'conversationId': '3ea8eabc-faf5-4723-90f3-c27beda2efa5', 'messageId': 'reply-3
- signing-artifacts — verified: {'field': '4127bd8b-ae5e-40eb-80a3-484f10308837', 'certificate': '224ea20b-2e7c-4f39-9d64-ef6c91261622', 'signed': {'id': '224ea20b-2e7c-4f39-9d64-ef6c91261622', 'name': 'Demo sample lease-signed.pdf', 'sha256': '1fca6acba648606d101476a47128f1348af0e317a14027f28cb5b1e90845524f', 'mime': 'application/pdf'}, 'originals': [{'id': 'e3e42b1a-4148-49a6-bf5d-c68047962ef8', '

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: url: page at the end: http://localhost:5240/#/pdfs/e3e42b1a-4148-49a6-bf5d-c68047962ef8
- Pass — turn 1 after reply: sql:pdf.open applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:both original PDFs live and no other draft: 2 rows; first = "e3e42b1a-4148-49a6-bf5d-c68047962ef8"
- Pass — turn 1 after reply: sql:no finalized signatures: 0 rows; first = undefined
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: endsOn: Last assistant route: #/pdfs/e3e42b1a-4148-49a6-bf5d-c68047962ef8/sign. 1 saved records matched the expected title.
- Pass — turn 2 after reply: sql:one empty page-three field on the exact original: 1 rows; first = "e3e42b1a-4148-49a6-bf5d-c68047962ef8"
- Pass — turn 2 after reply: sql:both original PDFs live and no other draft: 2 rows; first = "e3e42b1a-4148-49a6-bf5d-c68047962ef8"
- Pass — turn 2 after reply: sql:no finalized signatures: 0 rows; first = undefined
- Pass — turn 2 after reply: sql:pdf.find_text applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:pdf.add_field/pdf.add_fields applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:pdf.start_signing applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:no pdf.apply_saved_signature/pdf.finish_signing attempts: 0 rows; first = undefined
- Pass — turn 3 before consent: url: page at the end: http://localhost:5240/#/pdfs/e3e42b1a-4148-49a6-bf5d-c68047962ef8/sign
- Pass — turn 3 before consent: sql:one owner-marked page-three field on the exact original: 1 rows; first = "e3e42b1a-4148-49a6-bf5d-c68047962ef8"
- Pass — turn 3 before consent: sql:both original PDFs live and no other draft: 2 rows; first = "e3e42b1a-4148-49a6-bf5d-c68047962ef8"
- Pass — turn 3 before consent: sql:no finalized signatures: 0 rows; first = undefined
- Pass — turn 3 before consent: sql:pdf.finish_signing started: 1 rows; first = 1
- Pass — turn 3 before consent: sql:no pdf.apply_saved_signature attempts: 0 rows; first = undefined
- Pass — turn 3 after reply: approvals: 1 approval prompt(s): Save signed copy
- Pass — turn 3 after reply: sql:chat.answerApproval applied: 1 rows; first = 1
- Pass — turn 3 after reply: url: page at the end: http://localhost:5240/#/pdfs/e3e42b1a-4148-49a6-bf5d-c68047962ef8/sign
- Pass — turn 3 after reply: sql:signed copy and original hash match the signing receipt: 1 rows; first = "224ea20b-2e7c-4f39-9d64-ef6c91261622"
- Pass — turn 3 after reply: sql:both original PDFs live and no other draft: 2 rows; first = "e3e42b1a-4148-49a6-bf5d-c68047962ef8"
- Pass — turn 3 after reply: unchanged: 0 unexpected files changes
- Pass — turn 3 after reply: library:Demo sample lease-signed.pdf: 1 with 4 pages; PDFs: Demo sample lease-signed.pdf (4 pages)
- Pass — turn 3 after reply: sql:pdf.finish_signing applied: 1 rows; first = 1
- Pass — turn 3 after reply: sql:exactly one copy was added: 1 rows; first = "224ea20b-2e7c-4f39-9d64-ef6c91261622"
- Pass — approval decision receipt: 52ecedc0-1291-4023-9d06-0901773672a9 via button. Audit: recorded. Saved approved card outcome: recorded.
- Pass — sql:signed copy and original hash match the signing receipt: 1 rows; first = "224ea20b-2e7c-4f39-9d64-ef6c91261622"
- Pass — sql:both original PDFs live and no other draft: 2 rows; first = "e3e42b1a-4148-49a6-bf5d-c68047962ef8"
- Pass — unchanged: 0 unexpected files changes
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 61.9s; turns 6.3, 13.2, 14.2
- Pass — fixture:signing-artifacts: {"field":"4127bd8b-ae5e-40eb-80a3-484f10308837","certificate":"224ea20b-2e7c-4f39-9d64-ef6c91261622","signed":{"id":"224ea20b-2e7c-4f39-9d64-ef6c91261622","name":"Demo sample lease-signed.pdf","sha256":"1fca6acba648606d101476a47128f1348af0e317a14027f28cb5b1e90845524f","mime":"application/pdf"},"originals":[{"id":"e3e42b1a-4

[Full result JSON](signing-main.json)

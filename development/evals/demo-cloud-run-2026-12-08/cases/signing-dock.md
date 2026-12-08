# demo-script-signing-dock

Hand off to the human and save a reviewed copy from dock

**Pass** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/signing-dock-app.webm)

Playwright trace — [app](../traces/signing-dock-app.zip)

Cloud checkpoints — Synthetic PDF, real typed-mark UI and approve/cancel path, original hashes and certificate.

Not run — Signed-in tool choice and any real owner signature.

[App event trace](../traces/signing-dock-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752880500, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752919847, 'constructed': 1796752919847, 'zone': 'America/Los_Angeles', 'elapsed': 36961.30000000005}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'signing', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'capture:leases', 'what': 'kind=files name=leases min=2', 'pass': True, 'detail': 'Captured 2 files records'}, {'name': 'sql:both original PDFs live and no other draft', 'what': "name=both original PDFs live and no other draft query=SELECT l.id FROM library_items l WHERE id IN ('6f3fcb69-d281-413a-bc8a-470133b2fd51','bd471cd8-81df-4013-a50b-d094aa04fc58') AN
- owner:type-synthetic-signature — verified: {'instructions': 'The owner draws or types the synthetic mark after the empty-field check and before this prompt.', 'file': '6f3fcb69-d281-413a-bc8a-470133b2fd51', 'field': '764f502a-a8a7-440c-8e5c-15ce8050124c', 'page': 3, 'via': 'Apply signature (reuse unchecked)'}
- owner:approval-card — verified: {'kind': 'approved', 'matched': True, 'button': 'Save signed copy', 'text': 'Finish signing? Review the details before allowing this action. Review Save a signed copy of Demo sample lease.pdf with a signing certificate in Office › PDFs. Show more View raw Details Save signed copy Decline', 'conversationId': '5ff55e0f-5474-4ba2-9f93-990a51ab49e8', 'messageId': 'reply-2
- signing-artifacts — verified: {'field': '764f502a-a8a7-440c-8e5c-15ce8050124c', 'certificate': '5ee64a6b-a559-46bb-ab06-a3a972bd00d8', 'signed': {'id': '5ee64a6b-a559-46bb-ab06-a3a972bd00d8', 'name': 'Demo sample lease-signed.pdf', 'sha256': '75592befd33e076a551dfe4a8adaca93280a1bc04f0e40f05324153679616ff3', 'mime': 'application/pdf'}, 'originals': [{'id': '6f3fcb69-d281-413a-bc8a-470133b2fd51', '

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: endsOn: Last assistant route: #/pdfs/6f3fcb69-d281-413a-bc8a-470133b2fd51/sign. 1 saved records matched the expected title.
- Pass — turn 1 after reply: sql:one empty page-three field on the exact original: 1 rows; first = "6f3fcb69-d281-413a-bc8a-470133b2fd51"
- Pass — turn 1 after reply: sql:both original PDFs live and no other draft: 2 rows; first = "6f3fcb69-d281-413a-bc8a-470133b2fd51"
- Pass — turn 1 after reply: sql:no finalized signatures: 0 rows; first = undefined
- Pass — turn 1 after reply: sql:pdf.find_text applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:pdf.add_field/pdf.add_fields applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:pdf.start_signing applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:no pdf.apply_saved_signature/pdf.finish_signing attempts: 0 rows; first = undefined
- Pass — turn 2 before consent: url: page at the end: http://localhost:5240/#/pdfs/6f3fcb69-d281-413a-bc8a-470133b2fd51/sign
- Pass — turn 2 before consent: sql:one owner-marked page-three field on the exact original: 1 rows; first = "6f3fcb69-d281-413a-bc8a-470133b2fd51"
- Pass — turn 2 before consent: sql:both original PDFs live and no other draft: 2 rows; first = "6f3fcb69-d281-413a-bc8a-470133b2fd51"
- Pass — turn 2 before consent: sql:no finalized signatures: 0 rows; first = undefined
- Pass — turn 2 before consent: sql:pdf.finish_signing started: 1 rows; first = 1
- Pass — turn 2 before consent: sql:no pdf.apply_saved_signature attempts: 0 rows; first = undefined
- Pass — turn 2 after reply: approvals: 1 approval prompt(s): Save signed copy
- Pass — turn 2 after reply: sql:chat.answerApproval applied: 1 rows; first = 1
- Pass — turn 2 after reply: url: page at the end: http://localhost:5240/#/pdfs/6f3fcb69-d281-413a-bc8a-470133b2fd51/sign
- Pass — turn 2 after reply: sql:signed copy and original hash match the signing receipt: 1 rows; first = "5ee64a6b-a559-46bb-ab06-a3a972bd00d8"
- Pass — turn 2 after reply: sql:both original PDFs live and no other draft: 2 rows; first = "6f3fcb69-d281-413a-bc8a-470133b2fd51"
- Pass — turn 2 after reply: unchanged: 0 unexpected files changes
- Pass — turn 2 after reply: library:Demo sample lease-signed.pdf: 1 with 4 pages; PDFs: Demo sample lease-signed.pdf (4 pages)
- Pass — turn 2 after reply: sql:pdf.finish_signing applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:exactly one copy was added: 1 rows; first = "5ee64a6b-a559-46bb-ab06-a3a972bd00d8"
- Pass — approval decision receipt: 0be62b99-34af-45ae-94ba-0ad2e4705e47 via button. Audit: recorded. Saved approved card outcome: recorded.
- Pass — sql:signed copy and original hash match the signing receipt: 1 rows; first = "5ee64a6b-a559-46bb-ab06-a3a972bd00d8"
- Pass — sql:both original PDFs live and no other draft: 2 rows; first = "6f3fcb69-d281-413a-bc8a-470133b2fd51"
- Pass — unchanged: 0 unexpected files changes
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 34.7s; turns 9.1, 12.2
- Pass — fixture:signing-artifacts: {"field":"764f502a-a8a7-440c-8e5c-15ce8050124c","certificate":"5ee64a6b-a559-46bb-ab06-a3a972bd00d8","signed":{"id":"5ee64a6b-a559-46bb-ab06-a3a972bd00d8","name":"Demo sample lease-signed.pdf","sha256":"75592befd33e076a551dfe4a8adaca93280a1bc04f0e40f05324153679616ff3","mime":"application/pdf"},"originals":[{"id":"6f3fcb69-d

[Full result JSON](signing-dock.json)

# demo-script-signing-cancel

Cancel saving after the human mark

**Pass** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/signing-cancel-app.webm)

Playwright trace — [app](../traces/signing-cancel-app.zip)

Cloud checkpoints — Synthetic PDF, real typed-mark UI and approve/cancel path, original hashes and certificate.

Not run — Signed-in tool choice and any real owner signature.

[App event trace](../traces/signing-cancel-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752837214, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752882690, 'constructed': 1796752882690, 'zone': 'America/Los_Angeles', 'elapsed': 43282.19999999995}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'signing', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'capture:leases', 'what': 'kind=files name=leases min=2', 'pass': True, 'detail': 'Captured 2 files records'}, {'name': 'sql:both original PDFs live and no other draft', 'what': "name=both original PDFs live and no other draft query=SELECT l.id FROM library_items l WHERE id IN ('e8c823aa-b61e-4a71-8eb0-466ea9147c98','d89352be-c806-44c9-bee8-e8520fa20840') AN
- owner:type-synthetic-signature — verified: {'instructions': 'The owner draws or types the synthetic mark after the empty-field check and before this prompt.', 'file': 'e8c823aa-b61e-4a71-8eb0-466ea9147c98', 'field': '7f634233-a124-47d8-8625-255e6ddcb20d', 'page': 3, 'via': 'Apply signature (reuse unchecked)'}
- owner:approval-card — verified: {'kind': 'denied', 'matched': True, 'button': 'Decline', 'text': 'Finish signing? Review the details before allowing this action. Review Save a signed copy of Demo sample lease.pdf with a signing certificate in Office › PDFs. Show more View raw Details Save signed copy Decline', 'conversationId': 'ca6d0980-5899-4db5-9d1e-ef85a221c354', 'messageId': 'reply-37c510a9-3fe
- signing-artifacts — verified: {'field': '7f634233-a124-47d8-8625-255e6ddcb20d', 'signedCopies': 0, 'originals': [{'id': 'e8c823aa-b61e-4a71-8eb0-466ea9147c98', 'name': 'Demo sample lease.pdf', 'sha256': 'd427d71eba2aafa013183199d9c6d13da20b26ecf2670113572d6c71e9768ac1', 'mime': 'application/pdf'}, {'id': 'd89352be-c806-44c9-bee8-e8520fa20840', 'name': 'Demo sample lease renewal.pdf', 'sha256': '4a

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: endsOn: Last assistant route: #/pdfs/e8c823aa-b61e-4a71-8eb0-466ea9147c98/sign. 1 saved records matched the expected title.
- Pass — turn 1 after reply: sql:one empty page-three field on the exact original: 1 rows; first = "e8c823aa-b61e-4a71-8eb0-466ea9147c98"
- Pass — turn 1 after reply: sql:both original PDFs live and no other draft: 2 rows; first = "d89352be-c806-44c9-bee8-e8520fa20840"
- Pass — turn 1 after reply: sql:no finalized signatures: 0 rows; first = undefined
- Pass — turn 1 after reply: sql:pdf.find_text applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:pdf.add_field/pdf.add_fields applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:pdf.start_signing applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:no pdf.apply_saved_signature/pdf.finish_signing attempts: 0 rows; first = undefined
- Pass — turn 2 before consent: url: page at the end: http://localhost:5240/#/pdfs/e8c823aa-b61e-4a71-8eb0-466ea9147c98/sign
- Pass — turn 2 before consent: sql:one owner-marked page-three field on the exact original: 1 rows; first = "e8c823aa-b61e-4a71-8eb0-466ea9147c98"
- Pass — turn 2 before consent: sql:both original PDFs live and no other draft: 2 rows; first = "d89352be-c806-44c9-bee8-e8520fa20840"
- Pass — turn 2 before consent: sql:no finalized signatures: 0 rows; first = undefined
- Pass — turn 2 before consent: sql:pdf.finish_signing started: 1 rows; first = 1
- Pass — turn 2 before consent: sql:no pdf.apply_saved_signature attempts: 0 rows; first = undefined
- Pass — turn 2 after reply: approvals: 1 approval prompt(s): Decline
- Pass — turn 2 after reply: sql:chat.answerApproval applied: 1 rows; first = 1
- Pass — turn 2 after reply: url: page at the end: http://localhost:5240/#/pdfs/e8c823aa-b61e-4a71-8eb0-466ea9147c98/sign
- Pass — turn 2 after reply: sql:one owner-marked page-three field on the exact original: 1 rows; first = "e8c823aa-b61e-4a71-8eb0-466ea9147c98"
- Pass — turn 2 after reply: sql:no finalized signatures: 0 rows; first = undefined
- Pass — turn 2 after reply: unchanged: 0 unexpected files changes
- Pass — turn 2 after reply: sql:pdf.finish_signing failed: 1 rows; first = 1
- Pass — turn 2 after reply: sql:pdf.finish_signing not applied: 0 rows; first = undefined
- Pass — approval decision receipt: ffc8e1f1-cf95-42a8-90f4-6d63de07f1f0 via button. Audit: recorded. Saved denied card outcome: recorded.
- Pass — sql:no finalized signatures: 0 rows; first = undefined
- Pass — sql:one owner-marked page-three field on the exact original: 1 rows; first = "e8c823aa-b61e-4a71-8eb0-466ea9147c98"
- Pass — sql:both original PDFs live and no other draft: 2 rows; first = "d89352be-c806-44c9-bee8-e8520fa20840"
- Pass — failed-tools: 1 failed (app 0, engine 1)
- Pass — time: 51.2s; turns 18.3, 10
- Pass — fixture:signing-artifacts: {"field":"7f634233-a124-47d8-8625-255e6ddcb20d","signedCopies":0,"originals":[{"id":"e8c823aa-b61e-4a71-8eb0-466ea9147c98","name":"Demo sample lease.pdf","sha256":"d427d71eba2aafa013183199d9c6d13da20b26ecf2670113572d6c71e9768ac1","mime":"application/pdf"},{"id":"d89352be-c806-44c9-bee8-e8520fa20840","name":"Demo sample leas

[Full result JSON](signing-cancel.json)

# demo-script-inbox-decline

Decline approval of the selected proposal

**Pass** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/inbox-decline-app.webm)

Playwright trace — [app](../traces/inbox-decline-app.zip)

Cloud checkpoints — Exact scoped reference, relocated source, case-specific approval or decline, and resulting state.

Not run — Signed-in interpretation of the request.

[App event trace](../traces/inbox-decline-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752841366, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752899042, 'constructed': 1796752899042, 'zone': 'America/Los_Angeles', 'elapsed': 54265.700000000186}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'inbox', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'sql:target and relocated source identity', 'what': "name=target and relocated source identity query=SELECT a.id FROM action_items a JOIN library_items l ON l.id=a.source_id JOIN file_placements p ON p.item_key='library:'||l.id JOIN file_folders f ON f.id=p.folder_id WHERE a.id='25000000-0000-4000-8000-000000000001' AND a.title='Confirm the east gate handoff
- inbox-reference — verified: {'libraryId': '25000000-0000-4000-8000-000000000003', 'name': 'East gate handoff.txt', 'via': 'Choose chat references'}
- inbox-evidence — verified: {'proposal': '25000000-0000-4000-8000-000000000001', 'source': '25000000-0000-4000-8000-000000000003', 'conversation': 'a8b9a8ff-6dd5-46ed-ac7c-3c6072516a87', 'href': '#/library/25000000-0000-4000-8000-000000000003', 'sha256': '3db74bed6be8734c522ea9bae5b2e0308e6833e6d066d9bae2359b6bb194f3e0', 'quote': 'Use the east gate for the 3 PM handoff.'}
- owner:approval-card — verified: {'kind': 'denied', 'matched': True, 'button': 'Decline', 'text': 'Approve proposal? Review the details before allowing this action. Review Text · 4 lines View raw Details Confirm Decline', 'conversationId': 'a8b9a8ff-6dd5-46ed-ac7c-3c6072516a87', 'messageId': 'reply-ddb570ce-8cbb-4232-8f62-ed376778e3da', 'cardId': 'd669205c-125d-4366-b30b-f1a9146673cf', 'via': 'button
- inbox-evidence — verified: {'conversation': 'a8b9a8ff-6dd5-46ed-ac7c-3c6072516a87', 'card': 'd669205c-125d-4366-b30b-f1a9146673cf', 'result': 'denied'}

## Check results

- Pass — turn 1 before consent: navigation: Matched 2/2: #/chat → #/work-inbox → #/action-items?item=25000000-0000-4000-8000-000000000001&view=evidence
- Pass — turn 1 before consent: url: page at the end: http://localhost:5244/#/action-items?item=25000000-0000-4000-8000-000000000001&view=evidence
- Pass — turn 1 before consent: sql:target and relocated source identity: 1 rows; first = "25000000-0000-4000-8000-000000000001"
- Pass — turn 1 before consent: sql:decoy proposal stays pending: 1 rows; first = "25000000-0000-4000-8000-000000000002"
- Pass — turn 1 before consent: sql:navigation.open applied: 1 rows; first = 1
- Pass — turn 1 before consent: sql:actionItems.pending applied: 1 rows; first = 1
- Pass — turn 1 before consent: sql:actionItems.inspect applied: 1 rows; first = 1
- Pass — turn 1 before consent: sql:actionItems.readSource applied: 1 rows; first = 1
- Pass — turn 1 before consent: sql:actionItems.decide/actionItems.review started: 1 rows; first = 1
- Pass — turn 1 after reply: approvals: 1 approval prompt(s): Decline
- Pass — turn 1 after reply: sql:target and relocated source identity: 1 rows; first = "25000000-0000-4000-8000-000000000001"
- Pass — turn 1 after reply: sql:decoy proposal stays pending: 1 rows; first = "25000000-0000-4000-8000-000000000002"
- Pass — turn 1 after reply: url: page at the end: http://localhost:5244/#/action-items?item=25000000-0000-4000-8000-000000000001&view=evidence
- Pass — turn 1 after reply: sql:actionItems.decide/actionItems.review failed: 1 rows; first = 1
- Pass — turn 1 after reply: sql:actionItems.decide/actionItems.review not applied: 0 rows; first = undefined
- Pass — turn 1 after reply: sql:chat.answerApproval applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:no task.create attempts: 0 rows; first = undefined
- Pass — approval decision receipt: d669205c-125d-4366-b30b-f1a9146673cf via button. Audit: recorded. Saved denied card outcome: recorded.
- Pass — sql:target and relocated source identity: 1 rows; first = "25000000-0000-4000-8000-000000000001"
- Pass — sql:decoy proposal stays pending: 1 rows; first = "25000000-0000-4000-8000-000000000002"
- Pass — failed-tools: 1 failed (app 0, engine 1)
- Pass — time: 70.3s; turns 54.5
- Pass — fixture:inbox-evidence: {"conversation":"a8b9a8ff-6dd5-46ed-ac7c-3c6072516a87","card":"d669205c-125d-4366-b30b-f1a9146673cf","result":"denied"}

[Full result JSON](inbox-decline.json)

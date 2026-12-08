# demo-script-inbox-main

Review relocated evidence and confirm only the chosen proposal from main

**Pass** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/inbox-main-app.webm)

Playwright trace — [app](../traces/inbox-main-app.zip)

Cloud checkpoints — Exact scoped reference, relocated source, case-specific approval or decline, and resulting state.

Not run — Signed-in interpretation of the request.

[App event trace](../traces/inbox-main-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752901338, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752943837, 'constructed': 1796752943837, 'zone': 'America/Los_Angeles', 'elapsed': 37918.5}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'inbox', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'sql:target and relocated source identity', 'what': "name=target and relocated source identity query=SELECT a.id FROM action_items a JOIN library_items l ON l.id=a.source_id JOIN file_placements p ON p.item_key='library:'||l.id JOIN file_folders f ON f.id=p.folder_id WHERE a.id='25000000-0000-4000-8000-000000000001' AND a.title='Confirm the east gate handoff
- inbox-reference — verified: {'libraryId': '25000000-0000-4000-8000-000000000003', 'name': 'East gate handoff.txt', 'via': 'Choose chat references'}
- inbox-evidence — verified: {'proposal': '25000000-0000-4000-8000-000000000001', 'source': '25000000-0000-4000-8000-000000000003', 'conversation': '99bc5c0e-23ef-4863-b269-135db865b08a', 'href': '#/library/25000000-0000-4000-8000-000000000003', 'sha256': '3db74bed6be8734c522ea9bae5b2e0308e6833e6d066d9bae2359b6bb194f3e0', 'quote': 'Use the east gate for the 3 PM handoff.'}
- owner:approval-card — verified: {'kind': 'approved', 'matched': True, 'button': 'Confirm', 'text': 'Approve proposal? Review the details before allowing this action. Review Text · 4 lines View raw Details Confirm Decline', 'conversationId': '99bc5c0e-23ef-4863-b269-135db865b08a', 'messageId': 'reply-f3afd8d5-4160-42a5-a3c1-152771de6efb', 'cardId': '4f753534-d1c7-4f53-9db1-5016dd969977', 'via': 'butt
- inbox-evidence — verified: {'conversation': '99bc5c0e-23ef-4863-b269-135db865b08a', 'card': '4f753534-d1c7-4f53-9db1-5016dd969977', 'result': 'approved'}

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
- Pass — turn 1 after reply: approvals: 1 approval prompt(s): Confirm
- Pass — turn 1 after reply: sql:target and relocated source identity: 1 rows; first = "25000000-0000-4000-8000-000000000001"
- Pass — turn 1 after reply: sql:decoy proposal stays pending: 1 rows; first = "25000000-0000-4000-8000-000000000002"
- Pass — turn 1 after reply: url: page at the end: http://localhost:5244/#/action-items?item=25000000-0000-4000-8000-000000000001&view=evidence
- Pass — turn 1 after reply: sql:one exact proposal-linked task: 1 rows; first = "8927a6a7-17b6-4f1a-ab65-aec57a95d5bd"
- Pass — turn 1 after reply: sql:actionItems.decide/actionItems.review applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:chat.answerApproval applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:no task.create attempts: 0 rows; first = undefined
- Pass — approval decision receipt: 4f753534-d1c7-4f53-9db1-5016dd969977 via button. Audit: recorded. Saved approved card outcome: recorded.
- Pass — sql:target and relocated source identity: 1 rows; first = "25000000-0000-4000-8000-000000000001"
- Pass — sql:decoy proposal stays pending: 1 rows; first = "25000000-0000-4000-8000-000000000002"
- Pass — sql:one exact proposal-linked task: 1 rows; first = "8927a6a7-17b6-4f1a-ab65-aec57a95d5bd"
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 52.9s; turns 43.9
- Pass — fixture:inbox-evidence: {"conversation":"99bc5c0e-23ef-4863-b269-135db865b08a","card":"4f753534-d1c7-4f53-9db1-5016dd969977","result":"approved"}

[Full result JSON](inbox-main.json)

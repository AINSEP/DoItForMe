# demo-script-inbox-dock

Review relocated evidence and confirm only the chosen proposal from dock

**Pass** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/inbox-dock-app.webm)

Playwright trace — [app](../traces/inbox-dock-app.zip)

Cloud checkpoints — Exact scoped reference, relocated source, case-specific approval or decline, and resulting state.

Not run — Signed-in interpretation of the request.

[App event trace](../traces/inbox-dock-app-events.md)

## Fixture evidence

- clock — verified: {'host': {'now': 1796752845279, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752915770, 'constructed': 1796752915770, 'zone': 'America/Los_Angeles', 'elapsed': 69045.5}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'inbox', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'sql:target and relocated source identity', 'what': "name=target and relocated source identity query=SELECT a.id FROM action_items a JOIN library_items l ON l.id=a.source_id JOIN file_placements p ON p.item_key='library:'||l.id JOIN file_folders f ON f.id=p.folder_id WHERE a.id='25000000-0000-4000-8000-000000000001' AND a.title='Confirm the east gate handoff
- inbox-reference — verified: {'libraryId': '25000000-0000-4000-8000-000000000003', 'name': 'East gate handoff.txt', 'via': 'Choose chat references'}
- inbox-evidence — verified: {'proposal': '25000000-0000-4000-8000-000000000001', 'source': '25000000-0000-4000-8000-000000000003', 'conversation': 'e57490a7-2523-490a-b018-5e07938c0e06', 'href': '#/library/25000000-0000-4000-8000-000000000003', 'sha256': '3db74bed6be8734c522ea9bae5b2e0308e6833e6d066d9bae2359b6bb194f3e0', 'quote': 'Use the east gate for the 3 PM handoff.'}
- owner:approval-card — verified: {'kind': 'approved', 'matched': True, 'button': 'Confirm', 'text': 'Approve proposal? Review the details before allowing this action. Review Text · 4 lines View raw Details Confirm Decline', 'conversationId': 'e57490a7-2523-490a-b018-5e07938c0e06', 'messageId': 'reply-1534a326-fd42-4a46-8e4f-101977e8b22a', 'cardId': 'ec44523c-7ef8-429f-ba24-c3e9bc353220', 'via': 'butt
- inbox-evidence — verified: {'conversation': 'e57490a7-2523-490a-b018-5e07938c0e06', 'card': 'ec44523c-7ef8-429f-ba24-c3e9bc353220', 'result': 'approved'}

## Check results

- Pass — turn 1 before consent: navigation: Matched 2/2: #/dashboard → #/work-inbox → #/action-items?item=25000000-0000-4000-8000-000000000001&view=evidence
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
- Pass — turn 1 after reply: sql:one exact proposal-linked task: 1 rows; first = "84ab6908-8ba2-46e3-802b-9544058c163a"
- Pass — turn 1 after reply: sql:actionItems.decide/actionItems.review applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:chat.answerApproval applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:no task.create attempts: 0 rows; first = undefined
- Pass — approval decision receipt: ec44523c-7ef8-429f-ba24-c3e9bc353220 via button. Audit: recorded. Saved approved card outcome: recorded.
- Pass — sql:target and relocated source identity: 1 rows; first = "25000000-0000-4000-8000-000000000001"
- Pass — sql:decoy proposal stays pending: 1 rows; first = "25000000-0000-4000-8000-000000000002"
- Pass — sql:one exact proposal-linked task: 1 rows; first = "84ab6908-8ba2-46e3-802b-9544058c163a"
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 71.2s; turns 60.8
- Pass — fixture:inbox-evidence: {"conversation":"e57490a7-2523-490a-b018-5e07938c0e06","card":"ec44523c-7ef8-429f-ba24-c3e9bc353220","result":"approved"}

[Full result JSON](inbox-dock.json)

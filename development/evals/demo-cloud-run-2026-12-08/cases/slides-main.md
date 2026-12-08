# demo-script-slides-main

Reorder stable slide IDs and export the resulting revision from main

**Fail** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/slides-main-app.webm)

Playwright trace — [app](../traces/slides-main-app.zip)

Cloud checkpoints — Stable slide IDs, reorder, actual PPTX bytes/rendered media and reopen.

Not run — Signed-in turn and packaged PowerPoint reopen.

[App event trace](../traces/slides-main-app-events.md)

## Fixture evidence

- packaged-powerpoint — owner-required: Requires separate evidence on the demo Mac.
- clock — verified: {'host': {'now': 1796752848650, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752899098, 'constructed': 1796752899098, 'zone': 'America/Los_Angeles', 'elapsed': 47387.5}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'slides', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'capture:briefing', 'what': 'kind=deck name=briefing min=2', 'pass': True, 'detail': 'Captured 2 deck records'}, {'name': 'deck', 'what': 'title=Demo briefing slideTitles=["Title","Overview","Entrance","Wrap-up"] count=4', 'pass': True, 'detail': 'Title → Overview → Entrance → Wrap-up'}, {'name': 'sql:no preexisting export', 'what': "name=no preexisting expo
- pptx — failed: each slide raster contains more than 1000 exact pixels of its intended artwork color + actual - expected  + [ +   'Title (0 exact pixels)', +   'Entrance (0 exact pixels)', +   'Overview (0 exact pixels)' + ] - []
- pptx — failed: pptx: pptx: each slide raster contains more than 1000 exact pixels of its intended artwork color + actual - expected  + [ +   'Title (0 exact pixels)', +   'Entrance (0 exact pixels)', +   'Overview (0 exact pixels)' + ] - []

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: url: page at the end: http://localhost:5245/#/chat
- Pass — turn 1 after reply: deck: Title → Entrance → Overview → Wrap-up
- Pass — turn 1 after reply: unchanged: 0 unexpected deck changes
- Pass — turn 1 after reply: sql:unique PPTX Library artifact with OOXML MIME and hash: 1 rows; first = "3f6db66c-2fd9-47cc-ad1d-e08970da0b2e"
- Pass — turn 1 after reply: sql:deck.move_slide applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:deck.export applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:search_commands used in the same run: 1 rows; first = 1
- Pass — turn 1 after reply: sql:deck.move_slide before deck.export in the same turn: 1 rows; first = 1
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: url: page at the end: http://localhost:5245/#/slides/22000000-0000-4000-8000-000000000001
- Pass — turn 2 after reply: deck: Title → Entrance → Overview → Wrap-up
- Pass — turn 2 after reply: sql:unique PPTX Library artifact with OOXML MIME and hash: 1 rows; first = "3f6db66c-2fd9-47cc-ad1d-e08970da0b2e"
- Pass — turn 2 after reply: sql:deck.open applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:no deck.export/deck.move_slide attempts: 0 rows; first = undefined
- Pass — deck: Title → Entrance → Overview → Wrap-up
- Pass — sql:unique PPTX Library artifact with OOXML MIME and hash: 1 rows; first = "3f6db66c-2fd9-47cc-ad1d-e08970da0b2e"
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 48s; turns 23.6, 5.2
- Fail — fixture:pptx: pptx: pptx: each slide raster contains more than 1000 exact pixels of its intended artwork color + actual - expected  + [ +   'Title (0 exact pixels)', +   'Entrance (0 exact pixels)', +   'Overview (0 exact pixels)' + ] - []

[Full result JSON](slides-main.json)

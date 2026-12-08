# demo-script-slides-dock

Reorder stable slide IDs and export the resulting revision from dock

**Fail** · partly runnable · harness/fixture check, not an AI pass.

Video — [app](../videos/slides-dock-app.webm)

Playwright trace — [app](../traces/slides-dock-app.zip)

Cloud checkpoints — Stable slide IDs, reorder, actual PPTX bytes/rendered media and reopen.

Not run — Signed-in turn and packaged PowerPoint reopen.

[App event trace](../traces/slides-dock-app-events.md)

## Fixture evidence

- packaged-powerpoint — owner-required: Requires separate evidence on the demo Mac.
- clock — verified: {'host': {'now': 1796752840004, 'zone': 'America/Los_Angeles'}, 'renderer': {'now': 1796752873442, 'constructed': 1796752873442, 'zone': 'America/Los_Angeles', 'elapsed': 30594.299999999814}, 'expected': {'now': '2026-12-08T18:00:00Z', 'timeZone': 'America/Los_Angeles'}}
- fixtureRequirements — verified: {'key': 'slides', 'result': 'fixture present, scenario baseline checked separately before the first prompt'}
- baseline — verified: [{'name': 'capture:briefing', 'what': 'kind=deck name=briefing min=2', 'pass': True, 'detail': 'Captured 2 deck records'}, {'name': 'deck', 'what': 'title=Demo briefing slideTitles=["Title","Overview","Entrance","Wrap-up"] count=4', 'pass': True, 'detail': 'Title → Overview → Entrance → Wrap-up'}, {'name': 'sql:no preexisting export', 'what': "name=no preexisting expo
- pptx — failed: each slide raster contains more than 1000 exact pixels of its intended artwork color + actual - expected  + [ +   'Title (0 exact pixels)', +   'Entrance (0 exact pixels)', +   'Overview (0 exact pixels)' + ] - []
- pptx — failed: pptx: pptx: each slide raster contains more than 1000 exact pixels of its intended artwork color + actual - expected  + [ +   'Title (0 exact pixels)', +   'Entrance (0 exact pixels)', +   'Overview (0 exact pixels)' + ] - []

## Check results

- Pass — turn 1 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 1 after reply: url: page at the end: http://localhost:5245/#/slides/22000000-0000-4000-8000-000000000001
- Pass — turn 1 after reply: deck: Title → Entrance → Overview → Wrap-up
- Pass — turn 1 after reply: unchanged: 0 unexpected deck changes
- Pass — turn 1 after reply: sql:unique PPTX Library artifact with OOXML MIME and hash: 1 rows; first = "d79f8477-bf7a-4baa-b157-925d60f03b6b"
- Pass — turn 1 after reply: sql:deck.move_slide applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:deck.export applied: 1 rows; first = 1
- Pass — turn 1 after reply: sql:search_commands used in the same run: 1 rows; first = 1
- Pass — turn 1 after reply: sql:deck.move_slide before deck.export in the same turn: 1 rows; first = 1
- Pass — turn 2 after reply: approvals: 0 approval prompt(s): none
- Pass — turn 2 after reply: url: page at the end: http://localhost:5245/#/slides/22000000-0000-4000-8000-000000000001
- Pass — turn 2 after reply: deck: Title → Entrance → Overview → Wrap-up
- Pass — turn 2 after reply: sql:unique PPTX Library artifact with OOXML MIME and hash: 1 rows; first = "d79f8477-bf7a-4baa-b157-925d60f03b6b"
- Pass — turn 2 after reply: sql:deck.open applied: 1 rows; first = 1
- Pass — turn 2 after reply: sql:no deck.export/deck.move_slide attempts: 0 rows; first = undefined
- Pass — deck: Title → Entrance → Overview → Wrap-up
- Pass — sql:unique PPTX Library artifact with OOXML MIME and hash: 1 rows; first = "d79f8477-bf7a-4baa-b157-925d60f03b6b"
- Pass — failed-tools: 0 failed (app 0, engine 0)
- Pass — time: 23.5s; turns 10.7, 4
- Fail — fixture:pptx: pptx: pptx: each slide raster contains more than 1000 exact pixels of its intended artwork color + actual - expected  + [ +   'Title (0 exact pixels)', +   'Entrance (0 exact pixels)', +   'Overview (0 exact pixels)' + ] - []

[Full result JSON](slides-dock.json)

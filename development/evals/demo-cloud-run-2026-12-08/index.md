# Do It For Me · Cloud demo recordings

Tested app revision `e480c10e6cf8fc4903a0c275b5eb2db0efee37b4`. All 30 were **partly runnable**.

Every result is a **harness/fixture check, not an AI pass**. “Pass” covers scripted evidence only. Mac and real-engine evidence was not graded.

[Full report and bugs found](../../demo-cloud-run-report-2026-12-08.md)

| Case | Fixture result | Watch | Results |
| --- | --- | --- | --- |
| calendar-main | Pass | [app](videos/calendar-main-app.webm) | [Markdown](cases/calendar-main.md) · [JSON](cases/calendar-main.json) |
| calendar-dock | Pass | [app](videos/calendar-dock-app.webm) | [Markdown](cases/calendar-dock.md) · [JSON](cases/calendar-dock.json) |
| docs-main | Fail | [app](videos/docs-main-app.webm) | [Markdown](cases/docs-main.md) · [JSON](cases/docs-main.json) |
| docs-dock | Fail | [app](videos/docs-dock-app.webm) | [Markdown](cases/docs-dock.md) · [JSON](cases/docs-dock.json) |
| docs-pending-decline | Pass | [app](videos/docs-pending-decline-app.webm) | [Markdown](cases/docs-pending-decline.md) · [JSON](cases/docs-pending-decline.json) |
| slides-main | Fail | [app](videos/slides-main-app.webm) | [Markdown](cases/slides-main.md) · [JSON](cases/slides-main.json) |
| slides-dock | Fail | [app](videos/slides-dock-app.webm) | [Markdown](cases/slides-dock.md) · [JSON](cases/slides-dock.json) |
| sheet-main | Fail | [app](videos/sheet-main-app.webm) | [Markdown](cases/sheet-main.md) · [JSON](cases/sheet-main.json) |
| sheet-dock | Fail | [app](videos/sheet-dock-app.webm) | [Markdown](cases/sheet-dock.md) · [JSON](cases/sheet-dock.json) |
| signing-main | Pass | [app](videos/signing-main-app.webm) | [Markdown](cases/signing-main.md) · [JSON](cases/signing-main.json) |
| signing-dock | Pass | [app](videos/signing-dock-app.webm) | [Markdown](cases/signing-dock.md) · [JSON](cases/signing-dock.json) |
| signing-cancel | Pass | [app](videos/signing-cancel-app.webm) | [Markdown](cases/signing-cancel.md) · [JSON](cases/signing-cancel.json) |
| inbox-main | Pass | [app](videos/inbox-main-app.webm) | [Markdown](cases/inbox-main.md) · [JSON](cases/inbox-main.json) |
| inbox-dock | Pass | [app](videos/inbox-dock-app.webm) | [Markdown](cases/inbox-dock.md) · [JSON](cases/inbox-dock.json) |
| inbox-decline | Pass | [app](videos/inbox-decline-app.webm) | [Markdown](cases/inbox-decline.md) · [JSON](cases/inbox-decline.json) |
| todo-main | Pass | [app](videos/todo-main-app.webm) | [Markdown](cases/todo-main.md) · [JSON](cases/todo-main.json) |
| todo-dock | Pass | [app](videos/todo-dock-app.webm) | [Markdown](cases/todo-dock.md) · [JSON](cases/todo-dock.json) |
| files-main | Pass | [app](videos/files-main-app.webm) | [Markdown](cases/files-main.md) · [JSON](cases/files-main.json) |
| files-dock | Pass | [app](videos/files-dock-app.webm) | [Markdown](cases/files-dock.md) · [JSON](cases/files-dock.json) |
| stickies-main | Fail | [app](videos/stickies-main-app.webm) | [Markdown](cases/stickies-main.md) · [JSON](cases/stickies-main.json) |
| stickies-dock | Fail | [app](videos/stickies-dock-app.webm) | [Markdown](cases/stickies-dock.md) · [JSON](cases/stickies-dock.json) |
| reminder-accept | Fail | [app](videos/reminder-accept-app.webm) | [Markdown](cases/reminder-accept.md) · [JSON](cases/reminder-accept.json) |
| reminder-decline | Fail | [app](videos/reminder-decline-app.webm) | [Markdown](cases/reminder-decline.md) · [JSON](cases/reminder-decline.json) |
| reminder-retry | Fail | [app](videos/reminder-retry-app.webm) | [Markdown](cases/reminder-retry.md) · [JSON](cases/reminder-retry.json) |
| memory-accept | Pass | [app](videos/memory-accept-app.webm) | [Markdown](cases/memory-accept.md) · [JSON](cases/memory-accept.json) |
| memory-reject | Pass | [app](videos/memory-reject-app.webm) | [Markdown](cases/memory-reject.md) · [JSON](cases/memory-reject.json) |
| plate-main | Pass (fixture only; Mac evidence not run) | [app](videos/plate-main-app.webm), [calendar-disabled](videos/plate-main-calendar-disabled.webm), [calendar-seed](videos/plate-main-calendar-seed.webm) | [Markdown](cases/plate-main.md) · [JSON](cases/plate-main.json) |
| plate-dock | Pass (fixture only; Mac evidence not run) | [app](videos/plate-dock-app.webm), [calendar-disabled](videos/plate-dock-calendar-disabled.webm), [calendar-seed](videos/plate-dock-calendar-seed.webm) | [Markdown](cases/plate-dock.md) · [JSON](cases/plate-dock.json) |
| chrome-share | Not runnable (seed pages passed) | [seed-pages](videos/chrome-share-seed-pages.webm) | [Markdown](cases/chrome-share.md) · [JSON](cases/chrome-share.json) |
| chrome-cancel | Not runnable (seed pages passed) | [seed-pages](videos/chrome-cancel-seed-pages.webm) | [Markdown](cases/chrome-cancel.md) · [JSON](cases/chrome-cancel.json) |

34 compressed WebM files, 20,333,128 bytes total.

Playwright traces are linked in each case report. Open a downloaded trace locally with `pnpm exec playwright-core show-trace <file.zip>`.
The trace copies redact disposable loopback tokens and sample repeated filmstrip frames. Action records, DOM snapshots, and the full videos are retained.

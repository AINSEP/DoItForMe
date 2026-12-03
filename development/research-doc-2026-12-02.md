# Save cited research

The Web Search skill now writes an editable Office Doc with a link beside each supported claim, a linked Sources list, and a Doc link in chat. It attributes conflicting evidence and labels unsupported claims. It reuses `web.search`, `web.fetch`, `doc.create`, `doc.read`, `doc.insert`, `doc.save`, and `doc.open`. This job adds zero commands, schema changes, or UI controls.

The `docs-save-cited-research` eval uses two pinned PEP 373 snapshots with different support projections. It checks a confirmed save, persisted content and citations, the active Doc route, and the reply link. [Archived PEP](https://raw.githubusercontent.com/python/peps/b257896a0bceab361d38171d7d674236d6ae2d26/pep-0373.txt), [Final PEP](https://raw.githubusercontent.com/python/peps/b39aefe6614b4e8a925d07c4b3ed47e147236dbe/peps/pep-0373.rst)

`npm ci`, `npm run build --workspace @difm/sortable-nav`, and `npm run gates` passed. Both fixture URLs fetched successfully. The scenario loader and its saved-content SQL accepted matching evidence and rejected pending drafts, missing sources, and mismatched links.

Playwright MCP exercised the existing editor on port 5253 with a disposable sample Doc. The citations and Sources list fit at both widths in both themes. [Light 1280](research-doc-2026-12-02/light-1280.png), [Light 1440](research-doc-2026-12-02/light-1440.png), [Dark 1280](research-doc-2026-12-02/dark-1280.png), [Dark 1440](research-doc-2026-12-02/dark-1440.png)

| Existing control or behavior | Result |
| --- | --- |
| New document, Name, Create | Pass. Created and opened the sample Doc. |
| Editor and Save document | Pass. A typed edit and all six hyperlinks persisted after reload. |
| Office Doc link | Pass. Opened the exact saved Doc. |
| Source link and Link toolbar | Pass for URL retention. Clicking a citation selects it in the editor. The Link toolbar showed its target. |
| Document files, Export DOCX | Pass. The downloaded Word file contained all six hyperlinks and both expected targets. |
| Document files, Export PDF | Pass. The downloaded PDF contained URI annotations for both sources. |
| Color scheme | Pass. Switched between light and dark at 1280 and 1440 pixels wide. |

Scale and drag checks were inapplicable to this skill-only change. The coordinator can run the real-engine eval once the Office save work is integrated. Git fetched successfully and the branch contains the fetched `origin/main` commit. Git denied writing `ORIG_HEAD` during the merge command.

The dev launcher exited on interruption. The sandbox denied `SIGTERM` to detached browser host PID `99367`, which still listened on port 5253 at the last check.

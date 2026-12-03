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

## Verification (Sonnet)

Branch `check/research-doc`, real engine turns on a throwaway data dir and port 5247 (never 5176). `npm ci`, sortable-nav build and `npm run gates` exit 0, before and after the fix below. Ad-hoc scenarios (heat pumps, open, summary at top, PDF export, plus a thin-sources TCP/UDP prompt) ran through the eval harness in the main Chat page and the docked panel. Their reports are `development/evals/2026-12-03-case-2.md` and `-case-3.md`. Port 5247 is free again.

| Prompt | Surface | Engine | Doc saved | Real source links (body / Sources list) | Failed tools (web.fetch = site refused) | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Heat pumps + doc | dock | Claude | yes | 29 body links to 5 URLs / 3 listed (2 cited URLs missing from Sources) | 1 | Library link opened the Doc. Summary landed at the bottom (see fix). PDF exported. |
| Heat pumps + doc | dock | Codex | yes | 15 / 4 | 4 | Summary at top via `doc.replace_section`. PDF exported. |
| Heat pumps + doc | main | Claude | yes | 8 / 4 | 6 | Marked furnace claims unverified. Run 2 (after fix): summary at top, but it stayed a pending suggestion and `doc.export` was refused until accepted. |
| Heat pumps + doc | main | Codex | yes | 18 / 7 | 3 | Run 2: summary at top, saved, PDF exported. |
| TCP vs UDP (web not needed) | dock | Claude | yes | 20 / 6 | 2 | Said which parts are unsourced. |
| TCP vs UDP | dock | Codex | yes | 14 / 3 | 1 | Did not say anything about thin sourcing. |
| TCP vs UDP | main | Claude | yes | 0 / 4 | 1 | No inline citations; the reply said the citation guide would not load. No `doc.open`. |
| TCP vs UDP | main | Codex | yes | 8 / 3 | 1 | Same, no thin-source note. |

Every Library or Doc link in a reply opened the right item, except where Claude never called `doc.open` (then the route link still opened the Doc). The four exported PDFs (3 pages each) contain the full text, Summary and Sources, with 58 to 107 live link annotations. Codex's `check_messages` 404s and a `describe_tool` failure were ignored. In main-surface runs, `open that doc` navigates away from Chat, so the harness had to return to Chat before the next turn. That is expected, not a bug.

### Eval `docs-save-cited-research`

- Claude: 0/3. The Doc is saved and the reply links it, but Claude cites as "Source A/B" text instead of links beside each claim, skips `doc.open`, and the SQL and URL checks fail. In these runs Claude never loaded the `research-with-citations` skill (no `plugin.load`), or called it with a guessed `file` path. Loading is flaky on Claude: 2 of 6 research runs lacked inline links.
- Codex: 0/3 on the judge only (6 to 7 out of 10, threshold 8). Every office, SQL, `doc.save`, URL and reply check passed. The judge screenshot shows only the top of the Doc, so it cannot see the Sources section or the "final Python 2 series" line. The rubric needs a scrolled or full-page shot, or a looser wording.

### Fix

`d4029b0`: "add a summary at the top" put the summary at the bottom on Claude, and Claude then told the user it sat under the title. A title heading's section spans the whole document, so `doc.insert` with `afterSection: 1` appended. `afterSection: 0` now inserts at the very top, and the tool description says so. After the fix Claude placed the summary at the top in both surfaces.

### UI look

Saved Codex research Doc in the editor, light and dark, 1440 wide: [light top](research-doc-2026-12-02/check/light-top.png), [light sources](research-doc-2026-12-02/check/light-sources.png), [dark top](research-doc-2026-12-02/check/dark-top.png), [dark sources](research-doc-2026-12-02/check/dark-sources.png). Headings, blue citation links and the linked Sources list with observed dates are legible in both themes. No layout problems.

### Left for the coordinator

1. Claude does not reliably load the research skill. Consider a hint on `doc.create`/`doc.insert` (link claims inline, list Sources, call `doc.open`) or a stricter automatic plugin pointer.
2. A Doc that is open in the editor receives agent edits as pending suggestions, which block `doc.export` until accepted. Claude explained this honestly. Consider auto-applying, or exporting the saved revision.
3. Citations in Claude's dock run include two URLs absent from the Sources list. Codex also leaves its added summary uncited.
4. Codex does not mention thin or absent web support for general-knowledge research.
5. The eval judge screenshot needs to show the Sources section.

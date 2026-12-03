# Rest integration · December 3, 2026

Worktree branch `integrate/rest-1203` started at `f00dc69`, the supplied overnight integration base. Browser evidence uses Playwright MCP with bundled Chromium on `http://localhost:5276` and fake data in the disposable workspace profile. [Screenshots](rest-merge-2026-12-03/)

The linked worktree metadata denied `ORIG_HEAD.lock` and `HEAD.lock`. The integration uses writable temporary Git metadata and updates the shared integration branch directly. The attached index still reflects its starting tree. No fetch, push, automated test suite, or engine eval was run.

## 1. Approval and Office sessions

Merged `6729bfb` in `0e1b57f`. Resolved `CommandPrompts.tsx` by keeping the Schedules-specific icon-close dialog and using the incoming command-only label for proposals without a custom preview. The install, sortable-nav build, and gates exited 0. Parity reported 514 routes and actions with zero errors.

The renderer IPC checks `assertSender` before the typed envelope dispatches with `userCall()`. Chat and MCP construct `ai-run` callers. The renderer envelope rejects an origin field. In a synthetic registry check, an origin field inside command input did not change the caller, both destructive and external AI actions required review, an unrelated write preserved the pending approval, and a newer write to its target invalidated it. Plugin page commands still authorize the mounted contribution and use their separate effect prepare and decision path.

| Approval check | Result | Observation |
| --- | --- | --- |
| Library Save a copy | Pass | Downloaded the exact 33 fixture bytes and showed “Copy saved.” Zero approval cards. |
| Agent Plugins switch | Pass | Action Items switched on and off. Both changed the checked state with zero cards. |
| Docs Save and Export DOCX | Pass | Saved a fake paragraph and downloaded a DOCX containing the saved paragraph. Zero cards. |
| Sidebar keyboard drag | Pass | Reversing a drag preserved the original order. Dropping Schedules after Memory changed the order. Zero cards. |
| To-do Move to Trash | Pass | The ordinary confirmation worked and the fake task disappeared. Zero command approval cards. A detail refresh briefly requested the already-deleted item and returned HTTP 400. |
| Renderer and AI caller, pending and stale reviews | Pass | Checked source and exercised the policy in a synthetic registry. |
| Plugin page effect approval | Pass | Source still routes the effect through its own mounted-contribution approval and reauthorization. |
| Same-turn Office open, read, edit and export | Pass with simulated renderer | Open waited before activating the editor. Default-target read and insert worked in the same scope. Registry export saved that exact draft and refused to overwrite unrelated unsaved text. |

Owner prompts: “Open ‘Integration export document’ and read the first paragraph in the same turn.” Then “Append ‘Reviewed in chat’, export it to Word, and link the new file.” For approvals, ask chat to enable the Action Items plugin while you make an unrelated sidebar change, then approve the original proposal. [Scenarios](../evals/scenarios/approval-bugs.json)

## 2. Activity and undo

Merged `21ed59f` in `ba61bad`. The MCP caller conflict combined transport-owned `ai-run` with interactive-chat history authorization. Typecheck caught a missing `registerAction` import used by Schedules. Restored it in the merge and reran gates successfully. The install and sortable-nav build also exited 0. Parity reported 514 routes and actions with zero errors.

The Activity owner IPC was compatible with the browser host that remained on port 5276. Chromium used the integrated renderer through a temporary Vite entry to avoid a cached older module. The Activity and undo registry checks used the integrated code and a separate in-memory fixture.

| Activity check | Result | Observation |
| --- | --- | --- |
| Attempts, Older and Newer | Pass | 50 rows per page from 500 fake attempts. The first cursor changed across pages and returned on Newer. |
| Tool gaps | Pass | Displayed only browser rows from the fixture. |
| Tool, Principal, Source, Risk, Approval and Outcome | Pass | Typed both values and selected all four dropdowns. Apply returned only matching command attempts. |
| Clear filters and Refresh | Pass | Restored mixed sources and 50 rows on the first page. |
| Toolbar tooltips | Pass | Apply, Clear, Refresh, Newer and Older had icon buttons with matching English and Spanish accessible labels and tooltips. |
| Chat Activity time filters | Pass in registry | 500 attempts paged without duplicates, with 240 changes today and 120 in the last hour. The chat projection omitted identifiers and digests. |
| Undo preview | Pass in registry | Previewed the latest mutating turn in reverse order without changing it, marked a missing inverse and a permission skip, and surfaced a stale-target refusal after undo. |

Owner prompts: “What did you change today? What changed in the last hour?” In the same chat, rename a fake To-do, ask “What would Undo affect?”, then say “Undo that.” [Scenarios](../evals/scenarios/activity.json)

The visual pass found a global block-style code element splitting audit rows. `19b9e7e` made it inline and cut rows to 35 px. `aa5b13d` adjusted column widths so all headings and the “Chat command” source fit at 1280 px. Gates passed for the row fix, and the renderer build passed for the width adjustment. Reviewed all four Activity screenshots.

## 3. Page Check

Used the requested `fd064be`. The moving branch tip was one commit ahead, so the later commit was outside the merge.

Resolved conflicts across task and view IPC, view resolution and renderer, the parity manifest, and eval assertions. Kept the existing task query, pagination, AI redaction, tracker controls, Office save/export handlers, and Calendar eval checks. Added open status, the next-seven-days window, due sort, and revision-scoped `view.inspect`. Existing table bindings can still omit a selection path or use a numeric path. New bindings can select `rows` and request priority as before. Preserved the first-call page context on the canvas and the existing table container class.

Initial gates found an incorrect parity classification and then caught a composition-root size limit and two type mismatches. Registered inspection through the shared view dispatch and moved its registration into the Page Check feature. Kept the task navigation status schema compatible and accepted the store’s nullable conversation ID.

| Page Check | Result | Observation |
| --- | --- | --- |
| Registry inspection, overdue and this week | Pass | Created 40 fake tasks through IPC. Inspection returned 10 open tasks in each table, due dates in ascending order, and excluded completed and undated tasks. |
| Broken binding and stale revision | Pass | Inspection named the week table’s rows slot and reported the missing response path. The earlier revision was rejected. |
| Empty week | Pass | Zero rows and zero binding errors. |
| Existing save and query behavior | Pass | Registry exercised a legacy table binding with no selection. Exact-date filtering, title query and sort, and limit plus offset still worked. |

Owner prompts: “Build and pin a page with overdue and this-week open to-dos, sorted by due date. Inspect the revision before telling me it’s ready.” Then introduce a bad binding and ask “Find the broken slot, repair it, and inspect again.” Ask the same for an empty week. [Scenarios](../evals/scenarios/stress.json)

Merged in `31a3640`. Final gates exited 0, with 515 parity entries and zero errors. No workspace package or lockfile changed for this merge.

| Playwright control or state | Result | Observation |
| --- | --- | --- |
| Refresh data in EN and ES | Pass | Clicked both translated toolbar labels. Both tables reloaded. |
| Due-date header | Pass | Clicked twice and saw the overdue table reverse its date order. |
| Live broken and empty states | Pass | The broken rows slot displayed its missing-path error. The empty week displayed “No tasks match this view.” |
| Visual pass | Pass | Reviewed light and dark images at 1280 and 1440 px, plus the broken and empty states. The two tables fit the workspace with one-line task rows. |

The earlier host kept port 5276. Chromium loaded the integrated renderer there using a temporary entry to refresh cached modules. The browser controls reached the integrated IPC handlers and disposable SQLite profile through a temporary local fixture relay. This exercised the renderer and backend behavior while leaving the usual HTTP transport restart unverified. Removed the temporary renderer entry and stopped the relay.


## 4. Folders and Viewer

Merged `2221222` in `3c5db30`. Resolved 15 conflicts across workspace dependencies, the app context and navigation, typed commands, the web bridge, and parity. Kept Calendar context, task and Office commands, web upload and streaming download, and legacy aliases. The workspace uses exact MIT-licensed TanStack Virtual 3.13.12 dependencies alongside the existing dependency versions. The lockfile install succeeded with a disposable npm cache after the default cache denied writes. The sortable-nav build and full gates exited 0 with 555 parity entries and zero errors.

| Folders control or state | Result | Observation |
| --- | --- | --- |
| Root, create, rename and trash | Pass | Created three folders, canceled and confirmed a trash operation, and saw two remaining folders in 40 px rows with no loose Library items. |
| Add by reference, picker tabs and Remove | Pass | Selected Library files and switched to Media. Removing an item left its original available in the Library picker. |
| Folder and item labels, label filter and search | Pass | Added and removed a folder label, confirmed a retained label in SQLite, labeled a file, and found it by label and cross-folder search. |
| Upload | Pass | Selected a fixture through the file chooser. Its name appeared in the folder with zero approval cards. |
| Sort and drag to folder | Pass | Clicked Name, Kind, Labels and Updated. Dragged a file to Projects and confirmed its destination through IPC. |
| Keyboard and virtualization | Pass | A 520-file folder mounted 20 visible or overscan rows at 40 px each. End reached file 520, Home returned to file 001, and search found the last entry. |
| Viewer, File details and Download | Pass | Two consecutive file opens reused the same Viewer tab and DOM node. The workspace had two tabs and zero dialogs. File details opened and Download worked with zero approval cards. |
| English and Spanish toolbar | Pass for checked controls | Checked icon tooltips for Add, Upload, New folder, global search, Close panel, Back and File details. Clicked Add, Close and Back in Spanish. |
| Light and dark layout | Pass | Reviewed root, items and Viewer at 1280 and 1440 px, plus the Spanish picker. A wider filename column and wrapping picker heading were needed. |

`30fba06` gave filenames more space in narrow layouts, and its renderer build passed. `4543e10` let the Spanish picker heading wrap. The updated 1440 px items and picker screenshots were checked in Chromium. These checks used the integrated app through the same isolated fixture relay described in section 3. The Viewer check used text files.

For the real-engine check, ask “Create a folder called Vendor handoff. Add Alpha and Beta from Library, give Alpha the label shared-review, and list the folder.” Then ask “Find shared-review across folders, open Alpha, switch the same Viewer to Beta, and remove Alpha from the folder while keeping its Library original.”

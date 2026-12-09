# Demo-test failure analysis, 2026-12-09

Read-only analysis. I ran no evals, app, browser, pnpm or tests. I read logs, traces, screenshots and copies of the SQLite DBs (copied to the session scratchpad, never edited).

Inputs:
- Codex run: `/Users/la/Programming/DoItForMe-smoke/node_modules/.hard-rerun-core.upEVX6/difm-evals/run-2026-12-09T18-14-43-CjIOJZ` (0/8, runner.log beside it).
- Opus run: `/Users/la/.claude/harness-tmp/difm-opus8.yEX8/difm-evals/run-2026-12-09T18-30-58-9EKdCc` (1/8, log `/Users/la/.claude/harness-tmp/opus8.log`).
- 12-08 baselines: `development/evals/2026-12-08-demo-core.md` (Codex, 25 of 30 failed) and `2026-12-08-demo-case.md` (Claude, 19 of 22 failed).

Short answers to the five open questions:
- (a) Yes, the Claude engine got and used Jini's meta tools. It skipped `search_tools` because DIFM's own guidance told it to. The check is what is wrong.
- (b) Slides: neither the AI nor the checker. The app's deck lookup throws on Node 24.2.0. The "html field" in the diff is just the unchanged deck compared against the expected reorder.
- (c) Opus wrote the title as an extra H1 in the body. The checker wants exactly 4 blocks.
- (d) Both engines end on a Docs page that shows a "files.get" error instead of the editor. Codex also hit the slug checker bug. The AI itself behaved correctly.
- (e) The premise is wrong. The Codex Expenses formula WAS persisted. The failures were the slug checker bug and a read_range count check that wants exactly two reads.

## 1. Summary table

Codex ran before the checker fix `acd6a0bc` (branch codex/jini-smoke, not on main). Opus ran with it.

| case | Codex | Opus | root (one line) | layer | fixed by 0.7.12? | fix needed if not |
|---|---|---|---|---|---|---|
| calendar-main | FAIL (checker aborted at turn 2) | FAIL (2 process checks; all outcomes ok) | Checker demands `search_tools` and `calendar.open`; AI used `describe_tool` (as app guidance says) and `navigation.open` | eval-harness (plus guidance/checker conflict) | no | Make checks outcome-based; accept `navigation.open`; drop the `search_tools` requirement or change the guidance |
| calendar-dock | same | same | same | eval-harness | no | same |
| docs-main | FAIL (slug checker) | FAIL (5 !== 4) | Codex: checker compared URL slug to UUID. Opus: AI repeated the title as `# Demo handoff` in `doc.create` markdown, checker wants 4 blocks | Codex: eval-harness. Opus: app (tool description) plus strict checker | no | Merge acd6a0bc. Tell the AI in the `doc.create` description that the title is shown above the body. Decide if a title H1 is acceptable |
| docs-dock | same | same | same | same | no | same |
| docs-pending-decline | FAIL (slug checker, then viewer error) | FAIL (editor never showed pending text) | Docs route opens a Files "Viewer" tab that fails with `files.get` (app). AI behaved correctly | app (cause not fully proven) | no | Log the real thrown message; fix slug resolution in the Docs viewer path (see 2.4) |
| slides-main | FAIL | FAIL | `deck.open` and `deck.get` throw: numbered `?1` placeholder rejected by native SQLite on Node 24.2.0 | app | no | Use anonymous `?` placeholders; test on the minimum Node |
| slides-dock | FAIL | FAIL | same | app | no | same |
| sheet-dock | FAIL (slug checker + read_range count) | PASS | Formula persisted. Checker wants exactly two `sheet.read_range` calls; Codex made four | eval-harness | no | Accept at least one read; merge acd6a0bc |

## 2. Root causes, with 5 Whys

### 2.1 Calendar: checker requires a process, not an outcome (Opus), plus the slug bug (Codex)

Open question (a). First, what the engines did.

Codex (0/8): runner.log lines 19 and 25 show `ERROR ... 'demo-bike-fitting' - 'ca5ed879-...'`. The harness aborted the case after turn 2. Turns 3 and 4 never ran, so Codex calendar behaviour past turn 2 is unknown.

Opus: every user-visible check passed in all four turns (event row, times, URL `#/calendar?date=2026-12-09&event=demo-bike-fitting`, rendered entry, location, same ID in Trash). Only two checks failed (opus8.log lines 22 and 27):
- `search_tools used in the same run: 0 rows`
- `calendar.open applied: 1 rows; first = -1`

5 Whys, Opus:
1. Why did it fail? Two process checks failed while all outcomes passed (opus8.log lines 12-47).
2. Why no `search_tools`? The AI called `ToolSearch` (Claude Code's own loader) to load `mcp__jini__execute_delegated_tool` and `mcp__jini__describe_tool` (trace calendar-main-claude-1, call 1). It then called `describe_tool {id: calendar.create}` and `execute_delegated_tool` (calls 2-3). It never searched.
3. Why did it skip search? DIFM's own prompt says "If search does not list it, describe calendar.create directly" (`apps/desktop/src/main/desktop-agent-turn-policy.ts:88`). The AI followed the guidance.
4. Why no `calendar.open`? In turn 1 the AI also called `navigation.open {page: calendar, item: <uuid>}` (call 5). The reply to turn 2 says "already open... I didn't reopen it". So turn 2 made no command call, and `calendar.open` was never recorded. The scenario requires exactly one applied `calendar.open` (`evals/scenarios/demo-script-01-calendar.json:47`).
5. Why do the checks demand this? The scenario encodes the 0.7.10-era "AI must use search, then the domain open command" as a pass condition (`demo-script-01-calendar.json:37`, `:47`, `:123`, `:133`). The AI's choice was valid under the 0.7.11 surface and gave the same user outcome.

Meta tools (a), direct answer: the Claude engine did get Jini's meta tools and used them. Evidence: `mcp__jini__describe_tool`, `mcp__jini__execute_delegated_tool` and `mcp__jini__execute_readonly_delegated_tool` appear in every Opus trace, each followed by a `difm_command_dispatch` record. `search_tools` is on the approved list (`desktop-agent-turn-policy.ts:213`), so it was available. I did not read `chat-mcp-transport.ts` in depth. I did not need to, because the traces show the wiring working. Claude Code lists the Jini tools as deferred tools and loads them by name through its own ToolSearch.

5 Whys, Codex: the checker compared the URL query id (now a readable slug) with the UUID. See 2.6.

Root: the scenario checks a specific command path and call count, not the user outcome, and one check contradicts the app's own guidance. Layer: eval-harness.
0.7.12: no. Queue item 8 (guidance text) and item 13 (search ranking) do not change whether the AI calls `search_tools`.

### 2.2 Slides: deck lookup throws (both engines, both surfaces)

Open question (b).
1. Why did the slide order not change? No `deck.move_slide` or `deck.export` was ever called. The checker's diff (expected reordered deck vs unchanged deck) is why it prints the `html` field: the first slide is still "Overview", not "Entrance".
2. Why no move? `deck.open` and `deck.get` failed, with UUID and with slug `demo-briefing`. Codex trace calls 12, 14, 17, 19. Opus trace calls 4, 6, 8, 10. Opus told the user "I couldn't make any changes" and gave error IDs. The AI behaved honestly.
3. Why did they fail? Both go through `store.get`, which runs `select.get(id)` on a statement that uses `?1` four times (`features/documents/src/adapters/slides/store.ts:13-14`, call at `:28`).
4. Why does `?1` fail? I reproduced it with a tiny in-memory query on this Mac's Node v24.2.0 (the Node the eval host uses): `where id=?1 or slug=?1` with one argument gives `column index out of range`. The same query with `?` and two arguments runs. The seeded DB has `slug` set (`demo-briefing`), so the slug-aware branch is the one used.
5. Why was it not caught? The `list` query has no id parameter, so listing works. The slug lookup was added in `af94b00c` (12-08 17:57). Neither deterministic tests nor CI caught it. CI's Node version is not set in `.github/workflows/ci.yml`, so I cannot say whether CI runs a Node where `?1` works. Needs: check the CI Node version. The desktop app runs on Electron's bundled Node (Tovu notes say Electron 43 has Node 24.22), which may behave differently. This is unproven.

Root: slug-aware lookup uses a placeholder style the native driver on Node 24.2.0 rejects, and no storage-level test runs on the minimum Node. Layer: app (Slides persistence).
0.7.12: no. Queue item 14 (shared `node:sqlite` adapter) is a different thing. It might bring a conformance test for bindings, but it would not fix DIFM's own SQL.
Fix: replace `?1` with `?` and pass the id four times. Add a test through the real adapter. Check whether Electron's Node is affected.
Note: the same failure also showed in `roots.md` (R2) in the Codex folder. I verified it independently.

### 2.3 Docs: Opus added a title heading (5 blocks, not 4)

Open question (c).
1. Why `5 !== 4`? `documentSections` asserts exactly four children (`evals/lib/demo/artifacts.mjs:48`). The saved doc had five.
2. Why five? Opus sent `doc.create` with markdown starting `# Demo handoff` and then `## Plan` and `## Next steps` (trace docs-main-claude-1, call 3).
3. Why did it repeat the title? `doc.create` takes both `title` and `markdown`. Its description never says the title is already shown above the body.
4. Codex did not do this. Its markdown was just the two `##` sections (trace docs-main-codex-1, call 6). So the behaviour depends on the engine.
5. Why did the checker not allow it? It was written for one exact shape. A title H1 is a reasonable thing for a user to get, but the scenario says "two sections".

Root: ambiguous `doc.create` tool wording plus a strict shape check. Layer: app (tool description), with an eval-harness strictness issue.
0.7.12: no.
Fix: add one line to the `doc.create` description. Add a docs-guidance example. Decide whether the checker should ignore a leading H1 equal to the title.

### 2.4 docs-pending-decline: Docs page shows a Files viewer error

Open question (d).
Codex: all turn checks passed except the URL check, which still compared to the UUID (old checker). The final fixture check failed with the same slug-vs-UUID mismatch (`'demo-handoff'` vs `'21000000-...'`). Both are the slug bug (2.6). The "changed the draft" idea is not supported: DB checks `unchanged accepted bytes`, `no export artifacts` and `Demo handoff saved revision` all passed.
Opus: every turn check passed. The final fixture waited 8 s for the text `PENDING-ONLY-ZEBRA` in the `.tiptap` editor and timed out (`evals/lib/demo-fixture.mjs:312`).

5 Whys:
1. Why no editor text? The end-state screenshots for both engines show the Docs rail item selected but the page body is "Folders / Viewer" with `DIFM could not complete files.get ... (error ERR-915A-...)` (Opus) and `ERR-7058-...` (Codex). No editor rendered.
2. Why that page? The route is `#/office-docs?id=demo-handoff` (the app turned the seeded UUID route into the slug). The Docs page here goes through the Files viewer (`apps/desktop/src/renderer/shell/workspace-viewers.tsx`).
3. Why did `files.get` fail? `files.get` calls `catalog.find(key)`, which splits the key on `:` and looks up `officeItem(id)` (`features/library-media/src/adapters/files/catalog.ts:121-126`). `officeItem` is `office.get`, an id lookup (`features/views-design/src/adapters/views/embedded.ts:204`), while a separate `office.find` exists. The likely story: a slug reaches an id-only lookup and throws "This item is unavailable". This is a hypothesis.
4. Why unproven? The host only keeps an incident ID, not the thrown message (`data/diagnostics-errors.json`, `host.log`).
5. Why does sheets work then? Opus sheet-dock passed with `#/office-sheets?id=demo-budget`, so the sheet route resolves the slug. The docs path differs somehow. Unknown, needs the real error message and a look at how the Docs route builds the Files key.

The AI's behaviour here was right: it refused to export until the suggestion is reviewed and left the draft alone. The app now blocks export while a suggestion is pending. On 12-08 both engines exported and failed `no export artifacts`; that no longer happens (today's checks pass).

Root: Docs route with a slug does not render the editor (suspected id-only lookup in the Files catalog), and diagnostics hide the real message. Layer: app.
0.7.12: no.
Fix: reproduce with the thrown message, fix the lookup, and keep the real error text in diagnostics.

### 2.5 sheet-dock: formula persisted; checker too strict

Open question (e). The DB checks all passed in Codex: `Expenses B6 formula and cached value` = `{"row":5,"column":1,"value":105,"formula":"=SUM(B2:B5)"}`. The first tab's sentinel 999 and the four inputs stayed unchanged. The Codex answer says `Expenses!B6 = 105`.

The three real failures:
1. URL check: `#/office-sheets?id=demo-budget` vs the UUID. Old checker (see 2.6).
2. `sheet.read_range applied: -1`. The check needs exactly two applied reads. Codex made four reads (command_operations rows at 838061, 840564, 847387, 847418 ms, plus one `set_range`). Opus made two. The query is `sum(...)=2 ELSE -1` (`demo-script-02-office.json:324`).
3. `fixture:xlsx` slug vs UUID (`'demo-budget'` vs `'23000000-...'`).

5 Whys for the read count:
1. Why -1? Four applied reads, not two.
2. Why four? The AI checked B6 and B2:B5 before the write, then both again after (trace calls 7-8 and 14-16).
3. Why is that failing? The check encodes exactly the call count the author expected.
4. Why? The checker was written as "read then write then read" with fixed counts, and the order checks already cover the real requirement.
5. Re-reading is correct, careful behaviour.

Root: over-strict call-count check plus the slug checker bug. Layer: eval-harness.
0.7.12: no.
Fix: change `=2` to `>=1`, keep the before/after order checks.

### 2.6 Slug checker bug (Codex calendar, docs, pending, sheet)

1. Why did Codex calendar and docs abort? `Expected values to be strictly equal: 'demo-bike-fitting' vs 'ca5ed879-...'` (runner.log 19, 25, 31, 37).
2. Why? The fixture compared the URL id to the SQLite UUID (`evals/lib/demo/local-calendar.mjs:13-17`, `demo-fixture.mjs`).
3. Why did the URL id differ? The app now emits readable slugs (`apps/desktop/src/main/route-addresses.ts`, merged 12-08 23:11).
4. Why was the checker stale? The slug work updated the deterministic suites but not the demo harness.
5. Fixed by `acd6a0bc` (adds `routeHashWithRecordIds`). It is NOT on main. It sits only on codex/jini-smoke. Opus ran with it and every slug check passed.

Root: demo checks kept a pre-slug identity rule. Layer: eval-harness. Fixed for the demo harness once `acd6a0bc` is merged. 0.7.12: not relevant.

### 2.7 Side findings
- Every case host.log shows `vault.read-plugin-credentials` incidents (3 to 6 per case). They did not fail any case. Cause unknown, needs the real message. Possibly the eval's "no keychain" rule.
- The eval clock is fixed at 2026-12-08, so the AI says "tomorrow is Dec 9". Fine by design.

## 3. 12-08 baseline failures, by cause class

Timing matters. The 12-08 runs started 23:43Z and 00:27Z, which is 15:43 and 16:27 PST. Local commit times on main: demo-fixes follow-up `87602c63` 17:12, meta-tool surface merge `74662297` 17:53 (includes the AINSEP proxy fix `4a9c955c`), slugs `14f82067` 23:11, 0.7.11 cutover `a533cb1a` 12-09 09:56. So all 44 failures predate the later merges. Today I only re-ran 8 cases, so for the rest "fixed" means "addressed by a commit", not "verified".

Counts per class (Codex of 25, Claude of 19):

| # | class | cases | Codex | Claude | status |
|---|---|---|---|---|---|
| A | Fixture setup broke ("invalid input" in page.evaluate; docs baseline `capture:doc-decoys` 0 rows) | calendar x2, plate x2, docs-main/dock | 6 | 0 | Calendar and docs setup works today (both engines got past baseline). Plate not re-run: unknown, needs a rerun. Mark: already fixed on main for calendar/docs; plate unknown |
| B | Eval network proxy (`ERR_PROXY_CONNECTION_FAILED`) | chrome-share, chrome-cancel | 2 | 0 | `4a9c955c` merged 17:53 (before the cutoff). Not re-run, unverified |
| C | Old command surface: check requires `search_commands`, or an old command name, or `navigation.open (invalid)` | slides-dock (Codex), slides-main/dock (Claude), todo-main, memory-accept, slides-main (Claude had `navigation.open (invalid)`) | 1 | 5 (3 with invalid nav) | Search renamed to `search_tools`; nav shorthand accepted in `4eededa6` (17:12). Mark: already fixed on main (cutover `a533cb1a`). Note the new scenario check for `search_tools` is itself too strict (2.1) |
| D | Process checks that need a specific command and exact count (`task.open`, `files.open`, `files.search/locate`, `stickies.pin`, `memory.search`, `deck.open`, `pdf.open` ... applied = -1) | todo x2, files x2, stickies x2, memory-accept (Codex 7); same 7 (Claude) | 7 | 7 | Still needs a DIFM fix. Today's calendar `calendar.open -1` is the same pattern, so this class is not gone |
| E | Signing: `pdf.open` failed twice (app and engine), page ended in the Files viewer | signing-main/dock | 2 | 2 | Unknown, needs a rerun. Possibly related to the Files viewer issue in 2.4 (same page style). No evidence either way |
| F | Inbox: "No matching approval card was answered", no proposal-linked task | inbox-main/dock/decline | 3 | 3 | Unknown, needs a rerun and a trace read. I did not analyze these traces |
| G | Reminder: exact schedule only after approval, or approval card unexpected | reminder-retry (Codex), reminder-decline/retry (Claude) | 1 | 2 | Unknown, needs a rerun |
| H | Docs export with a pending suggestion: AI exported when told not to | docs-pending-decline | 1 | 1 | Export part fixed (today no export, checks ok). The page now fails in a different way (2.4), so still needs a DIFM fix |
| I | Slides lookup/guidance | slides-main/dock | 2 | 2 | Old cause (search_commands/deck.open) replaced by the `?1` bug (introduced 17:57, after the runs). Still needs a DIFM fix |
| J | Workbook "Export workbook" button wait, plus read_range count | sheet-dock (Codex), sheet-main and sheet-dock (Claude) | 1 | 2 | Button wait fixed (`4eededa6`, and Opus sheet-dock fixture:xlsx passed today). Read-count check still too strict (2.5) |

Note: in the table, C counts cases whose primary note was an old-surface check. Cases appear in one class only (I used the first-listed failing check). Totals: Codex A6 + B2 + C1 + D7 + E2 + F3 + G1 + H1 + I2 + J1 = 26 minus the slides-dock case that appears in both C and I. So Codex = 25. Claude C5 overlaps with D/I; the Claude 19 are: C/I slides x2, J x2, H x1, D x7 (incl. todo-main, memory-accept), E x2, F x3, G x2 = 19. I counted overlaps once.

Answer by label:
- Already fixed on main: A (calendar, docs), B (unverified), C, parts of H and J.
- Fixed by 0.7.12: none.
- Still needs a DIFM fix: D, H (page error), I (`?1`), J (count check), and the checker merge (`acd6a0bc`).
- Unknown, needs a rerun: A (plate), E, F, G.
- Needs a NEW Jini request: none found. One possible one is under "Jini notes" below.

## 4. What Jini 0.7.12 contains

State on 12-09: the queue exists only as a file and in `Tovu/docs/bug-inbox.md`. The handoff says it is sent to Codex "once the app switches settle and the budget is at least 52%". In `/Users/la/Programming/Jini`, branch `codex/jini-0712` is checked out but has no commits past `5cd757ef8` (a todo.md change). So nothing is built yet.

Queue (14 items, from `jini-0712-queue.md` and the morning note):

| # | what it does | source | status |
|---|---|---|---|
| 1 | `search_tools` must not list quarantined/unavailable commands; add search-absence test | open-marketing-05 | queued, not built |
| 2 | Add `createNodeMcpHttpHandler(handler)` for `node:http` apps | sanaa-studio-53 | queued, not built |
| 3 | Fix README mention of non-exported `exampleFromJsonSchema` | open-marketing-05 | queued, not built |
| 4 | publish.yml should gate on a green release-candidate run, not re-run the full suites | tovu-86 | queued, not built |
| 5 | `GET /api/tools/:id` shows closed empty schema; money examples; stdioFor public | tovu-86 | queued, not built |
| 6 | Stock `serve` adds extra tools beyond the 4 meta tools; no public mount keeps paging | jenzi-a4 (pending proof) | pending |
| 7 | `{ value: input }` guard in command-surface.ts:46-47 is a no-op; null/string input throws | Opus review of Tovu switch | queued, not built |
| 8 | Add "never invent a tool / search wider before saying you can't" to COMMAND_SURFACE_GUIDANCE | same | queued, not built |
| 9 | Put `inputExamples` for Jini-owned tools on the Jini descriptors | same | queued, not built |
| 10 | Quarantined commands in search (like item 1); allOf examples from parent props only; validation runs before the host input normalizer | Codex on Tovu switch | queued, not built |
| 11 | Four-tool mount cannot page a large delegated result | jenzi-a4 | queued, not built |
| 12 | Redaction only works on strings; make it JSON-safe | jenzi-a4 | queued, not built |
| 13 | SQLite FTS5 as the default command search (owner 12-09); weighted keyword/usage-notes fields, phrase boost, ranking-test helper. Target 27/29 top-1 and 29/29 top-3 | owner via tovu-8f | queued, owner-decided, comes first |
| 14 | Shared `node:sqlite` adapter in `@jini-ai/db/sqlite`, conformance suite, Kysely path | owner via tovu-8f | queued, owner-decided, comes first |

Item 15 in the same file (cookie consent for Tovu) does not concern DIFM.

Relevance to DIFM failures: none of the 14 items touch the causes in sections 2 and 3.
- Item 10(d) (validation before host normalizer) could reintroduce `navigation.open (invalid)`-type errors for DIFM's legacy aliases (`apps/desktop/src/main/commands/aliases.ts`). I saw no such failure today, so I mark it "watch only".
- Item 13 would let DIFM drop its 46-line `search-store.ts`. That is cleanup, not a test fix.

Possible new Jini request (low confidence): none. The `files.get` failure shows the host hides the real error message behind an incident ID. That is a DIFM diagnostics issue, not Jini's.

## 5. Bottom line

- Today's 8 cases: 0 of 8 are fixed by 0.7.12. Codex 0/8, Opus 1/8. Of the 7 Opus failures: 4 are checker problems (calendar x2, sheet-dock Codex-only, docs shape), 3 or so are app bugs (slides x2, pending-decline).
- Yesterday's 44 failures: 0 expected to be fixed by 0.7.12. Roughly 12 to 14 are already addressed by earlier merges (class A calendar/docs, B, C, and parts of H and J), but only a few are verified today. About 14 to 20 still need a DIFM checker rewrite (class D, plus today's calendar/sheet). 4 need the slides fix. 12 or so are unknown until rerun (E, F, G, A-plate).
- The real AI behaviour was acceptable in nearly every case I could read. Opus calendar passed all outcome checks. Codex sheet passed all data checks. Only slides and the pending-doc page are real app failures.

Top 3 DIFM-side fixes by impact:
1. Merge `acd6a0bc` to main, then rewrite process checks as outcome checks: accept `navigation.open` as well as domain open commands, drop the exact-count `-1` queries (use "at least one"), and drop the `search_tools` requirement or stop the app guidance from saying "describe directly". This covers 6 Codex cases today, 3 more checker failures, and the whole class D (about 14 of the 44).
2. Fix the slide deck lookup: replace `?1` with `?` in `features/documents/src/adapters/slides/store.ts:13-14`, and test through the real adapter on Node 24.2.0. Fixes slides-main and slides-dock on both engines (2 of today's 8, 4 of the 44).
3. Docs: (a) tell the AI in the `doc.create` description not to repeat the title; (b) find why the slug route for a pending doc shows the Files `files.get` error, and keep the thrown message in diagnostics. Fixes docs-main/dock (Opus) and docs-pending-decline (4 of today's 8).

Evidence gaps (not filled):
- Underlying error text for `files.get` and `deck.get` was not stored. The slides cause is reproduced independently. The docs one is a hypothesis.
- CI Node version unknown. Electron's Node may not have the `?1` bug.
- Classes E, F, G and plate were not rerun today. I did not read their 12-08 traces.

# Outcome fixes, round 2 — 2026-12-09

The Calendar trace shows two assistant requests to open Trash after a successful delete. The Files database shows a placement transfer and exactly two folder timestamp changes. Those are different failures. The former is an app workflow mistake, and the latter is expected storage bookkeeping. No live demo was rerun to make either one green.

## 1. Exact exported PDF in the Files Viewer

Both Docs export turns recognize `#/folders?item=library:<id-or-slug>&tab=viewer`, with or without a folder. Slugs resolve through the run database. The destination must be the unique live PDF Library row matching the requested export name, both on the last assistant route and on the actual final page. The existing `#/pdfs/<id>` address remains valid because it still opens the PDF (see item 7). Export bytes, unique rows, the Word export, unrelated records, provenance, and failed-tool checks were not changed.

The outcome tests use the original scenario checks. They accept the exact PDF through its UUID and stored slug. A different PDF, a Word record, a same-name non-PDF, a wrong kind or tab, an unresolved key, a harness-only visit, and leaving the viewer before the turn ends all fail.

## 2. Trash stays on the current page

Added the rule in English and Spanish in the Trash reference, in the playbook skill text, and in the general interactive turn guidance, including resumed chats. Neither the Calendar deletion command nor the navigation command was changed. The trace never loaded the Trash reference, so putting the rule only in a reference would leave the observed execution path unchanged. An explicitly requested visit to Trash is still allowed.

**5 Whys**

1. Why did Calendar-main turn 4 fail? The final URL was `#/trash` despite a valid deletion (retained trace, `Turn 4` and gap analysis).
2. Why did the route change? After `calendar.delete` succeeded, the assistant separately called `navigation.open` for Trash with the deletion ID and then for the Trash page itself (trace calls 35–45).
3. Why was it not a delete side effect? The `calendar.delete` handler returns `{ trashId }` from the removal and does not invoke `show`. The navigation handler and the later requests are separate (`plugins/agent/difm-calendar/src/tools/index.mts`, `apps/desktop/src/main/commands/navigation.ts`).
4. Why could the assistant treat Trash as the result page? The existing generic navigation guidance prefers showing a result, while the previous Trash reference only described listing and restoring, not staying on the originating page.
5. Why did the gap survive a direct Calendar workflow? On an ordinary deletion, the trace shows command discovery and the delete, but no Trash reference load. A default for every trashable record belongs in the general turn context and in the playbook.

**Root + Layer — app.** The app did not state the navigation invariant for trash actions on the normal in-app tool path.

`desktop-agent-turn-policy.test.ts` checks the effective prompt in fresh and resumed turns and both playbook locations. The Calendar outcome tests now mutate only the post-delete route to `#/trash` after the correct event has been moved. The unchanged Calendar URL check rejects that route.

## 3. Interactive choice cards

The interactive desktop tool catalog offers `assistant_ask_choice` at startup. Both main chat and dock use the shared `ChatSurfaces` MCP-UI renderer. The app composes Jini's `createAskChoiceTool`, `buildFormSurface`, `addCustomAnswerFields`, and surface exchange store. Selecting **Something else** and typing into its field returns `freeText` to the waiting tool. The typed, UI-only `chat.answerChoice` command and parity entry route the answer to the live exchange for that chat and card. The tool cannot be called from a background or unbound run, and an operator answer is not an approval. The guidance says to look up facts first, use a card when genuine ambiguity changes the result, and make no changes until answered.

**5 Whys**

1. Why could a genuine ambiguity appear as a text question rather than a choice card? The previous `desktop-agent-turn-policy.ts` only instructed the assistant to ask a short question with options.
2. Why couldn't it call the published choice tool? The desktop startup roster only included the data-surface tool and tool-gap tool. `desktop-chat-main.ts` did not register an ask-choice handler.
3. Why didn't installing Jini expose it automatically? Its published `createAskChoiceTool` takes host-supplied policy, presentation, ticket, and exchange ports. It is a factory, not an automatically mounted tool.
4. Why couldn't the existing renderer answer a question? The prior `ChatSurfaces` callback understood approvals only. The approval command expects a separate approval decision and cannot deliver a selection or typed answer to an ask-choice exchange.
5. Why is the fix shared across main chat and dock? Both render through `features/chat/src/react/ChatPanel.tsx` and `ChatSurfaces`. Binding the tool and answer path at that shared boundary lets both surfaces use the same Jini form and operator-only answer policy.

**Root + Layer — app.** The interactive chat host had not composed Jini's published tool, form, and conversation-bound answer path. No Jini request was needed and no Jini package was edited.

`desktop-ask-choice.test.ts` tests startup exposure and exclusion, and runs the real registration through Jini's executor. It inspects the emitted form, returns an offered option and typed text in separate calls, and rejects a foreign-conversation callback, an unoffered option, an attempted model answer, and replay. The policy test checks the no-write and no-approval guidance. There was no live main-chat or dock hand-check under this job's unit-only limit.

## 4. Clear and ambiguous To-do prompts

Main and dock now say “Create a high-priority to-do called Bring the demo adapter, due tomorrow.” Their original title, due date, priority, count, provenance, sibling, completion, and navigation checks are unchanged. A separate one-turn case keeps “for tomorrow.” Its evidence is either a visible form inside the live choice frame and no applied write or new task, or exactly one newly persisted agent-created high-priority To-do with the exact title and due date. It also checks existing tasks and Trash. The driver captures the shown card, stops the unanswered run without supplying an answer, and checks state after it settles.

The outcome tests reject a prose claim to have shown a card, an applied write while a card is shown, a title ending in `for tomorrow`, a wrong date, and a duplicate. The driver-facing unit test distinguishes a live visible form from a closed card or chat prose. The scenario unit test rejects trying to end on an unanswered card before the last checked prompt.

## 5. Files move side effects

Read the retained Files case database and compared it with the seed from `evals/lib/demo/seed.mjs`. `file_folders` has `updated`, not `updated_at`, and has no count column. The actual rows were:

| Folder | ID suffix | Changed columns |
|---|---|---|
| Incoming Handoff | `0003` | `updated` changed from `1796752904420` to `1796752924486` |
| Demo Readiness | `0004` | `updated` changed from `1796752904420` to `1796752924486` |
| Rehearsal Archive | `0005` | None |

Names, parents, colours and creation times agreed with the seed. The new placement has `placed=1796752924486`. The Files adapter's placement transaction updates `updated` only on touched source and destination rows. The six Files main/dock snapshots now permit only that column on those two stable IDs. The separate placement and byte checks still require the actual move and exact original bytes. The checker now describes added and removed row IDs and changed columns, and includes the folder labels held in the separate label table.

The Files mutations accept the pair of move timestamps but reject the same timestamp on the third folder, a name and colour change on the source, a label on the destination, a removed destination row, a wrong placement and wrong file bytes. The failure detail names the ID and the changed columns.

## 6. Work and lookup efficiency

Work counts delegated app calls, direct app dispatches and the choice action. Lookup counts search, describe, result lookup and native ToolSearch. The journal records each paired engine/bridge dispatch once, including bridge echoes delayed more than one second when they arrive before the matching engine result. Other calls, failures, retries, operation counts and elapsed time are still reported. Work and lookup each get **2×** their own reference. A lookup cannot consume spare work budget, or vice versa. A fully referenced case sums the turn budgets. The grade, status, rank, exit code, and separate strict time and failed-tool checks were not changed.

Reference arrays describe the app actions needed for the outcome and one lookup per command family that needs discovery. The core paths include Calendar open or fresh ETag read before edit/delete, accepted document read plus one dual-format export and open, stable slide/revision read plus reorder and export, Sheets input/write/readback, Files discovery/move/rename, Sticky create/pin/convert, and memory propose/recall/save. Cases without passing-turn timing evidence have no guessed seconds. The Docs pending-decline case and its fixture were left alone.

For calibration, I counted calls in the retained journals by run and used the reported prompt times. Each cell lists recorded calls and the new budget, in prompt order. Slide timings use the faster outcome-passing dock turns as references for both surfaces. The native slide checkpoints remain owner-required.

| Retained case | Work used / budget | Lookup used / budget | Time reference (s) |
|---|---|---|---|
| Calendar dock | `3/2, 1/2, 4/4, 4/4` | `2/2, 1/2, 3/4, 1/4` | `25.4, 12.9, 21.2, 19.8` |
| Sheet dock | `6/6` | `3/4` | `44.4` |
| Memory accept | `1/2, 1/2, 5/6` | `1/2, 1/2, 3/2` | `14.6, 12.4, 22.9` |
| Slides main | `5/8, 2/4` | `5/4, 0/2` | `32.9, 13.9` |
| Slides dock | `4/8, 3/4` | `3/4, 0/2` | `32.9, 13.9` |

Calendar dock’s extra create-turn navigation still flags work. Memory’s proof turn still flags extra discovery. Slides main flags its extra discovery and first-turn time. Sheet dock and Slides dock no longer flag calls on the saved evidence. This is advisory arithmetic on old traces, not a new eval result. `efficiency.test.mjs` and `invoke-metrics.test.mjs` verify paired dispatches, delayed echoes, real retries, independent overruns, and unchanged outcomes for both a wrong result under budget and a right result over budget.

## 7. Keep the existing PDF page and addresses

Files Viewer and the PDF page both render the signing-capable `PdfFile`. It exposes `PdfSigningWorkspace` and `SigningControls` for eligible PDFs. The Viewer also passes signing mode from the legacy `/pdfs/:id/sign` route and can open the signed copy. Its inspector offers rename, share, download, and Trash.

The old `PdfsPage.tsx` detail header still has presentation the Files Viewer does not reproduce in `ViewerPage.tsx`: page count, the prominent pending-field / ready-to-finish / signed / assistant-draft badges, and an explicit Back to all PDFs control. Legacy links retain a PDF-list home rather than the canonical folder route's folder home. There is not full parity, so I did not remove the PDF page, change its nav list, or repoint `pdf.open`, `pdf.start_signing`, or the Dashboard signing route. Item 1's tests cover both actual address forms without accepting the wrong record. No unsupported signing claim was inferred from an assistant reply.

## 8. Opus review mutation gaps

- **M6.** Create receipt stays yellow, pin receipt alone becomes blue. The same note ID, pin flag, ordering and conversion are otherwise correct. The real sticky receipt checker fails both surfaces.
- **M12.** The test first proves `acceptAlreadyThere` with an exact prior assistant route. It then calls the actual harness `goto` path with a page double that emits no event for a same-hash set. The synthetic harness event must take ownership, so the same exact page fails `acceptAlreadyThere` afterward. A test that only inserted a hand-authored harness event would not cover this regression.

## Verification and scope

**38/38 direct unit tests passed** on Node 24.2.0:

```sh
node --conditions=@difm/source --import tsx --disable-warning=ExperimentalWarning --test \
  evals/lib/outcome-checks.test.mjs evals/lib/efficiency.test.mjs \
  evals/lib/invoke-metrics.test.mjs evals/lib/scenarios.test.mjs \
  apps/desktop/src/main/desktop-ask-choice.test.ts \
  apps/desktop/src/main/desktop-agent-turn-policy.test.ts
```

The 12-09 report and retained traces/databases were read only. No evals, journeys, demo cases, `pnpm test`, gates, lint, typecheck, or build ran. No Jini package, port 5176, owner userData or shared Tovu checkout was changed. The pending-decline Files Viewer `files.get` problem remains a separate app bug and its failure was not suppressed. The browser-mode native Stickies pin and the previous round’s Docs title hand-check were not part of this job.

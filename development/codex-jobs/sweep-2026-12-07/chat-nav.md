# Chat + navigation review (bc7baabc..4c94a688)

Reviewer area: the in-app AI's ability to act, and chat. This covers the W4c navigation commits (e97573fe, eabb7236, aef5584f), the chat extraction (7a8d5084), the Jini 0.7.8 gating (14c8adc6, 8e71ff6e), and 39ce04e9, 6268ddf1, f2904e0e and a94219e4.

Totals: 0 critical, 0 high, 1 medium, 1 low.

## Findings

### MEDIUM: navigation.open reports failure after it has already changed the page
- **File:** apps/desktop/src/main/commands/navigation.ts:72-76, used by navigation.open and its aliases through bindNavigation. The renderer half is apps/desktop/src/renderer/page-controls.ts:22-32.
- **Introduced by:** e97573fe.
- **What happens:** dispatchPage now does three things in order:
  1. It calls `scope.openPage(...)`, so the renderer navigates.
  2. It updates the run workspace.
  3. It awaits a renderer `page.context` round trip.

  Before this commit, the command returned success right after the navigate. Now it fails in two ways, both after the view has already changed:
  - If no live-document reply arrives within the 5s exchange window, readLivePage throws "The current page is unavailable…". This happens when the renderer is busy or reloading, or when answerLiveDocument bails because the operation expired or was aborted.
  - If the hash or route doesn't match exactly within about 1s, the command throws ToolInputError("The destination was not observed…"). destinationMounted wants an exact hash path, the query as a subset, and a matching `data-agent-page`.

  In both cases the user sees the page open while the AI is told the open failed. The AI then retries, which pushes duplicate history entries, or tells the user it couldn't open the page.
- **Suggested fix:** Once openPage has been dispatched, never throw. Map a missing snapshot or a timeout to `{ ok: true, selection: 'unconfirmed' }`, or to a structured "unobserved" result the model can follow with page.context. Alternatively, check that pageControl is reachable before dispatching the navigation.

### LOW: opening a quick note by bare `item` fails on office-docs
- **File:** apps/desktop/src/main/commands/navigation.ts:95-97, used by resolveDestination at :80-91.
- **Introduced by:** e97573fe.
- **What happens:** When the input has `item` but no `entity`, selectedEntity always uses the screen's first entity target. Office-docs lists [doc, note], so `navigation.open { page: 'office-docs', item: <noteId> }` is looked up as a `doc`. The lookup returns null, and the AI gets `unknown_item` with an empty validIds list, which gives it no hint that `entity: { type: 'note', id }` would work.
- **Suggested fix:** For item-only input, try each entityTarget type in turn and use the first lookup that hits. Or, when a screen has more than one target type, refuse with a message that names the valid entity types.

## Unverified suspicions
- **Hash rewrites after open:** A page that rewrites or normalises its hash right after opening would trip the exact-match check in destinationMounted and produce the false "not observed" error from the medium finding. Candidates are Folders/Files with `tab=viewer&folder=…` and any route that adds its own query parameters. I found no automatic rewrite on mount in the renderer, but didn't trace every page.
- **"confirmed" vs "unconfirmed" for decks and slides:** Deck, slide and file selection may report "unconfirmed" even when the right record is open. The check needs `selection`, `assistant.object` or `viewer.active` to carry the raw entity id. This affects result quality only, not failures.
- **Redaction false positives in readLivePage:** page-controls.ts readLivePage throws "Enter sensitive values yourself." whenever redactData changes the input. A destination containing a credential-shaped ID would block navigation. Unlikely, because IDs are UUIDs or Google event IDs.
- **Active-context timestamp:** In assistant-bridge.ts (14c8adc6), readActiveContext's `ts`/`ageMs` come from the run's startedAt, not from the last page change. The route itself does follow navigation, because updateRunWorkspace clears assistantContext. At worst the age is misleading.

## Checked and ruled out
- **Approval risks:** Page-control risks are unchanged. Jini PAGE_CAPABILITIES map read to find/highlight/scroll and local-reversible to click/fill/select, the same as before. No approval bypass found.
- **ChatSession (7a8d5084):** The run-start path is the same as the old ChatAgUi class. It still scopes external-owner runs (hashed conversation, page context stripped), keeps the stop-before-start set, the approve()/#ask gating to app-owned active turns, and the live-document handling limited to app turns.
- **Moved chat files (7a8d5084):** bindChatExecutor, hostRunPorts/hostMcpPorts and the eval isolation checks are identical apart from injected ports. The agy/inherited routing and fast-API redaction are intact.
- **Other moved chat files:** chat-runs, chat-run-stream, chat-run-watchdog, chat-run-projection, chat-live-document, chat-ag-ui-turn, chat-approval-cards, chat-ag-ui-approvals and the renderer chat-transport are pure moves. The only change is that previously swallowed errors now go to the reporter.
- **Chat commands:** `features/chat/src/tools/chat-commands.ts` registers the same commands with the same risks as the old `chat/tools.ts`. That includes the approval and history scoping, and the agent search limited to `ag-ui-*`. chat.references and chat.saveReferences moved with their humanStep. chatRun is unchanged.
- **Navigation tool wiring:** The NAVIGATION_CAPABILITIES destructure order matches Jini 0.7.8. Non-tab query keys are still rejected, and Jini's validatedQuery plus isAgentPageDestination block deep-link or query injection.
- **MCP (14c8adc6, 8e71ff6e):** `runManagement` and `agentList` are added on the HTTP path. MCP_HTTP_SESSION_MODE_SUPPORTED is true in 0.7.8, so there's no stdio gap. The check-turn-one-tools list matches.
- **Parity entries:** The only removals in route-tool-parity.json are the pdf_* to pdf.* renames. The new names are registered and aliased.
- **Remaining commits:** The phone queue alias map (6268ddf1) is an exact type-checked map. f2904e0e and a94219e4 are trivial. 39ce04e9 only edits baselines.

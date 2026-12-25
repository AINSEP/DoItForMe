# Desktop UI review

A. The current chat settings dialog shows a sparse behavior tab with a single switch.
B. The display reference groups segmented choices, status switches, and history controls.
C. The permissions reference places individual capabilities below a master switch.
D. The current finished reply has feedback actions above the composer.
E. The finished-reply reference includes a split action and a compact usage summary.
F. The slide inspector shows dense markup in a small editing box.
G. The plugin viewer pairs a file tree with a line-numbered pane and view controls.
H. The dependency picker puts search above options with names and identifiers on one line.

## Part 1 · Chat settings

Main had conversation visibility and close behavior, with only a fixed permissions port. The display rows now save tool detail, reply summary, thinking and plugin preferences through the settings commands. Reply summary and thinking default to on.
Grade B. Display fits all three widths in light and dark. The permission tab and engine switches were not visually verified.
Automatic approval review rejected the runtime change because it could permit native actions outside existing approvals. The runtime policy was left intact. Multiple agents, always on, compaction, per-chat memory and cleanup remain open pending working host ports. The current desktop host does not pass the shared personal-tool and native-delete approval ports to its executor. The released runtime can fall back to its own permissions for direct connected sends, posts, spending and deletes, depending on the launch path. No approval path was removed by these commits.

## Part 2 · Finished reply

Main hid shared usage details and supplied no split callback. The pane now receives observed usage and elapsed time without a fabricated cost. The shared split action and chat.fork copy the prefix to new message IDs in one transaction. Historical live-run references and cards are excluded. The shared pane also offers splitting at a saved user message.
Grade B. The actions fit in one row at the three widths in both modes. Browser splitting opened a chat with a new message ID. The source and invalid-target behavior are covered by the store test. No live engine was used.

## Part 3 · Shared pane

Assignment audit against the installed pane declaration. Grouped props share the same decision.

| Prop | Connected | Why |
| --- | --- | --- |
| useTHook, useChatPaneHook, agentHandle, transport, redactUserText | Yes | Desktop localization, queue, accessibility, transport, and credential redaction |
| agents, scanningAgents, onRescanAgents, selection, onSelectionChange, runContext | Yes | Desktop inventory and next-turn selection |
| initialMessages, initialDraft, conversationId, onMessagesChange, onActivityChange | Yes | Session transcript, sample draft and run status |
| toolCallDisplay, showUsageLine, showThinking, agentPluginsMode | Yes | Saved presentation settings |
| renderMessageActions, onForkFromMessage | Yes | Feedback and splitting |
| workingDirectoryControlPlacement, composerHandle, composerSlots, leadingAccessory | Yes | Desktop folder control, composer access and discovery |
| attachmentAccept, attachmentDescription, uploadAttachments | Yes | Desktop attachment path |
| placeholder, emptyState, disabled, header, footer | Yes | Host chrome and loading |
| deliverTypedAnswer, deliverMidRunMessage | No | Desktop has typed choice cards and a held queue. Direct delivery requires run-bound host ports. |
| onRetryToolCall, resolveRetryContext | No | The active desktop retry handles whole turns. Retrying a particular recorded tool needs its own dispatch and approval path. |
| agentControl, nativeToolPolicy | No | No pane-level runtime control port connected |
| approvalCardsByMessageId, subscribeToSurfaces | No | Desktop has its own conversation-bound approval and surface transport. |
| runtimeAccess, runtimeStatusPollMs, daemonOnline, executionMode, apiModeAvailable, onExecutionModeChange, byokRuntime, onByokModelChange, onByokReasoningChange | No | Desktop owns inventory and engine configuration. |
| hydrateInitialMessages, openingDraft, conversationLoading, refreshSignal, initialSelection, onReadinessChange | No | Desktop session and selection hooks own these transitions. |
| composerHistoryScope, composerHistoryStorage, composerHistoryCap, queueStorage, queueMemory | No | No separate persistence supplied to the pane. Desktop holds pending drafts in its queue. |
| workingDirectory, initialWorkingDirectory, onChangeWorkingDirectory, workingDirectoryAccess, workingDirectoryIcon, projectFileNames | No | Desktop folder access is attached to the turn. |
| assistantTransportPorts, assistantTransportOptions | No | Explicit desktop transport |
| validateAttachments, onSecretRedacted, messageNotices, sendingLabel, placeholders, suggestions | No | The current app uses its existing validation, status, redaction and discovery paths. |
| variant, title, runtimePickerPlacement, runtimeModelMenuFooter, runtimeEffortMenuFooter, omittedControls, isDevMode, className, style | No | Shared defaults and app shell layout |
| report, reporter, useAgentHandleHook, useChatPaneSurfaceHook, useChatPaneComposerPlaceholderHook, useChatPaneRuntimeInventoryHook, useChatPaneTransportHook, useQueuedMessagesHook, useChatPaneAgentControlHook, useChatPaneFileDropHook, useChatPaneControlsHeightHook, useChatPaneSuggestionHook, useChatPaneNewTabLinksHook, useComposerHandlePublisherHook, useChatPaneTranscriptPropsHook, useMissingControlWarningHook | No | Shared defaults except for desktop hooks listed above |

Grade incomplete. A type-level check flags additions and removals in the shared optional props. Direct tool retry and mid-run delivery remain open.

## Parts 4–7

4. Main already used a shared item, with an ID in every hint and no dismissal. The list now separates title and type, shows IDs only for duplicate titles on the current page, and uses shared outside and Escape dismissal. Escape restores focus. Paging and choosing passed in the task tests. The browser also verified paging and Escape. Grade B at all three widths in both themes. Checked the task run controls and file insertion panels for the same inline-picker pattern. Neither is a matching transient list. The task editor form was not visually checked.
5. Main bound a plain source textarea directly to authored HTML. The shared formatter now indents the view, wraps long values and keeps inline and preformatted text. The format button and deck.format_html do not save. The source editor maps edits back to authored text and falls back to raw source when formatting exceeds its bounds. Grade B at all three widths in both themes. Opening and formatting left the revision unchanged in the browser. Tests cover raw text, inline spaces, no draft edit and the assistant command. Actual model invocation and a custom stylesheet that changes tag display were not checked.
6. Main opened installed skills in a Markdown-only dialog. Installed skills now use the package file viewer, with supporting files from the skill folder and no visible tree for one file. The existing plugin file command reads the same material. Grade B at all six width and theme combinations with fictional packages. File switching, wrapping, fullscreen and return from fullscreen all worked. Learned skill version history and a binary supporting file were not visually checked.
7. Main tinted selected buttons in dark mode only. The 700 px pre-check reproduced the blue settings highlight, tidy-up actions drifting as descriptions wrapped, a clipped Events row, and faint light selections. Settings now uses the app accent for keyboard focus and selection, tidy-up aligns actions with row metadata, and the stacked Events list scrolls with the page. Grade B at all widths in both themes. Checked the last wide-list row after scrolling. Long calendars can now push the grid farther down when stacked. No real calendar connection was checked.

## Belongs in Jini

- A host needs a reliable supported-capabilities contract and a clear unavailable state with no inactive switch.
- Add an output budget to the shared source formatter for deeply nested markup. The host currently limits candidates and falls back to raw source.
- A host option to restrict the shared split control to assistant replies would avoid changing the user-message action row.
- In fullscreen, the shared stage covers the viewer’s close control. The fullscreen control still returns to the closable view.

## Verification and remaining work

Browser checks used synthetic data at 1440, 1000 and 700 px in light and dark. The pinned browser download returned 403, so the visual pass used the installed browser with Playwright.

89 affected chat, contracts and desktop tests passed. All 107 task feature tests and 82 document feature and deck store tests passed. All 119 extension feature tests and 72 learning, calendar and chat integration tests passed. The web build and quick checks passed with Oxlint, tsrs and changed-file guards. Route parity classified 851 routes and actions with no errors. The translation guard passed.

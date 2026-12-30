# Jini 0.7.61 upgrade

Branch from `origin/main` at `18b6ab25`. Every `@jini-ai/*` dependency the workspace uses is at 0.7.61 and resolves to one version. `@jini-ai/mcp` and `@jini-ai/connectors` reached the registry about 20 minutes after the other packages.

## App changes the release required

- Tool approval cards: Jini now stops a card with Details from growing past its starting frame, so the app starts those frames at 560px. The app also marks tool card rows as complete, which removes a "Not shown above" line that 0.7.61 added.
- Computer control: the owner chose Jini 0.7.61's behaviour over the older, stricter one. Apps and windows that only name deleting stay usable; Jini still refuses clicks on delete, pay and send buttons. No app code replaces the old safeguard. The app's sign-in protection is unchanged.
- `doc.replace_section`: the command text now says that a table cannot be removed by leaving it out.

## Approval card, checked in the built web app in headless Chromium

A scripted CLI asked to run a `delete_drafts` tool with a script, `tabId`, `timeoutMs` and `coordinate`. For this check the request was marked as typed, because scripted keystrokes were not counted as typed.

- 0.7.60: rows `script` ("Code · 3 lines" and "View raw"), `tabId`, `timeoutMs`, `coordinate`.
- 0.7.61 with the app changes: rows `Service`, `Tool`, `tabId`, `timeoutMs`; no script row and no "Not shown above" line. The script is under Details.

Every argument is visible: `tabId` and `timeoutMs` in open rows and again under Details, `script` and `coordinate` (the array) under Details only. `detailsAreComplete: true` therefore hides nothing, and the 560px start frame is unchanged.

`apps/desktop/src/main/browser-approval-card.test.ts` fails on 0.7.60 and passes here. It now also opens Details, checks all four arguments and checks that each can be scrolled into view.

## Computer control, measured

With `apps/desktop/src/main/computer-use/wiring.test.ts`:

- An app named Trash is offered and can be granted.
- A window with a `delete forever` element can be read and stays under control.
- A click on a button named Delete, Erase, Trash, Empty, Pay or Send, or described `delete forever`, is refused and nothing is sent. The app's session then hands over and ends control, as it did before.

Calling Jini's `targetElement` directly also showed that rows, cells, radio buttons and text fields named Delete, Erase, Trash, Empty or Remove permanently are **clickable**: Jini refuses by name only on buttons, menu items, checkboxes and switches. The removed app code used to protect the whole window in that case.

## Tests changed for the new behaviour

Owner-approved behaviour change, in `wiring.test.ts`:

- `Trash` left the blocked-app list; a new test checks that it is offered and granted.
- The protected screen with the description `delete forever` became seven tests: the window stays under control and each deleting, pay or send button is refused.

No other assertion changed.

## Behaviour changes to know about

- Claude in Chrome: ordinary browser actions, including `javascript_tool` scripts, no longer raise a card from Jini. A card needs a delete, spend, send or access signal in the tool name or a previously read button label. The app's instructions already tell the assistant to call `action.reviewBrowser` before a script or click that would do one of those.
- `doc.replace_section` restores a table the rewrite leaves out. Before, leaving it out removed it.
- Chat settings has a new "Approval cards" tab. Its switches are disabled because the app supplies no store for them.
- Jini's daemon now gives a run full access when `permissionMode` is omitted. Every app run sets it.

## Jini gaps

- JINI GAP: Tool and federated approval cards label rows with raw argument names (`tabId`, `timeoutMs`, `action_summary`). Give people plain labels and keep routing arguments under Details.
- JINI GAP: A card with Details keeps its starting frame height and scrolls with no visible cue.
- JINI GAP: `ChatSettingsDialog` cannot hide the Approval cards tab for a host without a store.
- JINI GAP: `doc.replace_section` has no way to remove a table.

## Checks

All pull request CI steps passed in the cloud container with Node 24, on the branch merged with `main` at `23cd8bb8`: workflow check, React hook check, gates, guard fixtures, the full test suite and tool coverage (563 executable tools, 0 failures). The pinned Chromium revision was not downloaded; the preinstalled one stood in for it.

The first run had two failures. The new approval card assertions put one test function over the complexity limit, so they moved into their own function. Five browser tests could not find the pinned browser revision; they passed once the preinstalled one was offered under that revision.

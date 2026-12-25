# UI tidy-up, round 1224c

Branch `fix/ui-owner-1224c`, draft PR #338, based on `main` at `eeb691c7` (merged again before finishing: already up to date). Screenshots: branch `shots/ui-owner-1224c` (made-up data).

## What changed

1. **To-do page.** One header row: back, title (wraps between the buttons), flag, edit, trash. The "To-do" type label is gone; a status chip shows only once the status has moved from the start; another task type is listed with the facts. Columns follow the card's width: three, two, one. The 72rem cap is gone and notes sit on their own panel.
2. **Connector tools.** Each tool is a name, its first sentence and the access select. An information button (only when there is more) opens the text as paragraphs and titled example blocks, rendered as text; an unclosed tag leaves it all plain. Search past eight tools, an access count, one header per server. "Stale" now reads "Needs a new check".
3. **Add connector.** The app's own window with an X, search on its own row, cards outlined (raised surface in dark), yellow for hover, focus and added.
4. **Skill group window.** Standard body and footer, Save at the right, checkboxes centred on their text.
5. **Other windows.** Padded bodies for the skill reader, skill review and history, messaging keys, event-link secret and recipe picker; the sign-in approval footer was outside the dialog layout. Word "Close" buttons removed from slide markup and the missing-signing-field window. `apps/desktop/src/renderer/dialog-body.test.ts` fails when a workspace window's content skips the body.
6. **Learned items.** In "Approvals waiting", with a Review link (`#/learning?item=<id>`), counted as Learning counts them, refreshed on memory changes. The assistant gets "Learned item" or "Learned skill" instead of the text, in `dashboard.get` and in the page it sees. The chat receipt shows nothing while an item waits. `learning/src/core/policy.ts` is unchanged.

## Judgment calls

- Learned rows come before Action Items; after them, a full queue hid every learned item behind the five-row limit.
- A learned memory row also says "Learned memory".
- The Spanish catalog repeats the new English sentences, because the i18n guard requires an entry.

## What `@jini-ai/connectors` should fix

Word close button (no X variant); no class or spacing on the marketplace search field; no hover, focus or added card styles; `.jini-connectors-dialog` mixes box and content styles.

## Looked at

Built web host, seeded demo profile plus two local MCP servers (1 and 30 long-described tools) and a made-up registry.

- At 1920, 1440, 1000 and 700 px, light and dark, chat closed and open: almost empty, full and very long-titled to-do; External MCP, Always allow, Your connectors, Add connector, skill group window, Dashboard, Learning. At 700 px the chat covers the page, as before.
- At 1440 light and 700 dark: tool text window, skill reader, recipe list and form, a Review link landing on its entry.
- At 1440: messaging keys window, event link form, Dashboard with 0, 2 and 7 learned items.
- Some 700 px chat-open combinations could not be clicked through (the chat drawer covers the button).

**Not seen on screen:** skill review and history, sign-in approval, slide markup, missing signing field, and the event-link secret window (creating a link in the screenshot run did not show it; not investigated, only its body padding changed).

## Checks

| Command | Exit |
|---|---|
| `pnpm run gates` | 0 |
| `pnpm run guards` | 0 |
| `pnpm run guards:fixtures` | 0 |
| `pnpm run features:check` | 0 |
| `pnpm test` (151 + 791 + 913 passing, 0 failing) | 0 |
| `pnpm run tool-coverage` (648 in catalog, 528 covered, 0 failures) | 0 |

Not run: AI evals, journeys, sign-ins, Electron packaging. No package changes. CI skips draft PRs, so it has not run.

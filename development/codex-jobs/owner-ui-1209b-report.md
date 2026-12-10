# Owner UI batch 1209b: playground report (2026-12-09)

Branch `opus/playground-canvas`. Screenshots are in `development/handchecks/owner-ui-1209b/`. The dev server ran on port 5197 with a throwaway data dir and bundled Chromium.

| Item | Commit | State |
|---|---|---|
| 1 Design samples/tabs | — | Waiting for the coordinator's OK and a clarification. I found no tab bar anywhere. |
| 3 Viewer back arrow | b6faa486 | Done. Chat check passed: the AI opened a file, then "go back to the folder". |
| 4 Sidebar empty-click toggle | e01a446f | Done. Chat check passed: "collapse the sidebar" and "expand it again", through `settings.set` (`chat-item4/result.txt`). |
| 5 Top bar arrows + reload | 34e5dddf | UI done. `navigation.reload` waits for an OK on the contracts and main edits. |
| 8 Labeled examples | ac3b44ef | UI done. The `examples.list` and `examples.show` commands and the settings key wait for an OK. |

## What I ran
- `node --test src/renderer/examples/examples-content.test.ts`: 2/2 passed. Every page has 1–3 items, and every string has Spanish.
- Sidebar script:
  - a click on the Work header toggles the rail;
  - a blank spot toggles it both ways;
  - a calendar link still navigates;
  - the Office chevron, used from the keyboard, collapses only its section;
  - on file pages, a blank click flips the pin;
  - no page errors.
- Top bar script:
  - the round back, forward and reload buttons work;
  - reload remounts the page body;
  - ⌘[ and ⌘] still work;
  - no errors.
- Examples script:
  - Captions and examples appear on Memory, Action Items, Inbox, Schedules, To-dos and Stickies.
  - The lightbulb on Design shows the examples, and they are still shown after a reload.
  - "Use this" put the draft "Remember that I prefer US date format (MM/DD/YYYY)." in the dock and sent nothing.

## Known gaps
- Folders (library-media) and Activity (admin) render their own heading and empty state, so they show no examples yet.
- The remembered example toggle lives in this window's localStorage until the settings key is approved. `loadExamplesShown` is the seam for moving it into settings.
- The AI can't yet list examples, show or hide them, or reload a page. This needs the contracts and main OK, as the iron rule requires.
- "Use this" drafts a chat request instead of pre-filling each feature's own create form. That keeps feature pages unchanged and never creates anything silently.

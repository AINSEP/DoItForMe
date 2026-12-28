# Test audit of #360, #373–#376, #380 and #381

Method: in a scratch worktree, only the old source of each change was put back under the new tests, the test file was run, then the source was restored. "No test" means the revert left every relevant test passing, or nothing covered it.

## Audit

| Change | Behaviour claimed | Test | Failed without fix | Verdict |
| --- | --- | --- | --- | --- |
| #360 | A typed reply answers a waiting question card (host) | desktop-ask-choice.test.ts | yes | honest |
| #360 | Same, in the chat pane helper | typed-answer.test.ts | yes (the export is missing) | honest for the helper only |
| #360 | The pane passes typed words to the card (wiring, output schema) | none | no | added chat-card-replies.test.mjs |
| #360 | Review checkboxes read in words, raw call kept | chat-owner-plan.test.ts | yes | honest |
| #360 | "View raw" is drawn, cards are styled | none | no | added chat-card-replies.test.mjs |
| #360 | The jump button leaves a queued message's buttons free | none | no | the claim was false: fixed here, test added |
| #360 | "Ask first" leads to a review card | none | no | instruction wording only; needs a live model |
| #373 | The WhatsApp fixture runs after the parallel batch | none | no | added run-tests.test.mjs |
| #374 | Settings save against the saved widget version | ViewEditor.test.tsx | yes | honest |
| #375 | AINSEP cards only for spend, delete, send, publish targets | catalog-approval.test.ts | yes | honest |
| #375 | Driver change, download, draft without files need no card | driver-command, wiring, downloads, plugin-files tests | yes | honest |
| #375 | Scan save needs no card; form submit title; explicit browser review | behavior-e, -h, -b | yes | honest |
| #375 | Only eligible runs may raise the browser review card | none (assertion dropped) | no | added browser-tab/review.test.ts |
| #375 | A complete card adds no summary of other arguments | none | no | added to chat-owner-plan.test.ts |
| #375 | Guidance and command descriptions | none | no | wording only |
| #376 | The assistant is asked to look with screenshots | desktop-browser-notice.test.ts | yes | proves the wording, not the behaviour |
| #380 | Packaged worker imports are unpacked | asar-worker-imports.test.mjs | yes | honest |
| #380 | Black ink on yellow | none | no | added accent-ink.test.ts |
| #380 | Activity tables show names | none | no | added ActivityTable, ActionModeAudit and audit-display tests |
| #381 | Focus rings on Library and dialog controls, not containers | page-layout.test.ts | yes (base.css and files.css each) | honest; it reads the built stylesheet, so rebuild before trusting it |
| #381 | Error reports name the installed Jini version | none | no | added reporter-versions.test.ts |

## Assertions removed or weakened

- #375 driver-command.test.ts: card labels and "driver changed during review" removed. Justified: there is no card.
- #375 downloads.test.ts, plugin-files.test.ts, behavior-a, behavior-e: approval counts and the cancel path removed. Justified by the new policy.
- #375 behavior-b: "a website outside the fixture is refused" became an approval. The refusal side was left untested until this change.
- #375 why-rewordings.json: three allowances added for comments about removed behaviour. Justified.
- No test was skipped or deleted outright apart from the one driver case above. No exclude was widened and no threshold lowered.

## Real checks (headless Chromium, built web app, made-up data)

- Both activity tables show names; full ids are only in tooltips.
- Bell badge and Import files: black on #ffc629 in light and dark, contrast 13.36.
- Folder grid keyboard focus: a 2px top edge and no outline; folder buttons and dialog buttons are ringed; the dialog itself is not.
- A widget saved at an older version than the installed one: Page settings saved the parameters.
- A number stored as text: a corner mark at rest. When selected, a warning icon covers the right edge of the cell to the left, not the next value.
- Sidebar drag preview: releasing over the sidebar or outside the window ends the drag. A release that never reaches the page leaves the preview following the pointer across page changes until a later click or Escape. Reproduced by sending button-less mouse moves through the DevTools protocol; an operating system actually losing a release was not observed.

## JINI GAP

`@jini-ai/ui` 0.7.60, `sortable/react/sensors`, `RowMouseSensor`: it takes pointer capture but ends a drag only on pointerup or pointercancel. It should cancel on `lostpointercapture` without a release (Chromium fires it, followed by `pointermove` with `buttons === 0`). Not patched or copied here.

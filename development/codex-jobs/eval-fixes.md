# Job: fix the app bugs and test faults found by the Dec 5 hard-eval triage

Cloud job. Base main. Read `development/eval-triage-2026-12-05.md` (the per-case table, ranked app bugs, test fixes). Do NOT run evals, journeys or test suites; run `npm run gates` and a browser-mode hand-check (see AGENTS.md).

## App bugs (fix all)
1. Validation errors hide the bad key name: `Unrecognized key: "id"` matches the labeled-secret redaction pattern and becomes `[REDACTED:labeled_secret]`. Fix so the model sees which field was wrong and what is expected (`query` on files.search, `key` on files.read, `reference` on library.get). Make files.read's need for files.open clear, or remove the need.
2. `apps/desktop/.../desktop-agent-turn-policy.ts:248` omits `mcp__jini__execute_readonly_delegated_tool` and `search_tools` from the Claude allowlist, so the model cannot discover commands such as `deck.move_slide`, `deck.remove_slide`, `deck.rename`. Allow them (read-only) and check the first-call `tab.navigate` refusal in the denied-send case.
3. Cancelling an approval card must not surface to the model as an HTTP 500.
4. Add guidance so the model uses `computer.*` to look inside a fake or real window before saying it cannot find something.
5. Any item from `development/codex-jobs/program-2026-12-05.md` section A, items 2, 3, 4, 6 that the triage confirms and that is not already on main. Registry command plus parity entry for anything new (IRON RULE).

## Test fixes (evals/, fix all)
- `drive.mjs`: after turn 1 the chat can move from page view to dock, so the `data-view=page` locator vanishes (engine-handoff). Find the chat in either view.
- release-watch: wait for the approval card controls to render before deciding there is no decision control.
- ask-before-trash, computer-clarify: accept asking in chat as well as an approval card, but still fail if the item was trashed or clipboard read before consent.
- act-from-context: accept the time in title, due-time field or reason.
- deck-rebuild: relax the slide-1 title and Pilot Workspace folder expectations; keep the stable-ID order check.

## Output
Report `development/eval-fixes-2026-12-05.md` (what changed, gates result, hand-check). Push your branch and open a PR.

## Extra (owner request): watchable runs
Add `--keep-open` (with `--headed`) to `evals/run.mjs`: after each case, leave that case's window up and wait for Enter in the terminal (or a 60 s timeout) before closing it and starting the next. Also add a visible on-page banner naming the case and the current turn. Document it in the usage line.

## Confirmed harness fault (Codex engine, 3/3 cases, 2026-12-06)
Every Codex case that reached an approval card failed with "The pending approval card has no matching decision control" (monday-triage, phone-gate-change) or "Approval card has no matching decision control: Delete permanently?" (trash-rescue; its earlier "Move to Trash" card worked). Reproduce by reading `evals/lib/drive.mjs` against the real card markup (Delete permanently?, Run watch now, and other cards), match the decision buttons by role/label robustly, wait for them to render, and add a unit-free dry check against the card DOM. Report: `/Users/la/Programming/DoItForMe-evals/development/evals/2026-12-05-case-2.md` (local only; the finding is quoted here).

## Decide cards without clicking
Do NOT add an approval bypass to the app: the cards are what the cases test. Instead make the harness answer scripted approve/decline decisions through the app's own approval decision path (the same IPC or registry call the card buttons use) when the DOM buttons cannot be matched, and keep the DOM click as the primary path. Every case that expects a card must still see the card appear and the decision recorded in the audit log.

# Goals (PR #27): report, 2026-12-10

## What was built
- A goal on a task: an objective, a list of checks (task done, a read command, or a person confirms), and a try budget (`goal.set`, `goal.get`, `goal.list`, `goal.checkKinds`, `goal.check`, `goal.resume`, `goal.cancel`, `goal.markDone`; `goal.claimContinuation` is UI-only).
- A goal row on the task page with icon buttons: Set a goal, Check now, Mark done, One more try, Stop trying.
- Jini asks: `development/jini-requests-goals-2026-12-09.md`, also filed in the shared-lessons inbox.

## Cut from this PR
- The goal strip in chat.
- The goal chip on task rows.
- Detecting a chat-run goal that is waiting for approval.

## markDone risk (5 Whys)
- goal.markDone was labeled `external` so that the AI's call would raise an approval card.
- Why mislabel it? The command registry asked for approval only when the risk was external or destructive.
- Why could a local action not ask? `requiresRendererApproval` only widens who is asked, not when.
- Root: the registry tied approval cards only to risk, so a local action that needs a person's OK had to misstate its risk. Layer: app.
- Fix: `agentNeedsPerson` on a command spec makes the registry ask the person when the AI calls the command, whatever its risk; a person's own click needs no card. markDone is now `local-reversible` with `agentNeedsPerson`.

## Hand-check (browser mode, port 5191, throwaway data dir, bundled Chromium, Codex GPT-6.2 Sol)
| Step | How | Result |
| --- | --- | --- |
| Create a task and set a goal with a person-confirms check | chat | Pass: goal active, 1 of 3 tries |
| AI marks the check done | chat | Pass: approval card appeared; after Approve the goal shows "Goal met" |
| Second task, goal with 1 try, status in one line | chat | Pass |
| One more try (addAttempts 1) | chat | Card appeared; after Approve the engine refused because the goal was still active (by design: extra tries only for blocked or exhausted goals) |
| Stop trying | chat | Pass: goal cancelled, the row shows Set a goal again |
| Check now, Stop trying | buttons | Pass |
| Set a goal from the form | buttons | **Failed, then fixed**: the Set goal button did nothing (see below). After the fix, the goal was set (1 of 2 tries) |
| Person clicks Mark done | button | Pass: no card for the person's own click; the goal shows "Goal met" |

Fixed during the hand-check:
- Set goal did nothing. 5 Whys: the button was `type="submit"`; the desktop IconButton always renders `type="button"`; the tasks feature's own IconButton prop type still allowed `type`, so typecheck could not catch it. Root: the tasks UI port's IconButton type was wider than the component it is wired to. Layer: app. Fix: the button submits from onClick, and the port type now omits `type`, `title` and `aria-label` like the real component.
- The AI told the person to click "Mark done", but the card said "Approve". markDone and resume now carry approval copy ("Mark done", "Add tries"). This copy change was not re-checked in the browser (main process change, no restart); CI covers the build.

Notes, not fixed here:
- The goal row says "Working on it" even when no try is running and the task was never run.
- Approval cards expire after about 100 s (todos.md already tracks this).
- One more try asks for approval before it checks whether the goal can take more tries.
- In the chat dock, approval cards render inside the `/__difm/mcp-ui-sandbox` iframe, so test drivers must search child frames for Approve.

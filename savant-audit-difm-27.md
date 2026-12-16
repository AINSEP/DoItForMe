# Audit 27: Goals that keep going until done

- Repo: DoItForMe, checkout of `savant/difm-27-c1215` at `eef05dae` (current main; the task notes cite `3a4dff52`, so line numbers were re-checked here).
- Kind: audit only. No source file was edited; no tests, builds, type checks or linters were run (owner rule for tonight).
- Scope read: `features/tasks/src/tools/goals.ts`, `features/tasks/src/adapters/goals/**`, `packages/contracts/src/task-goals.ts`, `apps/desktop/src/main/composition/bridges/goals.ts`, `apps/desktop/src/renderer/composition/goal-follow-up.ts`, `features/chat/src/react/ChatQueue.tsx`, `features/tasks/src/react/goals/GoalStatus.tsx`, `features/tasks/src/tools/runner.ts`, tests and docs.

## Verdict

The mechanism asked for exists and is well built: typed completion checks are stored, a retry budget is stored and enforced, and a failed check does start the next run automatically (task goals) or queue a follow-up turn (chat goals). The weak spots are the edges of the loop: nothing sweeps waiting/terminal goals, the budget running out is silent, a goal is not re-evaluated after an approval it was waiting on, and a few crash/restart paths strand a goal.

## Answers to the three questions

### 1. Does a goal store completion checks?

Yes.

- Check types: `task.done`, `task.steps_done`, `task.draft_approved`, `command` (a read command plus a dotted path and an expectation), `user-confirms` - `packages/contracts/src/task-goals.ts:16-24`.
- A goal requires 1-5 checks: `packages/contracts/src/task-goals.ts:29`.
- The checks are stored as JSON on the goal row: `checks_json` column (`features/tasks/src/adapters/goals/migration.ts:14`), written on insert (`store.ts:80`), read back into `GoalRow.checks` (`store.ts:23`).
- Command checks are validated at set time and again on every run (a plugin can change): `engine-life.ts:29-32` calls `checks.validate`; `checks.ts:28-32` and `checks.ts:56-59` re-check risk/uiOnly/background.
- Evidence is stored per check per attempt in `task_goal_checks` (`migration.ts:26-30`), written by `engine-run.ts:24` through `store.putCheck` (`store.ts:93-95`), clipped to 200/4096 chars (`store.ts:94`, tested in `store.test.ts:37-45`).
- The latest result per check is exposed in `GoalView.checks[].lastResult` (`engine-kit.ts:36-40`; type at `task-goals.ts:53-59`).
- A `user-confirms` confirmation is stored under `attemptNo = 0` (`engine-life.ts:57`) and is read back for every later attempt (`engine-run.ts:14,21-23`).

### 2. Who runs `goal.check`, and when?

`goal.check` (`features/tasks/src/tools/goals.ts:54-56`) calls `engine.check` (`engine-run.ts:96-103`): it runs the checks now, stores the evidence, spends no try and never launches a run; if every check passes and the goal is live it moves the goal to `met`.

Callers of `goal.check`:

- The AI through the command registry (catalog guidance: `plugins/agent/difm-playbook/skills/difm-playbook/SKILL.md:26`).
- The "Check now" button on the task page (`features/tasks/src/react/goals/GoalStatus.tsx:45-46`).
- The tool-coverage behavior test (`development/tool-coverage/behavior-goals.test.mjs:92-118`).

The same check runner also runs automatically, without the command:

| Trigger | Where |
| --- | --- |
| A task run settles | `afterRun` -> `engine.settled` -> `evaluate` (`apps/desktop/src/main/composition/bridges/goals.ts:84`, `engine-chat.ts:38-44`, `engine-run.ts:83-95`) |
| A chat turn settles | `chatSettled` (`bridges/goals.ts:86`, wired at `apps/desktop/src/main/composition/index.ts:87`) |
| App start / task runner ready | `recover()` evaluates `checking` goals and resumes `continuing` ones (`bridges/goals.ts:85`, `engine-chat.ts:52-56`) |
| `goal.resume` | `engine-life.ts:44-48` |
| `goal.markDone` | `engine-life.ts:54-60` |

On a schedule: never. The only goal timer is `expireUnclaimed` every 5 s (`bridges/goals.ts:12,80-81`), which does not run checks. There is no deadline timer (see G9).

### 3. Is there a retry budget, and what happens when it runs out?

Yes.

- `maxAttempts` is 1-10, default 3 (`task-goals.ts:30`), and it counts the current try (initial try included). `attemptsUsed` starts at 1 when the goal is inserted (`store.ts:58-59`).
- A continuation reserves the next attempt and increments the budget in one transaction with a compare-and-set on revision (`engine-run.ts:51-58`, `store.ts:84-89`).
- When the checks fail and `attemptsUsed >= maxAttempts`, the goal moves to `exhausted` with stop reason `exhausted` (`engine-run.ts:71`); a past `deadline` moves it to `exhausted` with reason `deadline` (`engine-run.ts:70`).
- `goal.resume` can add 0-5 tries (needs approval when `addAttempts > 0`), capped at 10 total (`engine-life.ts:44-48`, `tools/goals.ts:57-69`, `task-goals.ts:49`).
- Notification on running out: none. `stop()` notifies only when the reason starts with `blocked` (`engine-kit.ts:20-22`), and exhaustion uses `move`, not `stop` (`engine-run.ts:71`). The bridge's notification is also blocked-only (`bridges/goals.ts:40-47`). The task page shows "Out of tries" (`GoalStatus.tsx:8,49-51`), but chat goals have no chat UI (the goal strip was cut: `development/goals-report-2026-12-10.md:8-11`), so a chat goal can run out silently.
- Exhausted/deadline goals can be continued from the task page with "One more try" (`GoalStatus.tsx:49-51`) or by the AI with `goal.resume`.

### 4. Does a failed check start another run automatically?

Yes, while budget and blockers allow it.

- Task goal: `decide` reserves the next attempt, then `launchContinuation` starts a real task run with the follow-up prompt appended to the task prompt (`engine-run.ts:39-50,72-73`; `features/tasks/src/tools/runner.ts:31-35,163-170`).
- Chat goal: `decide` reserves the attempt and sets `continuing`; the renderer showing that chat claims it with `goal.claimContinuation` and sends the prompt as a normal message (`engine-chat.ts:13-20`; `apps/desktop/src/renderer/composition/goal-follow-up.ts:4-12`; `features/chat/src/react/ChatQueue.tsx:18-33`). If no window claims it within 60 s (default `windowWaitMs`), it stops as `blocked:no-window` (`engine-chat.ts:11,21-31`).
- It intentionally does not relaunch when a check could not run (`passed: null`), when an approval or uncertain write is pending, or when every failing check is `user-confirms`; those become `blocked:*` instead (`engine-run.ts:59-65`).

## Findings

Severity: High = wrong or lost work on a common path; Medium = the loop stalls or budget is wrongly spent on a plausible path; Low = edge case or contract hygiene; Info = observation.

### G1 - Medium - Running out of tries is silent (no notification, no chat surface)

- Evidence: `engine-kit.ts:20-22` notifies only `blocked:*`; exhaustion and deadline use `move` (`engine-run.ts:70-71`); `notifyBlocked` only builds the blocked copy (`bridges/goals.ts:40-47`); chat goal UI was cut (`development/goals-report-2026-12-10.md:8-11`).
- Impact: "keep going until done" ends without telling the person. A chat goal that exhausts is only discoverable by asking `goal.get`.
- Fix plan:
  1. (XS) Route exhaustion and deadline through the notification path: in `engine-run.ts:70-71` call `stop(goal, 'exhausted', reason)` instead of `move`, and in `engine-kit.ts:20-22` let `stop` notify for `exhausted` as well as `blocked:*` (never for `met`/`cancelled`).
  2. (XS) In `bridges/goals.ts:notifyBlocked`, give exhausted/deadline their own title/body ("Out of tries. Open the goal to add tries.") and keep the blocked copy.
  3. (S) Engine test with a `notify` spy: exhaust a 2-try goal and assert one `exhausted` notification; assert none for `met`.

### G2 - Medium - A goal does not re-evaluate after the approval it was waiting on

- Evidence: `decide` blocks on a pending task review (`engine-run.ts:59-65`, `bridges/goals.ts:55`). After the person approves, the review flow launches a new run (`features/tasks/src/tools/runner.ts:120-160`). When that run settles, `settled` ignores the goal because `awaiting` returns false for `blocked` (`engine-chat.ts:32-36`). Nothing resumes the goal automatically; the person must click "One more try" (`GoalStatus.tsx:49-51`) or the AI must call `goal.resume`.
- Impact: the goal stays `blocked:approval` even though the person already approved and the run may have finished the work. The retry budget is not spent, but the loop is stalled.
- Fix plan:
  1. (S) In `settled`, when the goal is `blocked:approval`, `ports.pendingApproval(subject)` is now null and no task attempt is running, call `runner.evaluate(goal.id, { attemptNo: last.attemptNo })` instead of returning.
  2. (S) Engine test: blocked on approval, clear the pending approval, settle again -> checks run; passing -> `met`, failing -> next try or `exhausted`.
  3. (XS) Keep `blocked:needs-person` and `blocked:no-window` manual (do not auto-release them).

### G3 - Medium - A continuation that fails to launch still spends a try

- Evidence: `reserveNext` increments `attemptsUsed` in the reservation transaction (`engine-run.ts:51-58`) before `launchContinuation` runs. If the launch throws (no engine, task runner not ready: `bridges/goals.ts:60-65`, `features/tasks/src/tools/runner.ts:163-170`), the catch finishes the attempt as `launch-failed` and blocks `needs-person` (`engine-run.ts:46-49`), leaving the budget spent.
- Impact: a transient launch failure burns a try and blocks the goal.
- Fix plan:
  1. (S) Add a store write that finishes the attempt and refunds `attemptsUsed` in one transaction (compare-and-set on revision), reusing the failed attempt's occupied number for the retry rather than inserting it again (`(goal_id, attempt_no)` is the primary key, `migration.ts:24`), or count `attemptsUsed` from attempts that actually launched.
  2. (S) In the launch catch (`engine-run.ts:46-49`), refund the reservation before stopping `blocked:needs-person`.
  3. (S) Engine test: `launch.task` throws -> `attemptsUsed` unchanged, state `blocked`, reason `blocked:needs-person`.
- Needs owner decision: if a dispatched-but-failed try should count, document it instead; today nothing says so.

### G4 - Low - A crash mid-try leaves the goal `active` forever

- Evidence: `recover()` handles only `checking` and `continuing` (`engine-chat.ts:52-56`). `active` is live (`store.ts:6`) and occupies the unique slot (`migration.ts:19-20`). `resume` refuses `active` (`engine-life.ts:14`). `afterRun` is skipped on shutdown (`features/tasks/src/tools/runner.ts:66`), so closing the app mid-run never settles the goal.
- Impact: after a restart the task page keeps saying "Working on it" (`GoalStatus.tsx:8`); the only way out is cancel and set a new goal.
- Fix plan:
  1. (S) In `recover`, for `active` goals whose last attempt is unfinished and whose subject has no running attempt, evaluate the attempt (or resume it).
  2. (S) Engine test: active goal, unfinished attempt, no running attempt -> recover evaluates and either relaunches, blocks or marks met.

### G5 - Low - A restart can expire a chat continuation before the window claims it

- Evidence: expiry uses `now - reservedAt >= windowWaitMs` (`engine-chat.ts:21-31`), the timer ticks every 5 s (`bridges/goals.ts:12,80-81`), and the renderer claims only when the chat pane is idle (`features/chat/src/react/ChatQueue.tsx:22-32`). After a restart an old `reservedAt` is already over 60 s, so the first tick blocks the goal before a busy/loading pane can claim it.
- Fix plan:
  1. (S) On `recover`, refresh unclaimed chat reservations to `now` (a small store write), so the window gets a full wait after a restart.
  2. (S) Engine test: old reservation -> recover -> expireUnclaimed does not block; after `windowWaitMs` it does.

### G6 - Low - `goal.list`'s cap can hide a chat's goal from the follow-up claimer

- Evidence: `goalFollowUp.next` lists at most 50 `continuing` chat goals and then searches by subject in memory (`apps/desktop/src/renderer/composition/goal-follow-up.ts:6-8`); `goalListInput.limit` is capped at 50 (`task-goals.ts:47`); the list is ordered by `updated_at` (`store.ts:42`).
- Impact: with more than 50 continuing chat goals, an older chat never gets its follow-up and stops as `blocked:no-window` 60 s later.
- Fix plan:
  1. (XS) Read the goal with `goal.get` by subject and claim only when its state is `continuing` (it is live then), or add an optional subject filter to `goal.list`.
  2. (S) Renderer or behavior test with 51 goals where the target is the oldest.

### G7 - Low - `pendingApproval` can throw and strand the goal in `checking`

- Evidence: `evaluate` moves the goal to `checking` (`engine-run.ts:86-89`) and then `decide` calls `ports.pendingApproval` (`engine-run.ts:61`). The bridge implements it as `tasks.detail(...).execution?.review` with no guard (`bridges/goals.ts:55`), while `subjectExists` deliberately wraps `detail` in try/catch because it can throw (`bridges/goals.ts:14-16`; `features/tasks/src/adapters/tasks/records.ts:52-55` throws for an unavailable task). The error is caught at the bridge (`bridges/goals.ts:84-85`) but the goal stays `checking` until a restart recovers it.
- Fix plan:
  1. (XS) Guard `pendingApproval` (and `runningTaskAttempt`) in the bridge; on error return null or `uncertain-write` and report.
  2. (XS) Optionally have `evaluate` move to `blocked:check-unavailable` if `decide` throws.
  3. (S) Engine test with a throwing `pendingApproval`.

### G8 - Low - Two stop reasons have no producer

- Evidence: `blocked:uncertain-write` and `blocked:plugin-disabled` are in the contract (`task-goals.ts:39-40`) and have UI copy (`GoalStatus.tsx:12`), but the bridge can only return `approval` or null (`bridges/goals.ts:55`), and nothing produces `plugin-disabled`. `blocked:uncertain-write` is only reachable if a port returns it (`engine-run.ts:62`).
- Fix plan:
  1. (XS) Either remove both from the contract and the UI until they have producers, or
  2. (S) implement `plugin-disabled` when the task's needed plugin/engine is off and `uncertain-write` when a write may have half-finished (needs task data).
- Needs owner decision on which.

### G9 - Low - The deadline is advisory only

- Evidence: `deadline` is stored (`task-goals.ts:31`, `store.ts:24`) but evaluated only inside `decide` (`engine-run.ts:70`), which runs only after a check evaluation. No timer watches it; a goal parked in `blocked` or `continuing` outlives its deadline. `goal.set`'s description also does not mention `deadline` (`tools/goals.ts:50-53`).
- Fix plan:
  1. (S) Sweep deadlines in the existing 5 s bridge timer (or in `expireUnclaimed`) and move expired goals to `exhausted`/`deadline` with the G1 notification.
  2. (XS) Mention `deadline` in the `goal.set` description.
  3. (S) Engine test for a parked goal past its deadline.

### G10 - Low - Live-goal lookups ignore scope while the unique index includes it

- Evidence: `store.live`/`latest` query by subject only (`store.ts:38,46`); the live unique index is `(scope_id, subject_kind, subject_id)` (`migration.ts:19-20`). Scopes differ per chat (`apps/desktop/src/main/chat-ipc.ts:108` sets `libraryChatId`) vs the task page's `desktop` scope (`apps/desktop/src/main/commands/service.ts:18`).
- Impact: `replaceable()` already looks up the live goal by subject across scopes (`store.live` has no scope filter; `engine-life.ts:21-26`), so a second chat or the task page cannot run a simultaneous goal on the same task: `set` is refused until it passes the first goal's revision, which cancels it. The mismatch is that the unique index includes `scope_id` (`migration.ts:19-20`) and `latest` also ignores scope, so the schema would allow one goal per scope while the lookups enforce one per subject; if per-scope goals are intended, `set` wrongly blocks or replaces another scope's goal.
- Fix plan:
  1. (XS) Decide the intent: one goal per subject globally, or one per scope.
  2. (S) If global: change the index to the subject only (migration) and keep lookups as they are.
  3. (S) If per scope: pass scope into `live`/`latest`/`replaceable`/`cancel` and filter the queries.

### G11 - Info - Manual `goal.check` can write evidence under an attempt that has not run

- Evidence: `check` uses `latestNo` (`engine-run.ts:96-103`), which may be a reserved continuation (`engine-kit.ts:14`, `store.ts:40`), and it never calls `finishAttempt`. It can also mark the goal `met` while that reserved attempt stays unfinished. Its `isLive` test uses the pre-run snapshot, but the revision compare-and-set in `move` prevents a wrong write.
- Impact: mostly cosmetic (a stale attempt row and an overwritten `lastResult`); the next real evaluation upserts the same keys.
- Fix plan:
  1. (XS) If the latest attempt is unfinished when `goal.check` runs, evaluate against the previous finished attempt, or finish the attempt when the check marks the goal met.
  2. (S) Engine test for `goal.check` during `continuing`.

### G12 - Info - Goals are not cleaned up when their subject task is trashed or purged

- Evidence: no foreign key or cleanup in the goals schema (`migration.ts:12-30`); `task.delete` moves a task to Trash (`features/tasks/src/tools/records.ts:36-42`), after which `tasks.detail` throws (`features/tasks/src/adapters/tasks/records.ts:52-55`); the goal stays live and occupies the unique slot.
- Fix plan:
  1. (XS) Decide: keep goals across trash/restore (then make every task read tolerant, see G7), or cancel live goals on trash and delete them on purge.
  2. (S) Implement the chosen cleanup in the trash/task wiring and add a test.

## What is already covered by tests

- `features/tasks/src/adapters/goals/engine.test.ts`: exhaustion and resume (`31-43`), duplicate wakeups (`45-51`), restart resume of a reserved attempt (`53-68`), stale evidence (`70-79`), pending approval (`81-91`), unavailable and timed-out checks (`93-103`), non-read checks refused (`105-110`), deadline (`112-118`), one live goal per subject (`120-128`), chat claim and no-window (`130-145`), creator scope for command checks (`147-153`), user-confirms (`155-162`), reserved goal running flag (`164-173`), resume preparation before approval (`175-193`).
- `store.test.ts`: unique live goal, compare-and-set revision, unique attempts, claim once, evidence clipping.
- `tools/goals.test.ts`: every goal command parses its authored example and has the intended approval risk.
- `development/tool-coverage/behavior-goals.test.mjs:92-149`: real desktop fixture for `goal.checkKinds/set/get/list/check`, cancel/resume refusals and `goal.markDone` through the approval card.
- Not covered: notifications (no test asserts `notify`), launch-failure refund, re-evaluation after approval, crash recovery of `active`, restart/window expiry, list pagination, scope lookups.

## Suggested order

1. G2 (re-evaluate after approval) and G1 (notify on exhaustion) - the two that make the loop feel "keeps going until done".
2. G3 (refund a failed launch) and G4 (recover `active`).
3. G5, G6, G7, G9 - small, independent.
4. G8, G10, G11, G12 - require an owner decision or are cosmetic.

## Could not verify

- No suites, builds or type checks were run (owner rule), so nothing here is confirmed by execution; every claim is from reading the current checkout.
- The renderer claim timing in G5 depends on the chat pane's readiness at startup, which I did not exercise.
- Whether a trashed task's row still exists for `tasks.detail` depends on the Trash service; G7/G12 cite the throwing path in `records.get` and the unguarded call.

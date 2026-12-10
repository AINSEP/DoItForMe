# PR 16 CI fix, round 3

Fixed task writes and the batch-approval fixture, moved the PDF approval DOM test into the workspace that already declares `jsdom`, and split the over-limit Desktop functions. No dependency, lockfile, lint allowance, or Jini changes.

## 5 Whys

### To-do edit and undo (`task.update`)

1. The To-do behavior case reported a failure at `task.update`, before checking the amended record or undo (`development/tool-coverage/behavior-b.test.mjs:174`).
2. The command calls `tasks.update` and cannot return its record until the write succeeds (`features/tasks/src/tools/task-edits.ts:9–15`).
3. The service delegates that write to `bindTaskWrites`, which calls `records.update` before logging or returning the task (`features/tasks/src/adapters/tasks/service.ts:62–67`, `records.ts:136–146`).
4. At `ee274ecd`, `records.update` supplied nine positional arguments to an eight-placeholder statement. Its new `browserAccess` value was passed before `id`, but its SQL had no `browser_access` assignment (`git show ee274ecd:features/tasks/src/adapters/tasks/records.ts`, `createTaskRecords`).
5. The feature added the column in `schema.ts:42–44` and changed the positional bind list independently of the SQL. An ordinary edit, a reviewed status update, and undo all use that shared statement, so the mismatch did not require a browser setting change to trigger.

**Root + Layer** — App storage. The shared task UPDATE and its positional bind list drifted when browser access was added. Persist the new column and bind all UPDATE parameters by name, including the target ID.

### Reviewed job status (`task.confirmStatus`)

1. The job behavior case reported a failure at `task.confirmStatus`, which it calls with `follow-up` after reviewing a draft (`behavior-b.test.mjs:227–266`).
2. `follow-up` is a valid owner-reviewed Job Application status (`plugins/agent/apply-to-jobs/plugin.json:138–145`), unlike the status in the batch fixture below.
3. After approval, `task.confirmStatus.apply` calls `tasks.update` with `reviewedStatus: true` (`features/tasks/src/tools/task-edits.ts:26–36`). That changes the approval handling, not the persistence path.
4. The reviewed write reaches the same invalid eight-placeholder/nine-argument UPDATE as the ordinary task edit (`ee274ecd`, `createTaskRecords`).
5. The status operation and the new browser-access operation share the task-record update contract, and the feature changed only the binding side of that contract.

**Root + Layer** — App storage. Same UPDATE/binding drift as the To-do edit. The fix is in the shared task adapter, with no change to the status approval rules.

### Saved browser access (`work.setBrowserAccess`)

1. The browser-access behavior case reported a failure at `work.setBrowserAccess`. Its first write changes a saved task from the default to the owner's selected `none`, before creating a schedule (`behavior-b.test.mjs:593–619`).
2. The command sends `kind: 'task'` to `tasks.setBrowserAccess`. The schedule branch only runs for `kind: 'schedule'` (`features/tasks/src/tools/browser-access.ts:33–44`).
3. `setBrowserAccess` builds the next task and calls `records.update` before emitting its activity log (`features/tasks/src/adapters/tasks/records.ts:119–125`).
4. The same invalid bind list pointed at an UPDATE that neither included `browser_access` nor accepted the extra value (`ee274ecd`, `createTaskRecords`).
5. Adding the migration and projecting the setting in reads did not complete the write contract for the very operation that changes the setting (`schema.ts:42–44`, `records.ts:14,42–43,61–64`).

**Root + Layer** — App storage. Same shared UPDATE defect. The existing schedule assertions remain intact, with no schedule code change.

### Batch approval for an exact task status (`DIFM_INPUT`)

1. The batch behavior case reported `DIFM_INPUT` when it called `task.confirmStatus` with the checked target (`behavior-b.test.mjs:572–591`).
2. The command validates that the status appears in `humanStatuses` before approval can apply and rejects anything else (`features/tasks/src/tools/task-edits.ts:17–28`).
3. The fixture used `waiting-on-you`. The actual Job Application type protects `submitted`, `follow-up`, and `done` (`plugins/agent/apply-to-jobs/plugin.json:138–145`).
4. The plan command intentionally records decisions for exact targets and doesn't execute or validate each command's domain transition (`apps/desktop/src/main/desktop-chat-main.ts`, `registerBatchReview`). A successful selection therefore didn't make the ineligible status valid.
5. The fixture's hard-coded transition didn't match the task type's approval contract, so it never exercised the selected/unselected grants on an eligible operation.

**Root + Layer** — App test fixture. Use the protected `follow-up` status for both targets. Assert the selected task's persisted status and that the unchecked counterpart fails with `DIFM_APPROVAL`, retains `new`, and doesn't get a second card.

### Feature package conformance (`jsdom`)

1. `gates` rejected the `jsdom` import in `features/chat/src/adapters/chat-choice.test.ts`.
2. The conformance checker allows test-only imports only when the importing workspace declares them (`development/scripts/check-feature-packages.mjs:17–25`).
3. Chat doesn't declare `jsdom`. A root-level dependency can still resolve locally, which explains why a working local test didn't prove ownership (`package.json`, `features/chat/package.json`).
4. The new test from the branch exercised the DOM produced by the PDF signing/chat integration and brought its DOM dependency into a module-level Chat suite.
5. The DOM fixture sat outside the package boundary that owns the dependency. Desktop already declares the repo's `jsdom` and its types (`apps/desktop/package.json:33,124`) and imports the Chat adapter through its public package entry point.

**Root + Layer** — App test ownership. Move only the integration test to Desktop. Preserve its assertions about the visible approval, the raw disclosure subtree, and cancellation. No manifest or lockfile change is needed.

### Desktop function metrics

1. The supplied lint run reproduced seven errors across six Desktop files at HEAD (measurements below).
2. Each crossing came from new browser access logic being added inside a function already doing related but separate work (`git diff origin/main...ee274ecd` on these paths).
3. Confirmation eligibility and its UI, background admission and foreground admission, and browser planning and presentation have distinct inputs and outcomes. Keeping these together charged their branches or lines to one function (see the extracted boundaries below).
4. The nearest existing functions were the integration points, but their strict 10/50 budgets were already narrow. The pre-fix measurements show that adding in place crossed those limits.
5. The Desktop host has hard function ceilings for these files (`development/scripts/lib/guard-lint.mjs`, `oldMetricScope`), with no matching allowance to apply. The structure needed focused helpers, not an allowance change.

**Root + Layer** — App composition. Separate access decisions, card construction, transport selection and tool filtering from the existing orchestration while preserving decision order and behavior.

| Pre-fix location | Measured | Extracted responsibility |
| --- | ---: | --- |
| `ainsep/service.ts:61` | complexity 17 | Card construction and the pending/settled approval lifecycle, separate from admission |
| `commands/service.ts:34` | complexity 12 | Browser access choice projection on the approval card |
| `commands/mcp.ts:74` | complexity 17 | Background tab admission and foreground command rules, preserving restricted-run precedence |
| `desktop-agent-turn-policy.ts:325,349` | 52 lines, plan complexity 16 | Mediated background browser selection and run guidance |
| `desktop-browser-policy.ts:66` | complexity 15 | Unattended-run browser guidance, preserving fixture precedence |
| `desktop-chat-main.ts:142` | 52 lines | Run-scoped tool filtering, separate from catalog and executor binding |

## Verification

- `node --test --test-name-pattern=… development/tool-coverage/behavior-b.test.mjs` selected all four named cases. The fixture failed in setup with `listen EPERM` at `127.0.0.1`. The escalation request for that isolated run failed before execution. There was no per-call diagnostic log, so the SQL diagnosis is from the pre-fix statement and its callers, not a locally observed browser failure. The four behavior cases still need CI verification on a fresh build.
- Ran the relocated Desktop PDF approval test with Node and `tsx` (1 passed). Ran the original Chat choice file separately (4 passed).
- Oxlint with the supplied config reported zero errors on the nine changed TypeScript files. It retained the pre-existing unused `fastApiId` warning. A run including the behavior MJS also reported existing metrics in unrelated callbacks outside the repo's metrics scope for that file. The changed batch case wasn't flagged. No lint allowance changed.
- Desktop `tsconfig.host-source.json` passed `tsgo --noEmit`. Chat and Tasks reported only the allowed CSS side-effect import diagnostic TS2882, six in Chat and eight in Tasks. Ran the locally cached Oxlint and tsgo binaries because the npm cache could not resolve an offline `npx` request.
- Offline dependency resolution could not complete with the available metadata. The resulting fix has no dependency or lockfile changes.
- No full gates, full suite, or push. The approval request for the external Tovu bug-inbox write failed before execution. The 5 Whys and Root + Layer are recorded above.

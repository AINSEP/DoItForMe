## Job 3 · Durable task runner

### What shipped

- `@difm/tasks` owns the ordered step lifecycle, fenced attempts and step versions, exact human review, evidence, and redacted action receipts. Its additive SQLite schema uses `app.db`. Recovery marks active attempts interrupted and unsettled receipts unknown. A fresh attempt starts only after a user action.
- A task run uses the engine and model selected in the assistant picker. The Jini host supplies the task type, fields, effective plugin skills, and task-scoped tools. Open steps and the approved draft snapshot control progression. Agent turns time out after 10 minutes. A successful engine exit without a recorded step outcome leaves the step incomplete.
- Work → Inbox opens a durable review with Approve and continue, Reject, and Edit and continue. Review binds the task, step, playbook revision and draft contents for 24 hours. Dispatch checks the same binding and consumes it once. Apply to Jobs stops at the final human handoff. The owner records confirmed submission and evidence in the existing task editor.
- Task tools save text drafts and evidence on the task. Available external MCP tools need a current read grant and an explicit read-only annotation. Receipts hold an opaque target digest and coarse outcome. Task runs admit external reads only.

### Files and commits

- `packages/tasks/` contains the public API, workflow policy, ports, and SQLite adapter.
- `apps/desktop/src/main/task-runner-*.ts` and `apps/desktop/src/contracts/task-execution.ts` wire the engine, IPC, plugin context, current grants, and artifact and evidence storage.
- `apps/desktop/src/renderer/pages/task-runner/` provides Run and Inbox review controls. Apply to Jobs 1.1.0 adds a Posting text field and evidence checks for Screening and application drafts.
- `1d63a9e` · Build durable task execution and scoped agent runs
- `17ae7bd` · Expose task runs and reviews in Work

### Try it

1. Select a signed-in Codex or Claude CLI in the assistant picker. Open **Agent Plugins → Add a plugin → Review bundled plugin**. Install or update **Apply to Jobs**, then enable it under **Installed**.
2. In **Tasks → Job Applications**, add confirmed candidate facts through **Reference data**. Open a task with a real posting. Paste the relevant text into **Posting text**, or use a source URL with a supported, read-granted MCP tool.
3. Click **Run**. Open the task under **Work → Inbox** when it asks for review, and expand the drafts under **Artifacts**. Try **Edit and continue** to revise a draft, or **Approve and continue** to accept it as shown. **Reject** stops the attempt and preserves its drafts.
4. Close and reopen the app with a task waiting for review. The decision should still be available. For interruption recovery, close the app during an active run and reopen that task. The detail should report **Run interrupted** and offer **Run again**.
5. When the task reaches **Ready for you to submit**, finish any protected steps yourself. If you submit, use **Edit task** to record **Submitted (confirmed)** and enter confirmation evidence.

### Gaps and verification

- Codex and Claude are the supported task engines because their current desktop bindings have scoped tool policies. A URL-only task needs an admitted read tool or pasted posting text. The runner has local text artifacts, and this worktree's Library surface handles PDFs.
- The runner processes one ordered playbook per task and checks required draft kinds. Cross-task dependencies, scheduled execution, and destination reconciliation are outside this job.
- Root `npm run gates`, `npm run typecheck`, and `npm run build` passed. The task package's typecheck and build ran through the desktop scripts. Verification was limited to those commands under the overnight rules.

### Jini requests

- Publish the fenced task lifecycle, SQLite migration, and typed evidence checks with host-injected task and artifact ports.
- Add durable approval proposals with a transaction that can redeem an exact plan and reserve its receipt together. Let effect adapters reconcile unknown outcomes by a stable destination key.
- Apply per-run tool visibility to the assistant catalog as well as startup tools. Publish isolation capabilities for additional engines so desktop can admit them to task runs.

# Hermes Agent code walkthrough for DIFM

Hermes is a Python agent with several front doors. The CLI can call it directly. The gateway routes messages to the right session and sends replies back. The main loop gives a model a prompt, runs any tools it asks for, and repeats until it has an answer or must stop. Memory supplies short facts. Skills supply instructions for how to do a job. Plugins add tools, hooks, providers, or UI. Cron starts work when it is due and can run a script without a model. Chat history and Kanban work have separate stores. DIFM can borrow these boundaries while keeping its Electron and TypeScript host and its own engines.

```text
CLI / Desktop / chat -> direct call or gateway -> agent loop <-> model
                                                     |
memory + skill index ---------------------> prompt ->|
plugins ----------------------------------> tools <->|
                                                     +--> session history
Kanban DB -> dispatcher -> worker ------------------>|
cron clock -> due job -> agent loop OR script -> saved result -> delivery
```

Start with `website/docs/developer-guide/architecture.md`. It shows the main pieces and the three paths into the system. The sections below follow the local checkout when a guide leaves out a branch.

All `file:line` references are relative to the Hermes checkout unless marked Jini. The **Files to read** lists are source files. Each **Docs** note points to pages inside the Hermes checkout. The DIFM table names are proposals unless labeled as existing Jini tables. `app.db` owns work and permissions. `chats.db` owns conversations and engine run history. Shared IDs link them without a cross-database transaction.

## 1. Durable task state and dependencies

### What it does

Hermes saves work as cards that outlive a chat or process. One card can wait for another. A worker claims a card and leaves a result that the next worker can use.

### How it works, step by step

1. **Open the board.** `hermes_cli/kanban_db_connect.py:715` opens the board's SQLite file. It sets up write-ahead logging and checks for missing or damaged data (`:632`, `:762`). On first open, it creates or updates the schema under a lock (`:774`). The schema keeps the card, its links, and its attempts separate (`hermes_cli/kanban_db.py:778`, `:881`, `:911`).

   ```python
   def _init_if_needed(conn: sqlite3.Connection) -> None:
       # Idempotent; runs under _INIT_LOCK so same-process dispatcher
       # threads can't race the ALTER TABLE pass with stale PRAGMA snapshots.
       if resolved not in _INITIALIZED_PATHS:
           conn.executescript(_kb.SCHEMA_SQL)
           _migrate_add_optional_columns(conn)
           _INITIALIZED_PATHS.add(resolved)
   ```

2. **Link cards.** `link_tasks` rejects self-links, missing cards, and loops in the dependency chain. It normally refuses to add a dependency to a running child. If a ready child gets a new unfinished parent, it moves back to `todo` (`hermes_cli/kanban_db.py:1493`, `:1524`).

   ```python
   if _would_cycle(conn, parent_id, child_id):
       raise ValueError(f"linking {parent_id} -> {child_id} would create a cycle")
   _link(conn, parent_id, child_id)
   ```

3. **Pick work, then claim it.** `dispatch_once` takes a lock for the board. The tick looks for dead or expired workers, then promotes eligible cards. The dispatcher claims a ready card before it starts a worker. The claim checks the parents again and opens a run in the same write transaction (`hermes_cli/kanban_db_dispatch.py:1981`, `:2190`, `:2126`, `:2152`; `hermes_cli/kanban_db.py:2130`).

   ```python
   run_id = _claim_and_open_run(conn, task_id, "ready", lock, expires, now, expect_assignee=expect_assignee)
   if run_id is None:
       return None
   claimed = get_task(conn, task_id)
   ```

4. **Close the right attempt.** The `kanban_complete` tool passes a summary, result, and metadata, plus the worker's run ID (`tools/kanban_tools.py:746`, `:769`). `complete_task` checks evidence and parents, then matches the current run before it marks the card done. It closes the run and records an event. After the write commits, it checks which children can start (`hermes_cli/kanban_db.py:2599`, `:2666`, `:2698`).

   ```python
   if expected_run_id is not None:
       sql += " AND current_run_id = ?"
       params = (*params, int(expected_run_id))
   if conn.execute(sql, params).rowcount != 1:
       return False
   ```

### Files to read, in order

1. `hermes_cli/kanban_db_connect.py`
2. `hermes_cli/kanban_db.py`
3. `hermes_cli/kanban_db_dispatch.py`
4. `tools/kanban_tools.py`

**Docs** — `website/docs/developer-guide/gateway-internals.md` explains how Kanban fits into gateway admission. The state rules are in `website/docs/user-guide/features/kanban.md` and `cron/AGENTS.md`.

### The clever bit / the gotcha

The scheduler saying “ready” is a hint. The claim is the decision. Checking again inside the write prevents two workers from owning the same attempt. Hermes also treats `archived` as enough to satisfy a dependency. DIFM should decide whether cancellation really lets dependent work proceed.

### How DIFM would do it

Build a small task store with `Jini/packages/db/src/kernel/` for storage and `Jini/packages/artifacts/src/store.ts` for the artifact contract. The artifact contract is not the task store. In `app.db`, use `tasks`, `task_dependencies`, `task_attempts`, and `task_artifacts`. Keep file bytes in the artifact directory. For a video, show “Draft application” waiting on “Review listing,” then show a late first attempt refused after a second attempt takes over.

## 2. Scheduled, model-free job discovery

### What it does

Hermes can run a job on a clock. In one mode, the script is the entire job. A script that finds nothing can finish quietly.

### How it works, step by step

1. **Save the schedule and the work.** The creation tool refuses `no_agent=True` without a script (`tools/cronjob_tools.py:676`, `:682`, `:728`). `create_job` checks the schedule and the combination of job modes. It saves the script, schedule, and first due time in the profile's `cron/jobs.json` (`cron/jobs.py:1775`, `:1842`, `:1872`, `:1914`).

   ```python
   _validate_job_mode_invariants(f["monitor_script"], f["monitor_url"], f["no_agent"], f["script"])
   validate_schedule_knobs(parsed_schedule, f["timezone"], f["grace_minutes"])
   prompt_text = _coerce_job_text(prompt).strip()
   if not prompt_text and not f["script"] and not normalized_skills:
       raise ValueError(EMPTY_PAYLOAD_ERROR)
   ```

2. **Find one due occurrence.** `tick` reads due jobs and advances recurring schedules before dispatch (`cron/scheduler_tick.py:140`, `:168`). It submits work through a guard. When a worker starts, `_process_due_job` attempts a durable fire claim, rather than letting a lease go stale while the job waits in line (`cron/scheduler_tick.py:183`; `cron/scheduler.py:4163`).

   ```python
   for job in due_jobs:
       fut = _sched._submit_with_guard(job, pool, _process_job)
       if fut is None:
           continue
       _all_futures.append(fut)
   ```

3. **Skip the agent.** The `no_agent` branch runs before the scheduler imports the agent or opens the run's conversation store (`cron/scheduler.py:2212`). `_run_no_agent_job` runs the script through a wrapper that can keep a one-shot claim alive (`cron/scheduler.py:1490`; `cron/scheduler_script.py:572`). Empty output or a `wakeAgent=false` signal means quiet success. Failed scripts produce an error result (`cron/scheduler.py:1499`).

   ```python
   if job.get("no_agent"):
       return _run_no_agent_job(job, job_id, job_name, cancel_event), None
   ```

4. **Run the script with a deadline.** `_run_job_script` checks policy, resolves a script path, and launches a child with its own working directory. It captures output, stops the process tree on timeout or cancel, and redacts output before returning it. The exit code tells the caller whether the run succeeded (`cron/scheduler_script.py:446`, `:461`, `:505`, `:512`, `:534`).

   ```python
   proc = subprocess.Popen(
       argv, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
       cwd=workdir or str(path.parent), env=env, **popen_kwargs)
   deadline = time.monotonic() + script_timeout
   ```

### Files to read, in order

1. `tools/cronjob_tools.py`
2. `cron/jobs.py`
3. `cron/scheduler_tick.py`
4. `cron/scheduler.py`
5. `cron/scheduler_script.py`

**Docs** — `website/docs/developer-guide/cron-internals.md` covers schedules, due scans, and script execution. `website/docs/user-guide/features/cron.md` explains script-only mode.

### The clever bit / the gotcha

“No change” is a success, not a failure or an excuse to call the model. Advancing the schedule before dispatch reduces duplicate runs, but it does not guarantee that every occurrence will finish. Make missing and interrupted runs visible.

### How DIFM would do it

Reuse `Jini/packages/daemon/src/routines/durable-scheduler.ts` and `routine-store.sqlite.ts` in the same directory. The SQLite store checks the scheduler lease and claims a due slot inside a transaction. Keep its existing `jini_routines`, `jini_routine_runs`, and `jini_routine_leases` tables in `app.db`. Add a typed TypeScript listing poll, not a free-form shell script. Deduplicate by stable listing ID, not by run time. Keep listing records in the Jobs plugin's store, per the DIFM plan. Write a chat message only if someone asks to see results there.

## 3. Approval for an external action

### What it does

Hermes can stop a flagged tool call and put a question in the app. The person's answer goes back to the waiting call. A denial or an unanswered prompt is not consent.

### How it works, step by step

1. **Decide whether to ask.** `_run_approval_gate` checks bypasses and already approved patterns before choosing the interactive or unattended path. Permanent hard blocks are a separate check by the caller. In a gateway session that needs a decision, `_ask_human` redacts the display text and waits (`tools/approval.py:1226`, `:1250`, `:1294`, `:1109`).

   ```python
   if _yolo_active() or approval_context._get_approval_mode() == "off":
       return _approved()
   session_key = get_current_session_key()
   if is_approved(session_key, pattern_key):
       return _approved()
   ```

2. **Send an identified request.** The wait queue gives each new entry a request ID (`tools/approval_gateway_wait.py:38`, `:169`). The gateway bridges it into a server request. The reply resolves the matching queue entry. If the wait ends first, the queue can withdraw the UI request (`tui_gateway/server.py:692`, `:717`).

   ```python
   choice = str(result.get("choice") or "deny")
   _approval.resolve_gateway_approval(session_key, choice, resolve_all=bool(result.get("all")),
                                      request_id=request_id or None)
   ```

3. **Park it in the right chat.** The Desktop handler refuses stopped sessions and checks that folder or network requests name a real target. It stores the approval request ID separately from the server transport ID. A command approval marks the turn as needing input (`apps/desktop/src/app/session/hooks/use-message-stream/gateway-event/approval-request.ts:23`, `:43`, `:59`).

   ```ts
   rememberServerRequest(request)
   void receiveApprovalRequest(null, parked).catch(() => undefined)
   ```

4. **Answer a specific card.** `ApprovalQueue` keys its cards by request ID. `sendApproval` checks the card is still pending, sends the reply, and clears the card after the send succeeds. `answerApproval` replies to the original server request if it can. Otherwise it calls `approval.respond` with the session and approval request IDs (`apps/desktop/src/components/assistant-ui/tool/approval.tsx:188`, `:209`, `:348`; `apps/desktop/src/store/prompts.ts:512`; `tui_gateway/methods_prompt.py:1369`).

   ```tsx
   <CardStack
     getKey={request => request.requestId ?? 'legacy'}
     items={requests}
   ```

### Files to read, in order

1. `tools/approval.py`
2. `tools/approval_gateway_wait.py`
3. `tui_gateway/server.py`
4. `apps/desktop/src/app/session/hooks/use-message-stream/gateway-event/approval-request.ts`
5. `apps/desktop/src/components/assistant-ui/tool/approval.tsx`

**Docs** — `website/docs/developer-guide/tools-runtime.md` explains approval patterns. `website/docs/developer-guide/programmatic-integration.md` explains the gateway's request and reply. See also `website/docs/user-guide/security.md`.

### The clever bit / the gotcha

The UI shows a pending decision. It does not own permission. One request ID identifies the card, but a remembered approval for a command pattern is broader than one application. Do not reuse a broad pattern grant for a send or submit.

### How DIFM would do it

Use `Jini/packages/mcp/src/federation/tool-approvals.ts` for tool identity and remembered tool grants. Its fingerprint identifies tool behavior, not one set of application details. `Jini/packages/daemon/src/tool-executor-approval.ts` supplies a confirmation wait and response seam. Add one-use `app.db.action_approvals` keyed to the exact listing ID, application revision, recipient, operation, and approved payload digest. Give it an expiry and recheck it at dispatch. Record the redacted outcome in `app.db.action_receipts`. The first Jobs workflow only drafts and tracks. Use a fixture to show approval, and do not submit a live application.

## 4. Learn from a completed task

### What it does

Hermes can look back after a turn and find a lesson worth keeping. A separate reviewer can turn that lesson into an edit to a skill. A skill is a small playbook the agent can load next time.

### How it works, step by step

1. **Check whether a review is due.** `finalize_turn` calls `_mirror_turn_to_memory` with flags for memory and skills. The review needs a final response and must not be interrupted or suppressed. The host clones the nested message data before giving it to the reviewer, so the reviewer cannot change the live conversation just by editing its copy (`agent/turn_finalizer.py:621`, `:900`; `run_agent.py:789`, `:811`).

   ```python
   if (
       final_response
       and not interrupted
       and not getattr(agent, "skip_background_review", False)
       and (review_memory or review_skills)
   ):
   ```

2. **Start a restricted review.** Despite its name, `spawn_background_review_thread` returns a target function and the prompt. `run_agent.py` starts the actual thread. The fork caps its iterations and sets a list of tools allowed at dispatch. It can read supporting files and use `skill_manage`, but does not get ordinary shell or file-write calls by default (`agent/background_review.py:1224`, `:1296`, `:1309`, `:1483`; `run_agent.py:846`, `:860`).

   ```python
   st.review_agent, _rt, _routed = build_cache_parity_fork(
       agent, task_cfg, max_iterations=_REVIEW_MAX_ITERATIONS)
   st.review_agent._review_attended = explicit
   ```

3. **Put the proposed write through a gate.** `skill_manage` checks its background rules, then sends a flat edit through the write gate. With skill write approval on, Hermes saves the proposed operation and a short description in the pending store. It does not edit the playbook at that point (`tools/skill_manager_tool.py:675`, `:791`, `:801`; `tools/write_approval.py:77`, `:204`).

   ```python
   payload, gist = build_staging(wa)
   record = wa.stage_write(wa.SKILLS, payload, summary=gist, origin=wa.current_origin())
   return json.dumps({"success": True, "staged": True, "pending_id": record["id"],
                      "gist": gist, "message": decision.message}, ensure_ascii=False)
   ```

4. **Apply only after approval on the staged path.** `apply_skill_pending` calls the same write function without asking again. It retains the mandatory scan for a staged background edit. It resets the temporary bypass in `finally`, even if the write fails (`tools/skill_manager_tool.py:719`, `:819`).

   ```python
   token = _skill_gate_bypass.set(True)
   bg_token = _replaying_background_write.set(origin == BACKGROUND_REVIEW)
   try:
       return _skill_manage_from(payload)
   finally:
       _replaying_background_write.reset(bg_token)
       _skill_gate_bypass.reset(token)
   ```

### Files to read, in order

1. `agent/turn_finalizer.py`
2. `run_agent.py`
3. `agent/background_review.py`
4. `tools/skill_manager_tool.py`
5. `tools/write_approval.py`

**Docs** — `website/docs/developer-guide/creating-skills.md` explains what belongs in a playbook and what belongs in code. `website/docs/user-guide/features/skills.md` covers background review and pending changes.

### The clever bit / the gotcha

Keep the tool list shown to the model separate from the tools the reviewer may actually run. Hermes does this so it can reuse the main prompt's cached prefix. Also, a staged tool result can say `success: true` even though nothing went live. Skill approval is configurable in Hermes. Do not mistake the staging path for a guarantee that every Hermes edit needs approval.

### How DIFM would do it

Have the task host enqueue one limited review for a verified completion. Feed it the outcome and selected evidence, not every chat message. Use `Jini/packages/agent-plugins/src/lifecycle/skill-file-reader.ts` to read the current playbook, and `Jini/packages/artifacts/src/store.ts` if a readable draft needs a file. Add `app.db.playbook_proposals` with task ID, source artifact ID, base revision, proposed text or diff, and review status. Add `app.db.playbook_revisions` for approved local overlays. Reject a draft if its base revision has changed. Do not edit the installed skill or teach the next run until the owner accepts the draft.

## 5. Curated facts without bloated prompts

### What it does

Hermes carries a short set of useful facts into a conversation. It separates facts about the user from working notes. It does not need to paste old chats into every request.

### How it works, step by step

1. **Load the two files.** `MemoryStore` handles `MEMORY.md` and `USER.md`. Its default limits are 2,200 and 1,375 characters. It deduplicates entries and saves a sanitized snapshot for the prompt. A hand-edited file can exceed the limit. On load Hermes warns instead of discarding the user's entries (`tools/memory_tool_store.py:177`, `:188`, `:223`, `:247`).

   ```python
   entries = list(dict.fromkeys(self._read_file(path)))
   self._set_entries(target, entries)
   ```

2. **Route a write to apply, refuse, or stage.** `_gate_or_stage` asks the write policy before it changes the store. A staged destructive edit identifies the full entry the user will review, not just a phrase that might later match something else. Approval replay refuses a destructive record without that pin. The unattended reviewer gets a separate rule that stages patch or remove even when ordinary approval is off (`tools/memory_tool.py:64`, `:84`, `:179`, `:353`).

   ```python
   if (unmatched := _pin_matched_entries(store, payload)) is not None:
       return unmatched
   FAILURE_CLASS.set("staged")
   record = wa.stage_write(wa.MEMORY, payload, summary=f"{summary}: {detail[:120]}", origin=wa.current_origin())
   ```

3. **Use a snapshot in the prompt.** `_memory_parts` adds the enabled blocks. `format_for_system_prompt` returns the stored snapshot, not the current file. A change can persist now without changing the start of each model request. A prompt rebuild can pick up the change (`agent/system_prompt.py:548`; `tools/memory_tool_store.py:655`).

   ```python
   if agent._memory_store:
       for enabled, kind in ((agent._memory_enabled, "memory"), (agent._user_profile_enabled, "user")):
           block = agent._memory_store.format_for_system_prompt(kind) if enabled else None
           if block:
               parts.append(block)
   ```

4. **Nudge on a counter.** `_tick_memory_nudge` advances only if the interval is positive, the tool is present, and the store exists. On the due turn it resets the counter and returns `True`. That flag can trigger the post-turn review from topic 4. The counter does not write a fact by itself (`agent/turn_context.py:818`, `:1318`; `agent/turn_finalizer.py:900`).

   ```python
   agent._turns_since_memory += 1
   if agent._turns_since_memory >= agent._memory_nudge_interval:
       agent._turns_since_memory = 0
       return True
   ```

### Files to read, in order

1. `tools/memory_tool_store.py`
2. `tools/memory_tool.py`
3. `agent/system_prompt.py`
4. `agent/turn_context.py`

**Docs** — `website/docs/developer-guide/prompt-assembly.md` explains when the snapshot changes. `website/docs/developer-guide/memory-provider-plugin.md` explains why a plugin-backed memory system is a separate path. See `website/docs/user-guide/features/memory.md` for write modes.

### The clever bit / the gotcha

The live store and the text already sent to the model are different things. That keeps requests stable, but an accepted edit may not be visible in the current session. The character limits also govern normal writes more strictly than hand edits. DIFM can enforce its prompt budget at read time as well as at write time.

### How DIFM would do it

Use `Jini/packages/memory/src/extract-facts.ts` to propose facts. `Jini/packages/memory/src/note-store.ts` shows the Markdown design and `Jini/packages/memory/src/note-upsert.ts` validates note names and types. Neither supplies DIFM's SQLite store or a check for hidden instructions and sensitive values. Add those checks at the host write boundary. Use `app.db.memory_items`, `memory_items_fts`, and `memory_proposals`. Save source references and revisions. Build a bounded, read-only digest for each run. Put pinned facts first, then relevant and recent facts. Only accepted facts enter the digest. An edit or deletion takes effect in the next digest.

## 6. Retry delivery without rerunning the task

### What it does

Hermes saves the work separately from the notification about it. A gateway can pick up a waiting notification after a restart. It does not automatically resend one that might already have arrived.

### How it works, step by step

1. **Save the result before choosing how to send it.** `_save_compose_deliver` checks that the fire still owns the run, saves output, then composes the notice. It skips blank or silent notices. In the tracked agent path, it queues the notice directly and returns. Other paths, including ordinary model-free jobs, call `_deliver_result` inline (`cron/scheduler.py:3007`, `:3033`, `:3063`, `:3091`).

   ```python
   with fence.side_effect_fence() as owns_delivery:
       if not owns_delivery:
           raise _FireClaimLostDuringSideEffect
       queued = enqueue(execution_id, queued_job, deliver_content, for_failure=not d.success)
       # The queue owns this send even if subsequent bookkeeping fails.
       d.delivery_attempted = True
   ```

2. **Resolve the route.** `_deliver_result` finds the targets. A restart-safe external worker with no live adapters can hand its send back to a gateway through `enqueue_and_wait` when the execution ID matches and the target calls for that path. The gateway drain later calls `_deliver_result` with its live adapters. The queue is not part of every notification path (`cron/scheduler_delivery.py:1814`, `:1831`; `cron/scheduler.py:1361`).

   ```python
   external_execution = os.environ.get("_HERMES_CRON_EXTERNAL_WORKER", "")
   if (external_execution and adapters is None
           and external_execution == str(job.get("execution_id") or "")
           and any(target["platform"] not in (BOT_CHAT_PLATFORM, ROOM_PLATFORM) for target in targets)):
       from cron.delivery_queue import enqueue_and_wait
   ```

3. **Claim the send once.** `enqueue` inserts by execution ID and checks old terminal records kept as tombstones. `claim_next` changes a `pending` row to `delivering` before touching the transport. The drain records `delivered`, `suppressed`, or `failed`. If a sender died mid-send, recovery records `unknown` instead of making it pending again (`cron/delivery_queue.py:165`, `:228`, `:257`, `:284`, `:328`).

   ```sql
   UPDATE deliveries SET status='delivering', owner_process_id=?,
      owner_pid=?, owner_started_at=?
      WHERE execution_id=? AND status='pending'
   ```

4. **Write back the delivery result.** The drain and the scheduler's bookkeeping both call settlement. That covers either one finishing first. The execution row gets its own result. The job's latest summary only changes if the delivery belongs to that job's latest recorded attempt. An unknown send becomes a delivery failure in the ledger, with the reason kept as an error (`cron/delivery_outcome.py:24`, `:29`, `:79`; `cron/scheduler_bookkeeping.py:108`, `:128`).

   ```python
   settle_delivery_outcome(str(execution_id), terminal[0])
   _settle_job_record(str(job_id), str(execution_id), terminal[1])
   return True
   ```

### Files to read, in order

1. `cron/scheduler.py`
2. `cron/scheduler_delivery.py`
3. `cron/delivery_queue.py`
4. `cron/delivery_outcome.py`
5. `cron/scheduler_bookkeeping.py`

**Docs** — Read the queued-delivery and write-back sections of `website/docs/developer-guide/cron-internals.md`. They describe the at-most-once claim and the meaning of `unknown`.

### The clever bit / the gotcha

There are two outcomes to show. “Found five listings” and “could not notify you” can both be true. Hermes recovers a pending send, not an uncertain send. The title of this topic is the lesson for DIFM, not a claim that Hermes retries failed queue rows.

### How DIFM would do it

Use `Jini/packages/daemon/src/routines/durable-scheduler.ts` for a notification drain timer. Build the outbox in `app.db.notification_outbox`. Store the result or artifact ID, delivery target, unique delivery key, status, and attempt count. A row that never started can be tried later. Retry a known transient failure only when the transport can rule out a prior send or safely deduplicate it. Show unknown outcomes for review. None of these paths reruns the listing poll or replays an application submission.

## 7. Recall and search over chat history

### What it does

Hermes can find an old conversation by ID or by text. It returns small excerpts so the caller can decide what is worth opening. The desktop and the model use different entry points into the same stored history.

### How it works, step by step

1. **Index the messages.** The schema keeps the original rows in `messages`. `messages_fts` is a SQLite full-text index over a view. Triggers update the index as messages change. A second index can match short runs of adjacent characters, useful for searches that do not split neatly into words (`persistence/sqlite/_schema_ddl.py:197`, `:643`, `:651`, `:763`).

   ```sql
   CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
       content,
       tool_name,
       tool_calls,
       content='messages_fts_src',
       content_rowid='id'
   );
   ```

2. **Search inside the chosen scope.** `search_messages` builds an indexed match with filters and a limit, then joins the hit to the original row. It returns a snippet instead of the full message. Explicit tool-output searches can scan the original rows. If the index is stale or rebuilding, a bounded text scan can fill a gap (`persistence/sqlite/conversation/_store/search.py:458`, `:675`, `:735`, `:774`).

   ```python
   where = [f"{table} MATCH ?"]
   params: list = [match_query]
   _search_filter_clauses(where, params, **filters)
   params.extend([limit, offset])
   ```

3. **Give the agent a small recall tool.** `session_search` opens a reader if it needs one and dispatches by input. A query looks for matches. A session ID narrows the scope. An anchor message can open a window around that message. For general discovery the tool looks at user and assistant messages by default (`tools/session_search_tool.py:532`, `:948`, `:980`).

   ```python
   if sid and around_message_id is not None:
       return _scroll(persistence, sid, around_message_id, window, current_session_id)
   if sid and not has_query:
       return _read_scoped(persistence, sid, profile)
   ```

4. **Give Desktop its own search.** `useServerSessionSearch` waits briefly for typing to pause and sends the profile and query to the server. It ignores results when the effect is no longer current. The route checks session IDs first, then message hits, then titles if there is room. It groups splits made by context compression without merging genuine branches (`apps/desktop/src/app/chat/sidebar/use-server-session-search.ts:19`, `:36`; `apps/desktop/src/api/sessions.ts:453`; `hermes_cli/web_routers/sessions.py:314`, `:435`, `:453`, `:464`).

   ```ts
   void searchSessions(query, profile)
     .then(res => {
       if (!cancelled) {
         setServerMatches(res.results)
       }
     })
   ```

### Files to read, in order

1. `persistence/sqlite/_schema_ddl.py`
2. `persistence/sqlite/conversation/_store/search.py`
3. `tools/session_search_tool.py`
4. `hermes_cli/web_routers/sessions.py`
5. `apps/desktop/src/app/chat/sidebar/use-server-session-search.ts`

**Docs** — `website/docs/developer-guide/session-storage.md` describes the message schema and search. `website/docs/developer-guide/state-db-recovery.md` covers index failure and the fallback to original rows.

### The clever bit / the gotcha

An index can be rebuilt. A transcript cannot be rebuilt from a snippet. Keep the original message ID in each hit so the user can open the right spot. The UI's “all profiles” value drops the explicit profile in this hook. It does not prove that this one request searches every backend.

### How DIFM would do it

Reuse `Jini/packages/chat/src/store/sqlite/index.ts` and its `schema.ts`. The existing `ai_chats` and `ai_chat_messages` tables belong in `chats.db`. Add a host search method that checks scope first and opens exact thread or message references before doing text search. Add a derived `chats.db.ai_chat_messages_fts` for bounded snippets when exact references are not enough. Begin with user and assistant text. Keep unpublished tool output out of recall. Let the UI and the model share the host search method, with separate limits.

## 8. A plugin declares what it can do

### What it does

Hermes lets an extension say what it adds before the app loads it. The catalog describes what someone can install. The agent and desktop each have a separate way to turn a plugin on.

### How it works, step by step

1. **Describe one installable version.** `PluginCatalogEntry` records the repository, the exact commit, a maintainer, and what the plugin offers. The catalog's `version` is a display label. The commit is the pin that tells you which source you get (`hermes_cli/plugin_catalog.py:116`, `:127`, `:136`).

   ```python
   name: str                 # catalog key, [a-z0-9_-]{1,64}
   repo: str                 # https:// git URL
   sha: str                  # 40-hex pinned commit — mandatory
   description: str
   maintainer: str
   ```

2. **Decide what to load.** `PluginManager` discovers manifests in its active home and other allowed sources. It chooses the winner for each identity, gates it against configuration, then loads the survivors in dependency order. Safe mode skips discovery. Reloading can remove registrations from plugins that are no longer active (`hermes_cli/plugins.py:458`, `:480`, `:583`, `:603`).

   ```python
   winners = resolve_manifest_winners(manifests)
   to_load = {k: m for k, m in winners.items() if self._gate_manifest(m, disabled, enabled)}
   for lookup_key in resolve_plugin_load_order(to_load):
       manifest = to_load[lookup_key]
       self._warn_python_dependencies(manifest)
       self._validate_plugin_config_schema(manifest)
       self._load_plugin(manifest)
   ```

3. **Register through a controlled interface.** The Python loader has a separate path for portable plugins. In the regular in-process path it checks compatibility, gives the module a `PluginContext`, then calls its registration function. The loader publishes staged registrations only on a successful load (`hermes_cli/plugins_loader.py:591`, `:600`, `:613`, `:641`, `:651`).

   ```python
   if run_with_load_deadline(plugin_key, ctx, _import_and_register):
       self._attribute_registrations(loaded, plugin_key, registration_start)
       self._publish_staged_registrations(ctx)
       loaded.enabled = True
   ```

4. **Register desktop contributions separately.** The desktop SDK's `HermesPlugin` describes an ID, optional capabilities, and a `register` callback. The desktop context prefixes each contribution with its plugin ID and tracks cleanup. A sensitive action such as script execution in preview also checks its own capability (`apps/desktop/src/contrib/plugin.ts:195`, `:374`, `:388`; `apps/desktop/src/contrib/plugins.ts:67`).

   ```ts
   const source = `plugin:${pluginId}`
   const scope = (c: PluginContribution): Contribution => ({ ...c, id: `${pluginId}:${c.id}`, source })
   ```

### Files to read, in order

1. `hermes_cli/plugin_catalog.py`
2. `hermes_cli/plugins.py`
3. `hermes_cli/plugins_loader.py`
4. `apps/desktop/src/contrib/plugin.ts`
5. `apps/desktop/src/contrib/plugins.ts`

**Docs** — `website/docs/developer-guide/plugins/catalog-submission.md` covers the reviewed pin. `website/docs/developer-guide/plugins/index.md` covers runtime registration. `website/docs/developer-guide/desktop-plugin-sdk.md` covers the UI interface and its cleanup rules.

### The clever bit / the gotcha

A declaration describes intent. Registration makes a feature available. Permission still decides whether a specific call can run. Keep the three separate. Give each page and tool a stable identity so disabling a plugin removes its contributions without deleting its data.

### How DIFM would do it

Use `Jini/packages/plugin-catalog/catalog.json` for browsing metadata and `Jini/packages/agent-plugins/src/manifest.ts` plus `src/lifecycle/` in that package for portable skills and tool declarations. Use `Jini/packages/plugins/src/host/contributions.ts` for trusted app contributions. Give Apply to Jobs two faces. One adds the Jobs page and typed storage operations. The other supplies playbook guidance and admitted tools. Keep `app.db.plugin_catalog_cache`, `plugin_installs`, and `plugin_grants` separate. Per the DIFM plan, listing and application data live in the plugin-owned Jobs store, not in those app tables. Installing the plugin grants nothing by itself.

## 9. Bounded goals and recoverable follow-through

### What it does

Hermes can remember a goal and keep working after a reply. It can check whether work passed, stop when it runs out of turns, or pause when it needs help. The goal can survive a restart if its state was saved.

### How it works, step by step

1. **Write down what success means.** `GoalContract` can hold an outcome, a way to verify it, constraints, boundaries, and a stopping rule. The fields are optional. A goal can still be plain text (`hermes_cli/goals.py:287`, `:312`).

   ```python
   outcome: str = ""
   verification: str = ""
   constraints: str = ""
   boundaries: str = ""
   stop_when: str = ""
   ```

2. **Save a budget with the objective.** `GoalManager.set` sets the goal active and starts its turn count at zero. `_save` persists it as JSON in the session store's `state_meta` table under `goal:<session_id>`. A new manager loads it back. The save is best-effort if that store is down (`hermes_cli/goals.py:501`, `:622`, `:643`, `:1085`, `:1160`).

   ```python
   self._state = GoalState(
       goal=goal, status="active", turns_used=0, created_at=time.time(), last_turn_at=0.0,
       max_turns=int(max_turns) if max_turns else self.default_max_turns,
       contract=contract if contract is not None else GoalContract(),
   )
   return self._save()
   ```

3. **Run checks before asking a model to judge.** `evaluate_after_turn` does not spend another turn while the goal is parked waiting. Otherwise it counts the turn and checks configured gates first. `run_gate` runs a command with a deadline, then returns success, exit code, and a short tail of output. A failing check can request another turn or pause at the limit. If checks pass, the judge can report done, blocked, wait, or continue (`hermes_cli/goals.py:396`, `:1294`, `:1472`, `:1491`, `:1511`, `:1549`).

   ```python
   gate_decision = self._check_gates()
   if gate_decision is not None:
       if gate_decision.get("should_continue") and state.turns_used >= state.max_turns:
           return self._budget_pause(state, "gate_failed", gate_decision.get("reason", ""), note=" (a quality gate is still failing)")
       return gate_decision
   ```

4. **Hand off to a new turn.** The gateway evaluates the goal off its main event loop. A decision with a continuation can be admitted as local work or queued on a messaging adapter. On that adapter path, a real message already in line takes priority. A paused or completed goal supplies no next prompt (`gateway/run_goals.py:346`, `:372`, `:383`, `:391`, `:400`).

   ```python
   prompt = decision.get("continuation_prompt") or ""
   if not decision.get("should_continue") or not prompt or source is None:
       return
   ```

### Files to read, in order

1. `hermes_cli/goals.py`
2. `gateway/run_goals.py`
3. `gateway/session_automation.py`

**Docs** — `website/docs/user-guide/features/goals.md` explains contracts, budgets, and gates. `website/docs/developer-guide/gateway-internals.md` covers goal status reads and how the gateway admits work.

### The clever bit / the gotcha

A goal is data and a continuation is a new turn. “Blocked” is not “done.” Check facts you can prove before consulting a model judge. Hermes can keep going when a judge fails once. DIFM should never apply that rule to a missing approval or an unknown external write.

### How DIFM would do it

Build a task-level completion checker using `Jini/packages/db/src/kernel/` for saved state and `Jini/packages/daemon/src/routines/durable-scheduler.ts` for timed wakeups if needed. Keep the goal, success checks, budget, and stop reason in `app.db.task_goals`. Record each check and its evidence in `app.db.task_attempt_checks`. Use typed checks such as “the reviewed draft revision exists.” For an approval, stop in `waiting_for_approval` and let a fresh host decision resume the next step. Do not keep a model turn alive while the owner is away.

## 10. Keep engine failures separate from task state

### What it does

Hermes picks how to talk to the model, runs the turn, and reports how it ended. Browser connections can be replaced without replacing the conversation. A gateway session has its own identity and history.

### How it works, step by step

1. **Resolve the model route.** `resolve_runtime_provider` checks the requested provider, expands aliases, and takes the first valid option from a ladder of credentials and endpoints. It then applies any eligible Codex app-server override. `resolve_runtime_with_fallback` adds a separate fallback at setup time. These functions choose a runtime, not a task status (`hermes_cli/runtime_provider.py:1236`, `:1254`, `:1270`, `:1352`).

   ```python
   requested_alias = requested_provider
   requested_provider, explicit_base_url = expand_direct_api_alias(requested_provider, explicit_base_url)
   _raise_if_local_alias_missing_endpoint(requested_provider, explicit_base_url)
   runtime = next(r for r in _ladder_rungs(requested_provider, explicit_api_key, explicit_base_url, target_model) if r)
   ```

2. **Run and report the turn.** The loop calls the model through a retry and recovery path. On a usable reply, it either handles tool calls or finishes with text. The wrapper ends temporary routing in `finally`, then adds the turn boundary to the result. The failed-turn path can close the durable turn so a failed user input is not left looking active (`agent/conversation_loop.py:1588`, `:1783`, `:1793`, `:1873`, `:1883`, `:1934`).

   ```python
   result = export_current_turn_boundary(agent, result, user_message)
   if isinstance(result, dict):
       result["user_intervened"] = bool(getattr(agent, "_turn_user_intervened", False))
   _close_durable_failed_turn(agent, result)
   return result
   ```

3. **Replace a dead browser connection.** `get_session_info` uses a cache key that can include the task ID, profile, and a local-browser suffix. `_reuse_or_evict` returns a live connection or drops an expired or dead one. Creation checks for another caller winning the race and releases the unused connection. This is recovery of a browser resource, not proof that a prior click did or did not happen (`tools/browser_session.py:145`, `:317`, `:342`, `:356`).

   ```python
   reused = _reuse_or_evict(key)
   if reused is not None:
       return reused
   ```

4. **Recover the chat separately.** `SessionStore` maps the gateway's routing key to a session. Concurrent lookups for one key share one result. It can drop a stale route or follow a compression successor. The routing index and transcript use `state.db`. `sessions.json` is a legacy routing mirror, not the transcript authority (`gateway/session.py:826`, `:943`, `:1057`; `gateway/session_persistence.py:470`; `gateway/session_transcript.py:637`).

   ```python
   with inflight_lock:
       slot = self._inflight_sessions.get(session_key)
       owner = slot is None
       if owner:
           slot = self._inflight_sessions[session_key] = _SessionFlight()
   ```

### Files to read, in order

1. `hermes_cli/runtime_provider.py`
2. `agent/conversation_loop.py`
3. `tools/browser_session.py`
4. `gateway/session.py`
5. `gateway/session_persistence.py`

**Docs** — `website/docs/developer-guide/provider-runtime.md` separates provider selection and fallback. `website/docs/developer-guide/agent-loop.md` describes the turn loop. `website/docs/developer-guide/browser-supervisor.md` and `website/docs/developer-guide/gateway-session-lifecycle.md` cover the two different session lifetimes.

### The clever bit / the gotcha

Keep four identities straight. The task is the work. The attempt is one try. The chat is the record of interaction. The browser or engine session is a connection that can go away. Rebuilding a connection does not make replay of a tool action safe.

### How DIFM would do it

Use Jini's native adapter seams under `Jini/packages/agent-runtime/src/defs/`. Read `claude/index.ts` for Claude Code and `opencode-acp/index.ts` for the stdio ACP pilot. The Codex definition checked here is `codex/index.ts`. It uses `exec --json`, not the Codex app-server that the DIFM plan calls for. Verify or add that bridge before shipping. Hermes is not an engine option. Store task and attempt outcomes in `app.db.tasks` and `task_attempts`. Use Jini's session link and event stores in `Jini/packages/daemon/src/store/agent-sessions/` and `event-log/` for `chats.db.assistant_agent_sessions`, `jini_event_log_runs`, and `jini_event_log_entries`. Keep browser handles and element references short-lived. After a failure, reopen the task by ID, show its last confirmed step, and start a new attempt only from safe evidence. Replay the saved events for display, not their effects.

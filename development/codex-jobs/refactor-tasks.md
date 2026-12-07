# R2 — Tasks, action items and schedules

- Depends on R1c and the Library–Media package pilot. Integrate after Chat, Library, Notes and Notifications ports are ready. Agree Calendar and Meetings seams before cutover.
- Create `features/tasks` (`@difm/tasks`) using the [five-export `@difm/source` template](../refactor-package-setup-2026-12-06.md). No app or sibling imports. Move `packages/tasks` into it atomically with workspace/import updates so npm never sees duplicate names.
- Own `main/{tasks,action-items,scheduler,task-runner-*.ts,scheduler-wiring.ts}` and `renderer/pages/{tasks,task-runner,action-items,schedules}`. Consolidate the existing Tasks Run code and task-specific scheduler policy, retaining Schedules' independent binder/catalog and the reusable cron/store engine in `packages/scheduler`.
- Bind typed Zod procedures in app `main/composition/slices/tasks.ts` for IPC and HTTP. Use app `bridges/` for phone review/query, Library/Notes references, schedules and notification routing, page checks, calendar, meetings and plugin capabilities.
- Preserve registrations, grants, action variants, review approvals, run resume, schedule time zones/watches and SQLite names. Do not recreate renderer cycles or change schema and scheduler engine.
- Move the board, queue, tracker, draft, feed and review UI plus owned command/context coverage. Inject hooks as props, never a hooks Provider, and supply optional activity/settings contributions through composition.
- Export memory task/read or schedule doubles and `run<Port>ContractTests(factory)` in `./testing` for memory and SQLite where persisted. Keep frozen paths unchanged.
- Done when task and schedule UI/AI controls work through the same tools/context. Record bridge handoffs and baseline reductions.
- Mac: only `node --check` on applicable touched files. Report pending Cloud/owner workflow cases in `development/`. Do not push.
- **One registry (Tovu review, playbook §3b):** a feature's "procedures" ARE its `./tools` command catalog, zod-checked. Do not build a second procedure registry. The app's one dispatcher mounts that catalog on IPC, browser HTTP and MCP, so the UI and the AI share the same actions. Only non-command channels (streams, events) are mounted as narrow transport ports.

# R2 — Tasks, action items and schedules

- Depends on Waves 0–1. Use the R1 chat/library/notification/office/calendar contracts and schedule this cutover after their required seams are available.
- Own `main/{tasks,action-items,scheduler}`, `task-runner-*.ts`, `scheduler-wiring.ts`, and `renderer/pages/{tasks,task-runner,action-items,schedules}`.
- Consolidate task runner into existing `features/tasks-run`. Keep `features/schedules` as its own bind with its own dictionary. Do not import Tasks directly.
- Own task queue/board, draft, tracker, schedule/feed and review UI. The phone-run displays in Tasks consume Chat's typed query and review capabilities.
- Wire Task↔Chat, Task↔Library, Task↔Notes, Task↔Schedules and Task↔Notifications via composition. Do not recreate the renderer cycles.
- Keep page-check, calendar and meetings consumers working through public/query ports rather than task storage reach-ins.
- Preserve task type/plugin registration, file grants, action IDs/variants, review approval, schedule timezones/watches and SQLite names.
- Use injected hooks and memory doubles for task/read and schedule policy where needed. Do not replace scheduler or change tables this wave.
- Done when board/queue, action items, tracker import, resuming runs and schedule controls still resolve to the same tools and context.
- Mac verification is source/diff review plus only `node --check` where applicable. Cloud/owner scenarios cover both tool-driven and UI task and schedule operations.
- Report moved files, external bridge needs, baseline reductions and pending checks. Do not push.

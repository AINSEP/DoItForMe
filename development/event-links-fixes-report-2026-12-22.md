# Event link fixes

Branch `feat/event-links-1222`, joined with `batch/codex-1222h` and `feat/next-batch-1222`.

## Changes

1. Join: one text conflict in `development/quality/why-rewordings.json`; both sets of entries are kept.
2. Create and retry: vault labels carry the link ID; retry reports whether a task was made; the panel hears
   listener problems appear and clear.
3. Outside text: `features/tasks/src/core/event-links/assistant-task.ts` is the one projection of a task for
   the assistant.
4. Approval cards for dismissing a failed event, ending an old secret early and deleting a link.
5. Only task types whose required fields an event can fill are offered.
6. A plan checklist grant holds the task state and no longer applies once the task changes.

## Choices to review

- Duplicate deliveries: a Standard Webhooks delivery ID is signed and is used. GitHub signs the body only, so
  its delivery ID is not trusted; the body hash stays and the link's row states the limit.
- A title or details are plain to the assistant only when they are what the person last wrote. An assistant
  rewrite stays quoted, because it may repeat what it read.
- The person's own resume and replace clicks no longer show an approval card. Creating a link still does.
- Plan grants count prerequisites by ID, so editing a prerequisite does not ask again.

## Not covered

- Navigation links can still carry a readable slug made from an outside title.
- A new task the assistant creates by copying outside text is not marked.
- `pnpm run guards` reports five `renderer-effects` findings in
  `apps/desktop/src/renderer/composition/tasks.tsx`. They predate these fixes: the event link bridge there
  calls its desktop channel directly, not the typed command port.
- No browser hand-check of the panel and no AI runs.

## Run

- `pnpm run check:quick`: pass.
- `pnpm run parity`, `transport:check`, `tools:check`, `features:check`, `playbook:check`, the approval
  freshness, generic placement and tool coverage allowlist checks: pass.
- Test files for the touched feature folders and desktop commands and bridges: pass.
- `development/tool-coverage/behavior-event-links.test.mjs` and `behavior-b.test.mjs`: pass.
- Full suites were not run.

# Schedule grants (Jini 0.7.61 routine action gate)

## What was wired

- Matching is `createRoutineActionGate` from `@jini-ai/daemon`: tool, target, revision, content and the call cap (1–20) per run.
- The one place it is honoured is the approval relay (`apps/desktop/src/main/schedule-approval-relay.ts`), for a run with `scheduled: true`. A run started with Run now gets no gate.
- Four callers give it a structured subject: message send (and draft send), external MCP calls, plugin controls and metered plugin reads.
- A grant is created only from a request a schedule's run actually raised, in the schedule editor. The four commands are UI-only and the section is `data-agent-private`, so the assistant's tools cannot list, allow or remove.
- A grant ends when the job or delivery target changes (rows are removed), or when the target or tool revision changes (the gate no longer matches).
- Uses are written to the run log.

## Limits and gaps

- `RoutineService` and Jini's `RoutineForm` work on Jini routine records. The app still runs `@difm/scheduler` (queued in `jini-queued.json`), so the app stores the grants and shows the content setting in its own editor.
- No spending grant is offered. A purchase or payment (metered plugin read, or a call Jini classifies as spending) always asks and cannot be allowed. A grant with a spending limit needs Jini's spend gate and a spend ledger, which this app has not wired.
- External MCP tools and plugin controls declare no content-only fields, so their grants hold every argument fixed. The content setting changes only message text and files.
- `development/scripts/check-storage-migration-fixture.mts` lists migrations only up to 0005. No gate or test runs it, and it was not changed.

## Checks run

- `pnpm run gates`, `guards:fixtures`, `test` and `tool-coverage` on the final code, on Linux with Node 24. The container has Chromium build 1243 while Playwright 1.65.2 asks for 1255, so browser tests ran against 1243 through `PLAYWRIGHT_BROWSERS_PATH`.
- Browser hand-check of the schedule editor with seeded requests on a throwaway data folder: allow with a cap of 3, turn the content setting off, remove.
- Not tried: a real engine run, a real messaging channel, MCP server or plugin control, the packaged desktop app, and asking the assistant in chat (no engine sign-in in the container).

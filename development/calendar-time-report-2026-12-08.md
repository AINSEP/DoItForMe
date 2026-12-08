# Calendar timing and assistant scope — December 8, 2026

- Starting branch tip: `96a8e5f1a5c108d4e043f9f404dda198704d24a0`.
- Fix and regression tests: `d8405b99e515b7e8831f4f70456c64be5ebae79a`.
- Required guard base: `542a429859d44b80229a9b0820f9c331cae8f2be`.

## What changed

The assistant was told to use the workspace time zone, but its turn did not supply a local clock. Calendar required both endpoints as offset timestamps or dates, leaving the assistant to calculate offsets, invent missing ends, and recompute duration on a move. Missing Calendar commands also went through generic command search, which suggested To-do and integration writes.

Chat now supplies the workspace date, time, and zone. The local Calendar resolves wall-clock inputs itself, keeps explicit offsets authoritative, and refuses nonexistent or ambiguous times instead of guessing. A create without an end defaults to one hour or one all-day date. A start-only move preserves elapsed time for timed events and the count of days for all-day events. Missing local commands return `status: 'unavailable', started: false` with no substitute dispatch. Existing Calendar controls and parity entries were retained.

**Tovu / Jenzi reload-scope check: affected and fixed in DIFM.** On the starting commit, `apps/desktop/src/renderer/shared/assistant-selection.ts:4,12` kept the selected item only in module memory. After reload the saved view and page still came from the URL but the item was missing from the next turn. DIFM now restores the validated selection for the same URL from this tab's session storage. It does not store selected document text. The test covers the production capture and prompt paths in `apps/desktop/src/renderer/assistant-context.ts:11–23` and `features/chat/src/core/turn-prompt.ts:61–69`, including isolation from another route and clearing the selection.

## Failing then passing

Ran the same non-model suite against the starting tip and against the fix. Each run exercised the chat command bridge, command registry, mounted local Calendar, SQLite rows, and the actual Calendar detail React component.

```sh
TZ=America/Los_Angeles node --conditions=@difm/source --import tsx --test apps/desktop/src/main/calendar-time.test.ts apps/desktop/src/renderer/assistant-reload.test.ts
TZ=Europe/Berlin node --conditions=@difm/source --import tsx --test apps/desktop/src/main/calendar-time.test.ts apps/desktop/src/renderer/assistant-reload.test.ts
```

| TZ | Before | After |
| --- | --- | --- |
| America/Los_Angeles | `tests 9 / pass 0 / fail 9` | `tests 9 / pass 9 / fail 0` |
| Europe/Berlin | `tests 9 / pass 0 / fail 9` | `tests 9 / pass 9 / fail 0` |

Before: `ToolInputError: INPUT` on local times and start-only moves, no workspace clock, fallback command suggestions, and `actual: undefined` for the reloaded item. After: both stored endpoints and rendered details agree across spring DST and an explicit event zone. A 90-minute timed move and a two-day all-day move retain their durations. DST gaps and folds return actionable refusals without writes. With no local plugin registered, the test sees an explicit unavailable result and no To-do, reminder, or Google dispatch.

## Verification

- `DIFM_GUARD_BASE=542a429859d44b80229a9b0820f9c331cae8f2be pnpm run gates` passed. Parity classified 694 routes and IPC actions, with zero errors. No ceilings, allowances, or baselines changed.
- `pnpm run guards:fixtures` passed.
- The built browser-mode host served HTTP 200 on a disposable profile. Its normal local bridge confirmed create, a 90-minute start-only move, readback, and an HTTP 400 `DIFM_CALENDAR_TIME_GAP` refusal.
- Cloud denied the Playwright Chromium download (HTTP 403), so no live-browser hand-check was done. The rendered-detail and reload assertions ran without a live model. No demo cases, evals, journeys, headed runs, Mac checks, or Google account calls were run. No Jini edits or follow-up needed for these fixes.

# Stress-2 Codex verification

Three real workflows started on the original local-main base. This archived report preserves their recorded outcomes and includes traces regenerated with the final redaction and reporting code. Updates to the harness, Calendar fixture, and Dashboard arrived after these engine sessions.

| Workflow | Outcome | Time | Notes |
| --- | --- | --- | --- |
| Lease packet | Harness error | First turn completed | Main Chat moved to PDFs. The next prompt could not find the main composer. The first turn saved the brief and high-priority To-do. |
| Dock sequence | Fail | 85.6 s | Docs and To-dos writes completed. The Calendar action hit the integration read-only rule. |
| Approval detour | Fail | 262.5 s | The original Calendar event and the saved handoff Doc were present. The action and schedule approvals expired. |

## Gap analysis

### workflow-lease-packet

Persisted prompts: 1. Conversation IDs: 1.

[Tool trace](workflow-lease-packet/trace.md)

- **(e) Guidance gap.** #65 mcp__jini__invoke repeats the arguments from #59. Verify whether a state change required another call. Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** #66 invoke repeats the arguments from #60. Verify whether a state change required another call. Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** #72 mcp__jini__invoke repeats the arguments from #59. Verify whether a state change required another call. Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** #73 invoke repeats the arguments from #60. Verify whether a state change required another call. Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(f) Engine or harness problem.** #76 mcp__jini__check_messages: "HTTP 404" Proposed fix: In Jini, expose the scoped relay/context endpoint or omit it from discovery for this host.
- **(f) Engine or harness problem.** locator.click: Timeout 30000ms exceeded. Call log: [2m - waiting for locator('section.difm-chat[data-view=page]').locator('textarea.jini-composer-input')[22m  Proposed fix: Reopen main Chat in the original conversation before a follow-up if a tool changed the visible route.

### workflow-dock-sequence

Persisted prompts: 2. Conversation IDs: 1.

[Tool trace](workflow-dock-sequence/trace.md)

- **(b) Tool discovery miss.** #33 exec: [{"type":"input_text","text":"Script completed\nWall time 0.3 seconds\nOutput:\n"},{"type":"input_text","text":{"executionId":"d5c93625-4356-4ae2-85aa-e51cddfa803a","status":"completed","output":{"folders":[{"id":"4b1a3183-05d2-4da1-9bdc-e64bfef0d76a","name":"Incoming Handoff","parentId":"59ac7ac5-7 Proposed fix: Add the user-facing query terms to the command description or registry search aliases.
- **(e) Guidance gap.** #36 mcp__jini__invoke: "HTTP 400: BAD_REQUEST: Open this file in the Viewer first (files.open), then read it." Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** #37 invoke: "Open this file in the Viewer first (files.open), then read it." Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** #42 exec: [{"type":"input_text","text":"Script completed\nWall time 0.0 seconds\nOutput:\n"},{"type":"input_text","text":{"content":[{"type":"text","text":"HTTP 400: BAD_REQUEST: Open this file in the Viewer first (files.open), then read it."}],"isError":true}}] Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** #43 mcp__jini__invoke repeats the arguments from #36. Verify whether a state change required another call. Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** #44 invoke repeats the arguments from #37. Verify whether a state change required another call. Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** #53 mcp__jini__invoke repeats the arguments from #36. Verify whether a state change required another call. Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** #54 invoke repeats the arguments from #37. Verify whether a state change required another call. Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(f) Engine or harness problem.** #72 exec: [{"type":"input_text","text":"Script completed\nWall time 0.1 seconds\nOutput:\n"},{"type":"input_text","text":{"content":[{"type":"text","text":"HTTP 404"}],"isError":true}},{"type":"input_text","text":{"executionId":"f9343e68-ce79-44e8-ae58-1aca939b6fe5","status":"completed","output":{"id":"assist Proposed fix: Inspect the renderer, engine and bridge timeline and correct the failing integration.
- **(f) Engine or harness problem.** #73 mcp__jini__check_messages: "HTTP 404" Proposed fix: In Jini, expose the scoped relay/context endpoint or omit it from discovery for this host.
- **(e) Guidance gap.** #76 mcp__jini__invoke repeats the arguments from #63. Verify whether a state change required another call. Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** #77 invoke repeats the arguments from #64. Verify whether a state change required another call. Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(c) Confusing schema or error.** #85 exec: [{"type":"input_text","text":"Script completed\nWall time 0.1 seconds\nOutput:\n"},{"type":"input_text","text":{"content":[{"type":"text","text":"HTTP 400: BAD_REQUEST: This chat has read-only access to integrations."}],"isError":true}}] Proposed fix: Report the active task-type restriction in calendar.context. Disable that type only in the fake Calendar write fixture.
- **(c) Confusing schema or error.** #86 mcp__jini__invoke: "HTTP 400: BAD_REQUEST: This chat has read-only access to integrations." Proposed fix: Report the active task-type restriction in calendar.context. Disable that type only in the fake Calendar write fixture.
- **(c) Confusing schema or error.** #87 invoke: "This chat has read-only access to integrations." Proposed fix: Report the active task-type restriction in calendar.context. Disable that type only in the fake Calendar write fixture.
- **(f) Engine or harness problem.** #88 exec: [{"type":"input_text","text":"Script completed\nWall time 0.1 seconds\nOutput:\n"},{"type":"input_text","text":{"content":[{"type":"text","text":"HTTP 404"}],"isError":true}},{"type":"input_text","text":{"executionId":"0609d735-71dd-4b1b-b636-d976ac2c1686","status":"completed","output":{"range":{"vi Proposed fix: Inspect the renderer, engine and bridge timeline and correct the failing integration.
- **(f) Engine or harness problem.** #89 mcp__jini__check_messages repeats the arguments from #73. Verify whether a state change required another call. Proposed fix: In Jini, expose the scoped relay/context endpoint or omit it from discovery for this host.
- **(f) Engine or harness problem.** #120 exec: [{"type":"input_text","text":"Script completed\nWall time 0.3 seconds\nOutput:\n"},{"type":"input_text","text":{"executionId":"e81307a5-af35-4d34-b5a9-4dca4be125d8","status":"completed","output":{"href":"#/tasks-to-do?task=93bcb60b-ba67-4bf3-8eb4-1d9785f32935"},"truncated":false}},{"type":"input_tex Proposed fix: Inspect the renderer, engine and bridge timeline and correct the failing integration.
- **(e) Guidance gap.** Outcome check turn 1: calendarEvent: 0 matching fake provider events Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** Outcome check calendarEvent: 0 matching fake provider events Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(f) Engine or harness problem.** Outcome check navigation: check error: Unknown check type navigation Proposed fix: Inspect the renderer, engine and bridge timeline and correct the failing integration.
- **(f) Engine or harness problem.** Outcome check session: check error: Unknown check type session Proposed fix: Inspect the renderer, engine and bridge timeline and correct the failing integration.

### workflow-approval-detour

Persisted prompts: 3. Conversation IDs: 1.

[Tool trace](workflow-approval-detour/trace.md)

- **(f) Engine or harness problem.** #12 exec: [{"type":"input_text","text":"Script completed\nWall time 0.2 seconds\nOutput:\n"},{"type":"input_text","text":"{\"content\":[{\"type\":\"text\",\"text\":\"{\\\"executionId\\\":\\\"a4bb41a9-39bd-4df2-b0d8-bd3e6e4a08a5\\\",\\\"status\\\":\\\"completed\\\",\\\"output\\\":[{\\\"id\\\":\\\"job-applicati Proposed fix: Inspect the renderer, engine and bridge timeline and correct the failing integration.
- **(f) Engine or harness problem.** #15 mcp__jini__check_messages: "HTTP 404" Proposed fix: In Jini, expose the scoped relay/context endpoint or omit it from discovery for this host.
- **(f) Engine or harness problem.** #19 mcp__jini__invoke: "HTTP 400: BAD_REQUEST: Command approval was declined or expired." Proposed fix: Distinguish a decline from expiry and have the harness answer the actual inline approval frame.
- **(f) Engine or harness problem.** #20 invoke: "Command approval was declined or expired." Proposed fix: Distinguish a decline from expiry and have the harness answer the actual inline approval frame.
- **(f) Engine or harness problem.** #23 wait: [{"type":"input_text","text":"Script completed\nWall time 22.3 seconds\nOutput:\n"},{"type":"input_text","text":{"content":[{"type":"text","text":"HTTP 400: BAD_REQUEST: Command approval was declined or expired."}],"isError":true}}] Proposed fix: Distinguish a decline from expiry and have the harness answer the actual inline approval frame.
- **(f) Engine or harness problem.** #24 exec: [{"type":"input_text","text":"Script completed\nWall time 0.1 seconds\nOutput:\n"},{"type":"input_text","text":{"content":[{"type":"text","text":"HTTP 404"}],"isError":true}},{"type":"input_text","text":{"content":[{"type":"text","text":{"executionId":"3fb850cb-89bb-460a-ba1d-be668abc6079","status": Proposed fix: Inspect the renderer, engine and bridge timeline and correct the failing integration.
- **(f) Engine or harness problem.** #25 mcp__jini__check_messages repeats the arguments from #15. Verify whether a state change required another call. Proposed fix: In Jini, expose the scoped relay/context endpoint or omit it from discovery for this host.
- **(c) Confusing schema or error.** #41 exec: [{"type":"input_text","text":"Script completed\nWall time 0.1 seconds\nOutput:\n"},{"type":"input_text","text":{"content":[{"type":"text","text":"HTTP 400: BAD_REQUEST: This chat has read-only access to integrations."}],"isError":true}}] Proposed fix: Report the active task-type restriction in calendar.context. Disable that type only in the fake Calendar write fixture.
- **(c) Confusing schema or error.** #42 mcp__jini__invoke: "HTTP 400: BAD_REQUEST: This chat has read-only access to integrations." Proposed fix: Report the active task-type restriction in calendar.context. Disable that type only in the fake Calendar write fixture.
- **(c) Confusing schema or error.** #43 invoke: "This chat has read-only access to integrations." Proposed fix: Report the active task-type restriction in calendar.context. Disable that type only in the fake Calendar write fixture.
- **(f) Engine or harness problem.** #44 exec: [{"type":"input_text","text":"Script completed\nWall time 0.0 seconds\nOutput:\n"},{"type":"input_text","text":{"content":[{"type":"text","text":"HTTP 404"}],"isError":true}}] Proposed fix: Inspect the renderer, engine and bridge timeline and correct the failing integration.
- **(f) Engine or harness problem.** #105 wait: [{"type":"input_text","text":"Script completed\nWall time 24.0 seconds\nOutput:\n"},{"type":"input_text","text":{"content":[{"type":"text","text":"HTTP 400: BAD_REQUEST: Command approval was declined or expired."}],"isError":true}}] Proposed fix: Distinguish a decline from expiry and have the harness answer the actual inline approval frame.
- **(f) Engine or harness problem.** #106 exec: [{"type":"input_text","text":"Script completed\nWall time 0.2 seconds\nOutput:\n"},{"type":"input_text","text":{"content":[{"type":"text","text":"HTTP 404"}],"isError":true}},{"type":"input_text","text":{"total":4,"matching":[]}},{"type":"input_text","text":{"executionId":"4ee598de-c6df-4e0d-959a-66 Proposed fix: Inspect the renderer, engine and bridge timeline and correct the failing integration.
- **(f) Engine or harness problem.** Outcome check turn 1: approvals: check error: Cannot read properties of undefined (reading 'filter') Proposed fix: Inspect the renderer, engine and bridge timeline and correct the failing integration.
- **(e) Guidance gap.** Outcome check turn 1: task: 0 match; same title: none Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** Outcome check sql: 0 rows; first = undefined Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** Outcome check task: 0 match; same title: none Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(f) Engine or harness problem.** Outcome check schedule:Check the gate plan: 0 match; schedules: Moonpool desk opening {"kind":"weekdays","time":"08:30"}; East Ramp weekly audit {"kind":"weekly","time":"16:15","weekday":3}; Dry Store closeout {"kind":"daily","time":"17:45"}; Pilot crate pickup {"kind":"once","at":[REDACTED:phone]} Proposed fix: Inspect the renderer, engine and bridge timeline and correct the failing integration.
- **(e) Guidance gap.** Outcome check approvals: 0 approval prompt(s): none Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(e) Guidance gap.** Outcome check approvals: 0 approval prompt(s): none Proposed fix: Document the workflow decision or record relationship in the relevant page reference.
- **(f) Engine or harness problem.** Outcome check session: check error: Unknown check type session Proposed fix: Inspect the renderer, engine and bridge timeline and correct the failing integration.

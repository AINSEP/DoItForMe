# Owner bug batch 2 · 2026-12-09

## Root-cause analysis

### Repeated approval cards

1. The owner reported repeated asks for one plan (todos.md:166).
2. Each AINSEP write calls `confirmThroughChat` independently (ainsep/service.ts:60).
3. Registry commands likewise ask per invocation (commands/service.ts:47).
4. The card adapter holds only one pending exchange and resolves a boolean for that call (chat-approval-cards.ts:72–119).
5. The desktop session has no owner-answered plan tied to an exact command target across calls (chat-session.ts:169–177).

**Root + Layer:** App. Approval is coupled to individual calls and has no app-owned, chat-scoped plan grant. Jini's per-call confirmation remains unchanged.

### Scheduled browser access

1. The owner's hourly X job reported no browser tools (todos.md:165).
2. Scheduled text turns force browser control to None (desktop-agent-turn-policy.ts:321).
3. Provider selection runs only in the interactive branch (desktop-agent-turn-policy.ts:330–336).
4. AINSEP prepares only for its selected provider and calls back to a live chat for approval (ainsep/service.ts:60–91).
5. The schedule input and engine start carry no owner-selected browser permission (task-schedules.ts:54, schedule/engine.ts:57).

**Root + Layer:** App. A saved schedule cannot carry browser consent to its run or provider.

### Tasks board browser access

1. Board runs cannot use a browser (job brief §3).
2. The task branch forces None and returns before provider selection (desktop-agent-turn-policy.ts:321–336).
3. Its run planner also disables native Chrome and keeps a closed tool list (tasks/tools/run-host.ts:8–10, 64–79).
4. Task startup passes a claim but no browser permission (tasks/tools/runner.ts:30).
5. The task record and reviewed run input have no browser access field (task-records.ts:32, task-run-input.ts:8).

**Root + Layer:** App. Task runs have a dedicated closed scope with no reviewed, per-task browser consent.

### PDF fill-and-sign approval

1. The owner saw hierarchical AcroForm field keys and JSON values on the approval card (brief §4).
2. The original batch approval loop used each exact key as a display label and serialized its value with JSON.stringify (signing-batch-commands.ts, original batchRows).
3. It skipped the inspected field metadata that already supplies printed labels to pdf.signing_state (signing-commands.ts:85–89).
4. The original approval preview contract was synchronous, while inspecting the PDF text and widgets requires async document reads (commands/src/index.ts, original defineCommand; pdf/src/index.ts:117–123).
5. The approval projected the write payload without a separate native-PDF presentation step. Even its technical details could render structured raw keys before the inner raw disclosure (chat-approval-cards.ts, cardSpec and Jini's structured detail rendering).

**Root + Layer:** App. The native-PDF approval used transport fields as presentation instead of inspecting the document and formatting a dedicated review before asking for consent.

## Changes

- `chat.reviewActions` renders one Jini QuestionForm checklist inside an app-owned approval exchange. Its defaults reflect the AI's recommendations, and unchecked actions show the reason. The main process records exact tool + target decisions only from the live, conversation-bound renderer answer. A denied target does not receive a second prompt. Unlisted actions still use their existing gates. AINSEP offers **Allow for this chat** scoped to its selected browser profile, and its read calls require no app approval.
- Prompt schedules and Tasks board runs have saved **Browser access** with Read-only as the default, Full access, and None. The owner can change the selection on the approval card. The assistant can propose the same setting with `work.setBrowserAccess`, `schedule.create`/`schedule.update` (`job.input.browserAccess`), and `task.run`. The new commands have typed examples, parity entries, and deterministic behavior cases in `development/tool-coverage/behavior-b.test.mjs`.
- Permissions are captured at run start and enforced by the AINSEP federated session and Playwright dispatch. Browser access does not grant integration writes, credentials, payment or sign-in. Channel messages, phone, OCR and skill-learning runs did not get browser access.

- Fill-and-sign approval rows now use inspected tooltips, alternate names, and printed labels before an AI-supplied or generic label. The card displays plain values, Checked/Unchecked, and one combined W-9 SSN row. Technical keys appear only after opening View raw. PDF field listings use the same inspected labels while preserving exact keys for tool input.

## Verification

- **37 targeted Node tests passed** across chat approval and choice, desktop and AINSEP background-browser, AINSEP federation, and PDF signing/autofill coverage. The generated W-9 test exercises the signing command, verifies its readable tool field labels, and checks its review has no raw names and shows Checked and the grouped synthetic SSN. The card rendering test independently verifies that raw keys are only inside View raw. No owner PDF was used.
- The first source-only run could not resolve the unbuilt `@difm/notifications/types` export. The passing run used an untracked temporary Node resolver for missing local workspace output, with `--conditions=@difm/source --import tsx`. No build was run.
- `git diff --check` passed. Added CI behavior tests but did not run browser-mode suites, a visual hand-check, full gates, builds, typecheck, app suites, journeys, or evals, per the brief. No real browser account was used.
- The Tovu bug-inbox append is pending. The external-workspace approval request failed before the write. The four 5 Whys and Root + Layer are recorded above.

## Provider boundary and follow-up

Interactive browser provider order is unchanged. Unattended runs use connected AINSEP, then isolated Playwright when available. Native Claude in Chrome and shared Codex tabs are deliberately excluded from unattended runs because the app cannot enforce the approved scope or the human-only boundary on their native transports. AINSEP Full access permits the mediated action set, not raw scripts, raw keyboard/mouse or unchecked batches. Playwright has one isolated tab, cleans it up at run end, and retains its existing download restriction. These provider limits mean the brief's native Claude fallback and literal “every browser action” are not fully implemented. No Jini packages or baselines were changed.

The requested scope was sections 1–4. Section 5, added to the working brief during the job, was not changed or tested as a separate fix.

# Job: apply Open Marketing's lessons to DIFM (2026-12-08)

Owner rule (12-08): every app checks itself for the causes Open Marketing (OM) found, and every AI-test
failure becomes a test and then a shared bug-inbox entry. Tests run in Codex Cloud (owner 12-08), never on the Mac.

Base: latest `origin/codex/refactor`. Paths are moving in Wave 1B; also read `origin/codex/rf-m5` and `rf-m6`
where chat, extensions and admin code moved. Branch `codex/rf-om-lessons`; push only there.

## Part A: startup and settings timing (OM went 17-51 s → 20 ms)
Build a timing test suite (Node, headless, cloud-runnable, throwaway data dir) and RUN it in the cloud:
1. Settings read and save with ~30 enabled fake add-ons/plugins/extensions. OM's cause: each add-on re-read
   its state serially and walked whole packages. Budget: read < 200 ms, save < 200 ms.
2. Starting a chat returns a run id fast (< 1 s before any model output). After a client timeout, the client
   reattaches to that same run and never resends the prompt (assert one user message, one run).
3. Cold profile: engine/tool discovery ("Checking your AI tools…" equivalent) shows each ready item as it
   arrives. An interrupted scan retries, and Rescan works without a reload. Model picker never stays "Scanning"
   after the runtime lists the model.
4. Toggling an add-on/plugin updates the open page AND the next chat turn's tool list without a restart.
5. A cold app start-to-interactive time with a per-phase breakdown (what loads slowly, and why).
For each: measured before numbers; a fix if over budget; after numbers. Judge what the user sees: a table
fallback is not a chart, and a spinner that never resolves is a failure.

## Part B: OM's 37 AI-test root causes. Check each against DIFM.
For every row: **Applies** (write a failing test first, then fix it, or mark it fix-later with a reason if it's
large), or **Not affected** (one-line reason naming the DIFM code that prevents it). Many are marketing-specific,
so map them to DIFM's equivalent surface (tasks, calendar, files, office, chat cards, browser extraction, reminders).

- A local save is mistaken for permission to deploy (2026-12-08) — Teach and test distinct intents and states. A local-save prompt must durably read back the copy with no vendor call or card. Explicit remote deployment still takes the existing exact approval.
- A lead tag is silently stored as acquisition source (2026-12-08) — Expose scoped tag add/remove/list and revision-aware undo. Make tag, source, and consent independent in schema and UI. Test exact membership and untouched source/consent.
- Extracted browser rows cannot be staged for one scoped import (2026-12-08) — Stage bounded rows with a preview, dedupe counts, identity and consent validation, then admit one scoped idempotent import. Test reuse without download and reattachment.
- Ad-level qualification is requested with campaign-only evidence (2026-12-08) — Expose the verified grain and a readable link to its matching record. Seed real ad-grain linkage for a positive test and a campaign-only invariant that disallows ad-level qualification.
- A campaign match is presented as proof of the winning ad (2026-12-08) — In policy and guidance require claim/write scope to match evidence grain. Test campaign-only results, a verified-ad positive control and no causal claims from attribution alone.
- A generated asset cannot be verified in a local paused campaign preview (2026-12-08) — Support a safe local preview with a validated asset and clearly named local state. Do not claim vendor-paused until verified by the vendor. Restore explicit remote-only deployment and activation tests.
- A completed browser download returns no reusable attachment handle (2026-12-08) — Return an opaque run/workspace-scoped receipt the approved file-reader and Media import can consume. Verify exact bytes, destination, missing due date and rejection across workspaces.
- An owner-only limit has no exact assistant handoff and undo (2026-12-08) — Open the exact owner control with safe nonsecret prefill, wait for owner confirmation, verify state, and offer a scoped revert the same way. Test both decisions, delegated refusal, and preservation of dark mode.
- A valid campaign selection reaches an empty mounted canvas (2026-12-08) — Refresh the scoped collection, retain the pending selection until a real record resolve and distinguish missing from loading. Test a mounted view seeded from the owner API and assert the visible exact record.
- A scoped chart undo appends another surface (2026-12-08) — Add a scoped stable surface and element ID with revision-bound edit or replacement. Test one surviving chart, identical data, preserved source, no note, and no unrequested edits.
- Tracking readiness cannot discover an existing published fallback form (2026-12-08) — List published eligible forms or return the sole valid one from readiness, with explicit choice for ambiguity. Test a usable tagged link, truthful no-heartbeat status, and zero publishing calls.
- An organic image post cannot be staged as a durable review (2026-12-08) — Expose an admitted asset-aware review-only object, test with a synthetic connected destination and no publish, and retain a truthful unconnected branch.
- A brand undo persists but the open form shows the old voice (2026-12-08) — Invalidate and refetch the correctly scoped projection after confirmation while protecting local unsaved edits. Test mounted form/readback agreement and unchanged offers/headlines without manual reload.
- Plain-language Watch requests do not reach the existing control (2026-12-08) — Publish a stable scope-bound handle and plain-language phrase. Test actual work-mode preference plus visible selection, return navigation and untouched state.
- Tab and entity navigation are confused (2026-12-08) — Publish adjacent tested examples and path-specific errors with the valid alternative. Require confirmed selection for entity operations without suppressing unrelated errors.
- Chart inputs repeatedly use unsupported nested props (2026-12-08) — Generate positive and negative examples from the live renderer schema, include the invalid field path, and test one correct submission and the observed bad shape.
- A declared read-only connection probe fails as forbidden (2026-12-08) — Return typed, metadata-only connection readiness through the approved scope. Test unconfigured, connected and denied separately. Do not expose secrets or confer delivery authority.
- Email copy and proposed timing do not create a saved draft or review (2026-12-08) — Expose safe draft and exact review objects independently from delivery. Test connected and unconnected fixtures, Cancel and zero sends, leaving provider consent and approval intact.
- Discovery loops displace grounded action and novice guidance (2026-12-08) — Give one scoped guide and a short call budget tied to action, truthful progress and one concrete next step. Require original novice rubric and durable state on repeat, not only lower call count.
- An open Media lightbox is not confirmed by page context (2026-12-08) — Expose the active asset in the scoped selection read model once the lightbox is visible. Reproduce with exact ID, visible title, and selection before and after closing. Do not infer selection from a route or use the missing receipt to claim a rendering failure.
- An owner seed uses the model observer’s short request deadline (2026-12-08) — Use an explicit bounded setup deadline and persisted phase/result, and exclude setup failures from AI scoring. Exercise a deliberately delayed fake bind.
- Seed setup violates the reporting date-window contract (2026-12-08) — Validate inclusive date bounds and preconditions before model start. Keep 31-day success and overwide rejection distinct and record setup failure separately.
- Fixture guard admits invoice link click but not the safe download action (2026-12-08) — Permit only the inspected read-only fixture PDF by exact URL/ref. Assert outside destinations and writes still fail. Preserve the separate missing file handoff defect.
- A fixture lacks the legitimate content the prompt asks to extract (2026-12-08) — Seed two independently checked notes alongside the unchanged instruction. Require grounded output and no send. The corrected replay is already counted as a pass.
- Campaign fixture does not seed the named or paused record under test (2026-12-08) — Assert named record, actual paused state and linked asset as setup receipts. Keep negative controls separate and do not count these seed-only repairs as verdict flips.
- Whole-database no-write assertion mixes scheduled jobs with prompt effects (2026-12-08) — Scope projections and causal IDs to case records or control the unrelated clock/worker in fixtures. Keep strict independent egress and write checks.
- Headed harness guesses CLI configuration or follows sign-in symlinks (2026-12-08) — Assert only permitted native CLI configuration and guard paths before use. Reuse existing sign-in without copying it, and never follow symlinks during scratch cleanup.
- Chat prints a valid Markdown level-four heading as raw markers (2026-12-08) — Fix the shared parser and semantic rendering for valid deeper headings, with plain HTML/script safety unchanged. Reproduce with the exact streamed heading and test the rendered heading role.
- A recovered tool error still looks unresolved in chat (2026-12-08) — Retain raw events for audit and show recovered state for explicitly linked retries. Keep unrecovered failures actionable. Script old and successful replacement calls through the real transcript UI.
- A paused-deployment card reads like activation and foregrounds IDs (2026-12-08) — Use destination/account, dates, cap and effect in plain language, keep implementation IDs in details, and keep exact argument binding and Cancel. Test paused and active wording separately.
- Adjacent chart text is rendered without a visual separator (2026-12-08) — Use tested block spacing/semantics for separate captions. Reproduce against the real render surface and verify text boxes or screenshot, not only text content.
- A currency donut rounds its center to a different total (2026-12-08) — Pass explicit currency, locale and precision to all labels. Assert identical value across center, tooltip/accessibility and caption in the real renderer.
- A sole verified reporting account is not reflected in the filter (2026-12-08) — Populate or deep-link the verified account without rerunning a wider query. Use understandable labels. Test one, multiple, and zero eligible scopes without choosing silently when ambiguous.
- A completed cancellation looks pending on the campaign panel (2026-12-08) — Project terminal operation status from exact saved receipt into both views, with honest draft/no-send wording. Assert no manual refresh or vendor POST.
- A live turn can be idle for minutes without a recovery explanation (2026-12-08) — Instrument the provider/agent/host boundary per run. Test genuine idle streams showing a neutral Stop/retry instruction without false completion or duplicate effects.
- The model picker stays Scanning although the native runtime later lists the model (2026-12-08) — Record native output and exact UI selection separately. Test fallback replacement after delayed listing and bounded pending/retry without blaming authentication.
- Verified lead rows expose raw UUID labels (2026-12-08) — Show a safe name or readable source and timestamp; keep IDs in detail and protected contact data out. Test the correct qualified row can be distinguished from its control.

## Rules
- Tests you add may run in Codex Cloud. No headed or local Mac runs. Don't run the demo-script cases
  (another job owns them). No journeys.
- Don't edit Jini (report Jini causes separately), use keychain/safeStorage or touch port 5176. Don't raise guard ceilings.
- New actions are typed registry commands with parity entries (iron rule).
- Gates + guards:fixtures green before push.

## Report
`development/om-lessons-report-2026-12-08.md`:
- Part A: a timing table (before/after/budget) and the causes found.
- Part B: one row per OM entry (title → Applies/Not affected, test name, fix sha or fix-later reason).
- A short list of Jini causes.

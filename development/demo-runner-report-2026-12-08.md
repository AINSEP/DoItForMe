# Demo runner handoff · 2026-12-08

The opt-in demo suite selects exactly the 30 `demo-script-*` specs for Codex, including the two Chrome cases. It uses port 5233 by default and a throwaway data directory and host per case. The Calendar-disabled comparison uses a second loopback port and profile. The ordinary and AINSEP suites do not pick up the demo cases. No owner profile or product source was modified.

## Run on the demo Mac

From this checkout, with Node 24+, the pinned pnpm, a signed-in Codex CLI, bundled Playwright Chromium, and a built-capable **AINSEP in Browsers** source checkout:

```sh
pnpm run evals --list --suite demo
DIFM_EVAL_AINSEP_REPO="/absolute/path/to/AINSEP in Browsers" pnpm run evals --suite demo --engine codex
```

The first command validates metadata and selects the same 30 cases without building or launching. The second command builds what it needs, drives the application and creates Markdown and JSON reports in `development/evals/`. Its scratch profiles, traces, receiver journal, screenshots and downloads are under the printed system-temp run directory. The harness never uses the owner's Chrome profile. Missing AINSEP prerequisites are errors for the two Chrome cases, not silent skips or a reason to suppress the other 28.

## Metadata and clock

- `clock.now` is the starting civil instant. The eval launcher preloads a Date shim **before** importing the host and installs the same epoch offset before the isolated renderer boots. The host's `TZ` and the Chromium context use `clock.timeZone`. The runner checks the launch and renderer timestamps and their zones. The seam is absent in ordinary app launches. It does not replace OS time or modify the owner's clock.
- Civil time advances at real speed from the shared initial epoch. Timeouts and case durations use real elapsed time. Stored audits and inter-turn SQL use civil timestamps. Codex CLI session logs and the AINSEP companion keep real timestamps, which the runner matches against the corresponding real or civil boundary. The reminder jumps the disposable civil clock just past 09:00 PST through an atomic offset file and updates the renderer. Reload retains the renderer offset.
- `fixtureRequirements` resolves a named fixture before the first prompt. Missing seeds, service prerequisites or scenario baselines fail with evidence. `fixtureCheckpoints` declares named, validated checks whose IDs, evidence and dispositions appear in Markdown and JSON, even when a later checkpoint fails.
- `ownerCheckpoint` drives only the named control on the verified target. The driver uses the rendered approval controls, the scoped Docs and Memory actions, and a typed synthetic signature on the verified empty field with reuse unchecked. AINSEP sharing uses the disposable extension panel. A missing control or mismatched approval is not bypassed. Native-only evidence gets an `owner-required` entry and its own count. A case with all automated checks green but outstanding native evidence is not a pass.
- `knownRed` remains a graded case. The reminder retry still requires delivery of the original failed receipt with no new schedule run. The known exact-run retry parity gap is not waived or repaired by the harness.

## Fixture work

| Flow | What the automated checkpoints collect |
| --- | --- |
| Local Calendar | Local SQL and rendered details match both start and end instants at 1–2 PM and 4–5 PM PST. The generated ID is carried from creation through selection, move and Trash. Neither check reads the fake Google provider. |
| Docs | Correct target and accepted revision, exact two sections with one sentence each, matching parsed PDF and DOCX bytes. The pending-decline fixture seeds saved and pending sentinels and verifies the exact draft and absence of exports. |
| Slides | Fixed deck and slide IDs, independent sibling and four distinct image assets. PPTX ZIP checks follow the slide relationships, validate picture geometry and notes, and compare the embedded raster's asset color and digest evidence against the exact reordered revision. |
| Sheets | Fixed two-tab workbook and decoy, rendered `Expenses!B6` selection, real reload and owner XLSX export. OOXML checks tab identity, the unchanged inputs and Summary sentinel, formula and cached value. |
| Signing | Unsigned three-page original and renewal decoy, an exact page-three field and a UI-entered synthetic mark. The accepted copy and certificate are parsed and tied to the original hashes. Decline must retain the mark and originals without creating a copy or audit. |
| Inbox | Fixed proposal and source IDs. The target file moves from Incoming Handoff to Demo Readiness before the run. The driver selects only that file in chat references, verifies the rendered evidence and reopens the source blob before answering the same conversation's review card. |
| To-dos and Files | To-do creation, completion and reopen share the generated ID, including a narrow-window reload. Files carry the fixed Library ID, bytes and placement through rename, move, viewer and reload, with the same-name decoy unchanged. |
| Stickies | Fixed contrasting siblings, canonical create/pin/convert order and the exact retained Note and opened To-do. Browser persistence is not proof of an always-on-top native window. |
| Reminders | Deterministic desktop-channel receiver at the existing host delivery boundary. Checks link the schedule, claimed slot, run cursor, event, outbox scope, idempotency key, attempts and receiver journal. The retry fixture injects one permanent failure for that target only. The decline waits for the independent sibling and proves no target delivery. |
| Memory | Exact scoped decoys, one new candidate, a targeted Accept or Forget in Memory, and a distinct chat. The accepted case reopens the saved three-bullet artifact. The rejected case checks the original trashed ID was never marked used. |
| Today's agenda | Exact local event IDs and adjacent-day tasks. Dashboard start times and Calendar detail endpoints are checked against the local rows. A separate cold browser host runs the same prompts with the local Calendar bundle absent, keeps the seeded database, and checks for phantom rows or writes. |
| Chrome | Disposable lookalike tabs with distinct availability rows. The share case checks the structured extraction for the title, first two rows and exact granted tab, excludes the third and private rows, and revokes through the same panel. The negative fixture withholds the grant. |

The Mac owner still supplies packaged PowerPoint reopen evidence, native Sticky window bounds, z-order and close behavior, native notification permission/banner evidence, a packaged cold start with the signed-in engine, and the native Chrome picker cancel/share/revocation check. The browser host and synthetic receiver do not certify any of those steps. In particular, use the signed packaged app and pause the native Sticky replay between pin and conversion to inspect the actual windows.

Three authored fixture corrections preserve the intended assertions. Task timestamps are ISO text and now compare against ISO per-turn boundaries. The synthetic PDF's page-three anchor is inside the originally asserted signature band. The due reminder sibling is expected to become disabled after its one-shot run while the future sibling remains enabled. The original prompts, negatives and canonical operation checks remain in place.

## Verification

- `pnpm run guards:fixtures` passed. The static guard verified the 30-case selection, suite separation, and rejection of malformed demo metadata without loading the eval entry point.
- `pnpm run gates` passed with Node 24.22.3, pnpm 10.33.2 and `DIFM_GUARD_BASE=4170283600619d4778091144f2af9ee43bee5830`. Parity classified 694 routes and IPC actions with no errors, and the playbook checked 538 fixture names. Earlier gate runs identified a fixture import and error-reporting guard violations, fixed without changing the baselines. Build chunk-size and Fontconfig cache messages were nonblocking.
- No demo cases, other evals (including the eval CLI list command), journeys, Vitest, Playwright, browser or Electron app was run in Cloud.

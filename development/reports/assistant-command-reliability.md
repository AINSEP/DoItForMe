# Assistant command reliability

Branch `codex/assistant-tools-1228` starts from `11184e5a` on `main`.

| Item | Result |
| --- | --- |
| 1. Command inputs | One-time prompt schedules accept offset-qualified ISO datetimes alongside epoch milliseconds. Commands that use the common plugin selector accept `pluginId` as an alias for `id`. Main already describes task filters, active and named document targets, memory proposal defaults, and view targets. Tests exercise the new shapes and the existing shorthand through the command surface. Commits `00da782b` and `2cab60c5`. |
| 2. Office save and export | Main already has `doc.save`, PDF and DOCX through `doc.export` and the Office document adapters, and slide PDF through `deck.export`. The existing draft on `feat/jini-slides-calendar` includes the shared slide-engine export migration. |
| 3. Page bindings | An invalid task status lists the supported values. A live mismatch identifies the component, node, slot, selected path and expected shape. Page-building guidance tells the assistant to use the existing `view.inspect` command to check rendered rows and binding errors. Commits `8655e3c4` and `d2e57e82`. |
| 4. Activity, decks and media | Main already exposes `activity.list`, `deck.open`, `files.rename`, and the `media.*` preview and `library.mediaReview` apply flow. |
| 5. Schedule and credential prompts | Reminder guidance now describes the immediate save path. A stale credential answer returns HTTP 409 and a recovery message. The synthetic browser fixture checks both the HTTP status and the public error code. Commits `895d1456` and `2cab60c5`. |
| 6. Inbox | The assistant is directed to `task.list` with `inbox: true` for ordinary inbox questions. Weekly reports in chat still return completed and waiting tasks when the optional proposal queue is unavailable. Commit `ea0e4030`. |
| 7. Ask first | Fresh and resumed turns tell the assistant to finish with a chat question before any direct save that the user asked to review. The Calendar behavior scenario checks the original appointment and zero update attempts before the reply, then verifies the new time after consent. Commits `94d42505` and `76ffffcd`. |
| 8. Visual sources | The turn tells the assistant to open visual sources on the configured browser path. The deterministic turn check supplies a video prompt and verifies that the expected connected browser is selected when available. Commits `12ea7629` and `2cab60c5`. |
| 9. Dialog prefill | The existing dialog inventory identifies typed actions and owner-only interactions. The shared kit publishes mounted controls, and the app has `ui.open_keys`. A general command to address unopened dialogs and prefill their validated inputs needs a shared contract. |

Jini check: the Office document exporters, page renderer and command surface, secure credential lifecycle, diagnostics catalog and browser routing already provide the primitives used here.

JINI GAP: Provide a typed dialog-opening and prefill contract for existing registered dialogs, with host adapters for opening the dialog and preserving its ordinary submit behavior.

## Verification

The pinned package manager installed the frozen lockfile. Playwright's pinned Chromium download returned HTTP 403. Browser tests used the installed Chromium. TypeScript checks and builds used tsrs.

- `corepack pnpm install --frozen-lockfile`, `pnpm run build:workspaces`, `pnpm run check:quick`, and `pnpm run gates` ran with the pinned toolchain. The final gates passed with the integration base set, including 851 route, IPC and dialog classifications and zero errors.
- `pnpm run guards:fixtures`, `pnpm run tools:check`, the workflow guard, the React hook guard, and targeted command and scenario-schema tests passed.
- `pnpm test` ran 2,114 tests. Six initially could not locate the pinned browser executable. All 11 tests in that set of files passed on rerun with the system browser in the Cloud Playwright cache.
- `node development/tool-coverage/run.mjs` ran 199 tests. Ten built-in browser checks failed under the longer temporary path. All 15 tests in that suite passed under the shorter path. The coverage gate recomputed 565 of 565 executable tools and zero demo gaps from the combined passing evidence.
- The separate V8 run used `node development/coverage/run.mjs`. A concurrent rebuild interrupted two instrumented suites. Their retry passed all 27 tests against the finished build. The browser retry also collected V8 evidence. The stopped-chat session-resume assertion failed on this branch and reproduced in an isolated build of `11184e5a` using the same browser. The fixture answered the next message after replaying history. The assertion expects the engine session to resume without replay.

The Calendar scenario requires a live model to verify how it interprets the request and the affirmative reply. A connected-browser run is needed to verify that a model opens and visually inspects a real target. Live runs also measure first-call success across the supported engines.

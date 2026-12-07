# R1d: error boundaries and observability

Owner request (2026-12-06). Depends on R1c. It can run alongside the R2 library-media pilot. Rebase on `origin/codex/refactor` before pushing, and never force-push.

## Pattern

- Follow `Tovu/docs/ai-app-template.md` §1c and §14. The file is private and lives outside this repo. If it is unavailable in the cloud, this brief has what you need.
- Copy the shape of Open Marketing:
  - `apps/studio/src/app/shell/StudioErrorBoundary.tsx`;
  - `apps/studio/src/composition/index.ts`.
- Use published Jini only. Never edit `@jini-ai/*`.

## Ports, owned by the composition root

- Inject one error reporter (`createErrorReporter`, from `@jini-ai/core`) and one `ObservabilityPort` (from `@jini-ai/core/contracts/observability`) at `main/composition`.
- Both default to a noop.
- Features receive them as ports, never as globals. Core never imports a vendor SDK.
- Sentry, OpenTelemetry and PostHog come later as provider plugins under `plugins/agent/<name>`. This job adds no vendor.

## Main process (Electron and the browser host)

- Call `installFatalExceptionHandlers` (`@jini-ai/desktop-host`) for uncaught exceptions and unhandled rejections.
- Handle `render-process-gone` and `child-process-gone`. Each event is logged once, with one error ID.
- The one dispatcher wraps every command, IPC and HTTP handler in `runOperation`. Each operation uses a fixed dotted name (for example `library.import`).
- Refusals are failures the catalog names. They return a code plus plain words, and no incident.
- Anything else is an incident. It gets one ID (`ERR-…`), one redacted record and one tracker report. The user sees words that say what to do, plus the ID.
- An error that crosses two boundaries keeps its first ID.
- Never use "something went wrong" wording.

## Renderer

- An app-owned `ShellErrorBoundary` wraps the shell. A `PageErrorBoundary` wraps each routed page, so one page crash never blanks the app.
- Each boundary tracks `difm.render_crash` with only the screen ID and a fixed code, never the exception text. Its translated fallback offers "Reload page" and "Copy details" with the error ID.
- The tracker call sits in try/catch, so it can never crash the fallback.
- Jini 0.7.4 has no `mountRecoveringRenderer` or `UiFailureProvider`. Note where they would replace app code after the Jini upgrade.
- New strings go in all locales. Use icons with tooltips per the house rules.

## The AI can do it too (iron rule)

Add registry commands with parity entries, and add the context tools:
- `diagnostics.errors.list` and `diagnostics.errors.get` (by error ID): read the redacted local error log.
- `diagnostics.errors.sendTest`: one test error through the reporter and every active port.
- `diagnostics.page.reload`: recover a crashed page.

Include a chat hand-check prompt for each one in the report.

## Privacy and bounds

- Event names and attributes are fixed labels and IDs, never user text, paths, queries or bodies.
- Attribute values match `^[\w.:/-]{1,128}$`, with at most 16 per event.
- Messages and stacks go through `redactSecrets`.
- Logs never contain raw error text.

## Gates (§1b)

Add the error lint rules as ratchets (baseline, then down only):
- a `catch` must use the caught value;
- no generic failure text;
- inside a `catch`, failure words come from the reporter or catalog.

## Cloud overrides

- Run `pnpm run gates` with `DIFM_GUARD_BASE=bc7baabc`, plus `pnpm run guards:fixtures`. Both must pass.
- The ratchet only goes down. Never raise the allowance, add exemptions, loosen guards or edit the 13 frozen files.
- No test suites, evals or journeys.

## Report and push

- Write `development/refactor-observability-report-2026-12-06.md` with the boundaries added, the operations wrapped, the commands added, guard counts before and after, the gate results, and the owner's Mac UI and chat checks.
- Commit in small logical commits and push to `origin codex/refactor`, fast-forward only.

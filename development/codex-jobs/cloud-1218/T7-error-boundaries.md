# DIFM to-do R1d: error boundaries and observability (Codex Cloud)
Read `development/codex-jobs/cloud-1218/_rules.md` first. Use Jini's pieces; don't hand-roll them. Read the installed `.d.ts` files for `installFatalExceptionHandlers` (`@jini-ai/desktop-host`), `runOperation` and `createErrorReporter` (`@jini-ai/core`), and the observability port (`@jini-ai/core/contracts/observability`).
1. The composition root injects the observability port and the error reporter. Use a no-op sink by default.
2. Add a React error boundary on the shell and one per page. They track fixed crash codes, never exception text, and show translated fallback words.
3. Electron main catches uncaught exceptions, unhandled rejections and renderer-process-gone, through the Jini handlers.
4. IPC failures go through the reporter, each with one error ID.
5. AI tools (iron rule): read the error log by error ID, and send a test error. Reuse the existing `diagnostics.errors.*` commands if they already cover this (they may: check first).
Skip anything that already exists on `main` (mark it STALE).

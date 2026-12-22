# Recording why the desktop app's processes ended (2026-12-21)

The app could exit with nothing in the incident log saying why.

- `process.renderer_gone` and `process.child_gone` now keep `reason`, `exitCode` and (child only) `processType`. A `clean-exit` is not recorded. Values are closed enums or bounded integers.
- A run marker (`diagnostics-run.json` in the profile) is written by the instance that holds the profile and removed on `will-quit`. If it is still there at the next start, `process.unclean_exit` is recorded with `runStartedAt` and `runVersion`. This covers a native crash, SIGKILL, a fatal-handler `app.exit` and a failed startup. No crash reporter and no upload. A failed read, write or removal of the marker is itself recorded as `process.run_marker.*`.
- Developer restart after a source edit: the launcher sends one SIGTERM, and Electron 43 turns SIGINT, SIGTERM and SIGHUP into a normal `app.quit()` (`shell/browser/electron_browser_main_parts.cc`), so no incident.

Known limits, not exercised on a running app:
- Stopping the whole dev stack can cut the quit short: a second signal of the same kind kills Electron at once, and the launcher SIGKILLs the process group after its direct child exits. Such a stop is recorded as unclean, which is what happened to the process.
- Windows session end does not emit Electron's quit events, so it would be recorded as unclean.

Run locally: oxlint and `check-jini-first-diff`. tsrs, gates and tests: CI.
